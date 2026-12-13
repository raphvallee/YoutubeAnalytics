/**
 * Update gate state (docs/MOBILE.md §6.10), the platform side of `gate.ts`.
 *
 * - "Check for updates" is ON by default (absent pref = on, "0" = off).
 * - `check()` runs on launch and on every return to foreground; `gate.ts`
 *   throttles it to one request per 24h (waived while blocked). "Check now"
 *   in Settings forces one.
 * - The last answer is cached in SQLite (the `settings` table), so a build
 *   known to be below `minimum` stays blocked offline.
 * - Development builds can point the check at another URL (Settings ›
 *   Developer), which is how the emulator checkpoint serves a local file.
 */

import Constants from "expo-constants";
import { AppState, Platform } from "react-native";
import { create } from "zustand";

import { getPrefs } from "@/state/prefs";

import { versionUrl } from "./config";
import {
	applyOutcome,
	type BannerDismissal,
	decide,
	EMPTY_CACHE,
	FETCH_TIMEOUT_MS,
	type FetchOutcome,
	type GateDecision,
	shouldCheck,
	type UpdateCache,
} from "./gate";

export const UPDATE_CHECK_KEY = "update-check";
export const UPDATE_CACHE_KEY = "update-cache";
export const UPDATE_DISMISS_KEY = "update-banner-dismissed";
export const UPDATE_URL_OVERRIDE_KEY = "update-url-override";

export const INSTALLED_VERSION = Constants.expoConfig?.version ?? "0.0.0";

interface UpdateState {
	hydrated: boolean;
	enabled: boolean;
	cache: UpdateCache;
	dismissal: BannerDismissal | null;
	checking: boolean;
	/** Development builds only: replaces the version.json URL. */
	urlOverride: string | null;
	init(): Promise<void>;
	check(force?: boolean): Promise<void>;
	setEnabled(on: boolean): void;
	dismissBanner(): void;
	setUrlOverride(url: string | null): void;
}

function readJson<T>(raw: string | null): T | null {
	if (raw === null) return null;
	try {
		return JSON.parse(raw) as T;
	} catch {
		return null;
	}
}

/** One GET with a short timeout; never throws. */
async function fetchVersionFile(url: string): Promise<FetchOutcome> {
	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
	try {
		const res = await fetch(url, {
			signal: controller.signal,
			headers: { "Cache-Control": "no-cache" },
		});
		if (!res.ok) return { ok: false, error: `HTTP ${res.status}` };
		return { ok: true, body: await res.text() };
	} catch (err) {
		if (controller.signal.aborted) return { ok: false, error: "Timed out" };
		return {
			ok: false,
			error: err instanceof Error ? err.message : String(err),
		};
	} finally {
		clearTimeout(timer);
	}
}

let initing: Promise<void> | null = null;
let inFlight: Promise<void> | null = null;

export const useUpdateStore = create<UpdateState>((set, get) => ({
	hydrated: false,
	enabled: true,
	cache: EMPTY_CACHE,
	dismissal: null,
	checking: false,
	urlOverride: null,

	init() {
		initing ??= (async () => {
			const prefs = await getPrefs();
			set({
				hydrated: true,
				enabled: prefs.get(UPDATE_CHECK_KEY) !== "0",
				cache: {
					...EMPTY_CACHE,
					...readJson<UpdateCache>(prefs.get(UPDATE_CACHE_KEY)),
				},
				dismissal: readJson<BannerDismissal>(prefs.get(UPDATE_DISMISS_KEY)),
				urlOverride: __DEV__ ? prefs.get(UPDATE_URL_OVERRIDE_KEY) : null,
			});
		})();
		initing.catch(() => {
			initing = null;
		});
		return initing;
	},

	async check(force = false) {
		await get().init();
		if (inFlight) return inFlight;
		const { enabled, cache, urlOverride } = get();
		const blocked =
			decide({
				installed: INSTALLED_VERSION,
				enabled,
				cache,
				dismissal: null,
				now: Date.now(),
				platform: Platform.OS === "ios" ? "ios" : "android",
			}).kind === "block";
		if (!shouldCheck({ enabled, cache, now: Date.now(), force, blocked })) {
			return;
		}
		inFlight = (async () => {
			set({ checking: true });
			try {
				const outcome = await fetchVersionFile(urlOverride ?? versionUrl());
				// The switch may have been turned off while the request was out.
				if (!get().enabled) return;
				const next = applyOutcome(get().cache, outcome, Date.now());
				set({ cache: next });
				(await getPrefs()).set(UPDATE_CACHE_KEY, JSON.stringify(next));
			} finally {
				set({ checking: false });
				inFlight = null;
			}
		})();
		return inFlight;
	},

	setEnabled(on) {
		set({ enabled: on });
		void getPrefs().then((p) => p.set(UPDATE_CHECK_KEY, on ? null : "0"));
		if (on) void get().check(true);
	},

	dismissBanner() {
		const info = get().cache.info;
		if (!info) return;
		const dismissal = { version: info.latest, at: Date.now() };
		set({ dismissal });
		void getPrefs().then((p) =>
			p.set(UPDATE_DISMISS_KEY, JSON.stringify(dismissal)),
		);
	},

	setUrlOverride(url) {
		const value = url?.trim() ? url.trim() : null;
		// A new source starts from a clean cache, so the next check decides.
		set({ urlOverride: value, cache: EMPTY_CACHE });
		void getPrefs().then((p) => {
			p.set(UPDATE_URL_OVERRIDE_KEY, value);
			p.set(UPDATE_CACHE_KEY, null);
		});
	},
}));

/** The gate's verdict for this build, re-evaluated on every render. */
export function useGateDecision(): GateDecision {
	const enabled = useUpdateStore((s) => s.enabled);
	const cache = useUpdateStore((s) => s.cache);
	const dismissal = useUpdateStore((s) => s.dismissal);
	return decide({
		installed: INSTALLED_VERSION,
		enabled,
		cache,
		dismissal,
		now: Date.now(),
		platform: Platform.OS === "ios" ? "ios" : "android",
	});
}

/** Launch check plus a check on every return to foreground. */
export function startUpdateChecks(): () => void {
	void useUpdateStore.getState().check();
	const sub = AppState.addEventListener("change", (state) => {
		if (state === "active") void useUpdateStore.getState().check();
	});
	return () => sub.remove();
}
