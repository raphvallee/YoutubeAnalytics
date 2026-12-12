/**
 * Artist-origin lookup state on mobile (docs/MOBILE.md §2.6), the twin of the
 * web `useOriginsStore` (apps/web/src/state/origins.ts).
 *
 * - The lookup is ON by default (absent pref = on, "0" = off, the web key).
 * - The run is the RN runtime loop in `origins/lookup.ts`; the queue is ranked
 *   on the worker runtime (`originTargets`), since rows never reach this side.
 * - Every resolved row lands in SQLite `artist_origins` before the next request.
 * - While a run is going, the local `origin-lookup` module keeps the process
 *   alive in the background (Android foreground service, iOS continued
 *   processing task) and shows progress.
 * - `origin-run-pending` marks a run that did not end on its own (killed,
 *   expired), so the next app open resumes it without a tap.
 */

import type { ArtistOrigin } from "@musalytics/core/model/types";
import { isOriginStale } from "@musalytics/core/origins/origins";
import { isAbortError } from "@musalytics/core/ports";
import { PermissionsAndroid, Platform } from "react-native";
import { create } from "zustand";

import { analytics } from "@/engine/client";
import { callEngine } from "@/engine/runtime";
import type { OriginTargetsAnswer } from "@/engine/worker/engineCore";
import { formatCount } from "@/music/format";
import { appLookupDeps, originRequestCount } from "@/origins/http";
import { runOriginLookup } from "@/origins/lookup";
import { openLibraryDatabase } from "@/storage/database";
import { clearOrigins, putOrigin, readOrigins } from "@/storage/origins";

import { OriginLookupNative } from "../../modules/origin-lookup";
import { useDatasetStore } from "./dataset";
import { getPrefs } from "./prefs";

export const OPTIN_KEY = "origin-lookup-optin";
export const NOTICE_KEY = "origin-notice-seen";
export const PENDING_KEY = "origin-run-pending";

export interface OriginsState {
	/** Prefs and cache read from disk. */
	hydrated: boolean;
	enabled: boolean;
	noticeSeen: boolean;
	cache: ArtistOrigin[];
	running: boolean;
	progress: { done: number; total: number };
	error: string | null;
	/** Requests sent this app run (shown in Settings in dev builds). */
	requests: number;
	init(): Promise<void>;
	/** Start resolving uncached artists (no-op when off or already running). */
	start(): Promise<void>;
	/** Stop the run; rows already resolved stay on disk. */
	cancel(): void;
	setEnabled(on: boolean): void;
	markNoticeSeen(): void;
	clearCache(): Promise<void>;
	/** Re-read the cache from disk (after a library import wrote to it). */
	reloadCache(): Promise<void>;
}

let controller: AbortController | null = null;
let initing: Promise<void> | null = null;

/**
 * The run's controller also lives on `globalThis`, so re-evaluating this
 * module (Fast Refresh in development) stops the previous module's loop
 * instead of leaving two loops that together break the 1 request/s pacing.
 */
const RUN_KEY = "__musalyticsOriginRun";
type RunGlobal = { [RUN_KEY]?: AbortController | null };
(globalThis as RunGlobal)[RUN_KEY]?.abort();

/** Replace the cache entry for one artistKey, or append it (web `upsertOrigin`). */
export function upsertOrigin(
	cache: ArtistOrigin[],
	row: ArtistOrigin,
): ArtistOrigin[] {
	const i = cache.findIndex((c) => c.artistKey === row.artistKey);
	if (i === -1) return [...cache, row];
	const next = [...cache];
	next[i] = row;
	return next;
}

function progressText(done: number, total: number): string {
	return `${formatCount(done)} / ${formatCount(total)} artists`;
}

/**
 * Background support is best effort: a failing native call (no module, the OS
 * refusing a foreground service) must never break the lookup or its cleanup.
 */
function nativeCall<T>(fn: () => T): T | undefined {
	try {
		return fn();
	} catch (err) {
		console.warn("[origins] background session:", err);
		return undefined;
	}
}

async function askNotificationPermission(): Promise<void> {
	if (Platform.OS !== "android" || Number(Platform.Version) < 33) return;
	const permission = PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS;
	try {
		if (await PermissionsAndroid.check(permission)) return;
		// Denied or "don't ask again" resolves at once without a dialog; the
		// foreground service still runs, only its notification is hidden.
		await PermissionsAndroid.request(permission);
	} catch {}
}

export const useOriginsStore = create<OriginsState>((set, get) => ({
	hydrated: false,
	enabled: true,
	noticeSeen: false,
	cache: [],
	running: false,
	progress: { done: 0, total: 0 },
	error: null,
	requests: 0,

	init() {
		initing ??= (async () => {
			const [prefs, db] = await Promise.all([
				getPrefs(),
				openLibraryDatabase(),
			]);
			const cache = await readOrigins(db);
			set({
				hydrated: true,
				enabled: prefs.get(OPTIN_KEY) !== "0",
				noticeSeen: prefs.get(NOTICE_KEY) === "1",
				cache,
			});
		})();
		initing.catch(() => {
			initing = null;
		});
		return initing;
	},

	async start() {
		// Claimed synchronously, before any await: the map's focus effect and
		// the startup resume can both call `start` in the same tick, and two
		// loops would together break the 1 request/s pacing.
		if (controller !== null) return;
		const abort = new AbortController();
		controller = abort;
		const release = () => {
			if (controller === abort) controller = null;
			const run = globalThis as RunGlobal;
			if (run[RUN_KEY] === abort) run[RUN_KEY] = null;
		};
		let db: Awaited<ReturnType<typeof openLibraryDatabase>>;
		let prefs: Awaited<ReturnType<typeof getPrefs>>;
		try {
			await get().init();
			const s = get();
			if (s.running || !s.enabled || abort.signal.aborted) return release();
			if (useDatasetStore.getState().status !== "ready") return release();
			db = await openLibraryDatabase();
			prefs = await getPrefs();
			// Re-read the cache from disk: another start may have just written.
			set({ cache: await readOrigins(db) });
		} catch (err) {
			release();
			throw err;
		}
		(globalThis as RunGlobal)[RUN_KEY] = abort;
		set({ running: true, error: null, progress: { done: 0, total: 0 } });
		let session = false;
		let finishedCleanly = false;
		try {
			await runOriginLookup({
				loadTargets: async () => {
					const now = Date.now();
					const fresh = get()
						.cache.filter((c) => !isOriginStale(c, now))
						.map((c) => c.artistKey);
					const answer = await callEngine<OriginTargetsAnswer>({
						op: "originTargets",
						fresh,
					});
					if (answer.targets.length > 0 && !session) {
						prefs.set(PENDING_KEY, "1");
						// Not awaited: the first request must not wait on a dialog.
						void askNotificationPermission();
						session =
							nativeCall(() =>
								OriginLookupNative?.start(
									"Looking up artist origins",
									progressText(0, answer.targets.length),
								),
							) ?? false;
					}
					return answer;
				},
				currentGeneration: () => analytics.analyticsGeneration(),
				onRow: async (row) => {
					await putOrigin(db, row);
					set({
						cache: upsertOrigin(get().cache, row),
						requests: originRequestCount(),
					});
				},
				onProgress: (done, total) => {
					set({ progress: { done, total }, requests: originRequestCount() });
					if (session) {
						nativeCall(() =>
							OriginLookupNative?.update(
								done,
								total,
								progressText(done, total),
							),
						);
					}
				},
				deps: appLookupDeps,
				signal: abort.signal,
			});
			finishedCleanly = true;
		} catch (err) {
			if (!isAbortError(err)) {
				set({
					error:
						err instanceof Error ? err.message : "Artist-origin lookup failed",
				});
			}
		} finally {
			if (session) nativeCall(() => OriginLookupNative?.stop());
			// A run the user stopped, or one that finished, is not resumed. One
			// cut short by an error is retried on the next open.
			if (finishedCleanly || abort.signal.aborted) prefs.set(PENDING_KEY, null);
			release();
			set({ running: false, requests: originRequestCount() });
		}
	},

	cancel() {
		controller?.abort();
	},

	setEnabled(on) {
		void getPrefs().then((prefs) => prefs.set(OPTIN_KEY, on ? null : "0"));
		set({ enabled: on });
		if (!on) get().cancel();
	},

	markNoticeSeen() {
		void getPrefs().then((prefs) => prefs.set(NOTICE_KEY, "1"));
		set({ noticeSeen: true });
	},

	async reloadCache() {
		const db = await openLibraryDatabase();
		set({ cache: await readOrigins(db) });
	},

	async clearCache() {
		get().cancel();
		const db = await openLibraryDatabase();
		await clearOrigins(db);
		set({ cache: [] });
	},
}));

/** Resume a run the OS cut short, once the library is loaded (app start). */
export async function resumePendingLookup(): Promise<void> {
	const prefs = await getPrefs();
	if (prefs.get(PENDING_KEY) !== "1") return;
	await useOriginsStore.getState().start();
}

// The notification's Stop action, or the OS ending the background session.
OriginLookupNative?.addListener("onStopRequested", () => {
	useOriginsStore.getState().cancel();
});
