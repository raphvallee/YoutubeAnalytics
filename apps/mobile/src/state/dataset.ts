/**
 * The mobile dataset store (docs/MOBILE.md §2.3, §2.4).
 *
 * Unlike the web store there is no `records` array here: the rows live only
 * on the worker runtime. This store knows what the library is (meta, pack
 * generation, status), loads the committed pack into the engine at startup,
 * runs the commit protocol, and bumps the analytics generation so every
 * `useAnalytics` re-asks.
 */

import { resetSeriesColors } from "@musalytics/core/lib/palette";
import type {
	ArtistOrigin,
	DatasetMeta,
	LikedTrack,
} from "@musalytics/core/model/types";
import { create } from "zustand";

import { analytics } from "@/engine/client";
import { startLongTaskMonitor } from "@/engine/longTasks";
import { callEngine } from "@/engine/runtime";
import type { EncodedPack } from "@/engine/worker/engineCore";
import {
	clearDataset,
	commitDataset,
	validateOnStartup,
} from "@/storage/commit";
import { openLibraryDatabase } from "@/storage/database";
import { clearLikes, readLikes, replaceLikes } from "@/storage/likes";
import { newerOrigins, readOrigins } from "@/storage/origins";
import { STREAMS } from "@/storage/packFiles";
import { nativePackFiles } from "@/storage/packFilesNative";
import { refreshWidgets } from "@/widgets/refresh";

export type DatasetStatus = "idle" | "loading" | "empty" | "ready" | "error";

export interface LoadTimings {
	openMs: number;
	validateMs: number;
	readMs: number;
	engineMs: number;
	/** JS-thread time to hand the pack to the worker (serialization). */
	handoffMs: number;
	totalMs: number;
	/** Worst JS-thread stall during the load, ms. */
	worstStallMs: number;
	longTasks: number;
	recovery: string;
}

interface DatasetState {
	status: DatasetStatus;
	meta: DatasetMeta | null;
	/** Committed pack generation, null when the library is empty. */
	packGeneration: number | null;
	error: string | null;
	/** Rows in the likes table (the Liked playlist row). */
	likesCount: number;
	lastLoad: LoadTimings | null;
	/** Startup: validate the committed pack and hand it to the engine. */
	load(): Promise<void>;
	/** Re-read the library from disk (after a change made elsewhere). */
	invalidate(): Promise<void>;
	/**
	 * Commit the pack the engine holds as pending (from `merge` or the dev
	 * `synth`), then let the engine adopt it. All or nothing: on failure the
	 * engine drops the pending rows and the previous library stays.
	 * Origins (from a library file) land in the same transaction; resolves
	 * with how many cache rows they added or refreshed.
	 */
	commitPending(
		pack: EncodedPack,
		meta: DatasetMeta,
		likes: LikedTrack[] | null,
		origins?: ArtistOrigin[] | null,
	): Promise<number>;
	/** "Clear data": drop the rows and meta (likes and snapshots stay). */
	clear(): Promise<void>;
	/** Replace the likes (playlist upload); empty clears them. */
	setLikes(likes: LikedTrack[]): Promise<void>;
}

const files = nativePackFiles();

export const useDatasetStore = create<DatasetState>((set, get) => ({
	status: "idle",
	meta: null,
	packGeneration: null,
	error: null,
	likesCount: 0,
	lastLoad: null,

	async load() {
		set({ status: "loading", error: null });
		const stop = startLongTaskMonitor();
		const t0 = performance.now();
		try {
			const db = await openLibraryDatabase();
			const t1 = performance.now();
			const validated = await validateOnStartup({ db, files });
			const t2 = performance.now();
			const bytes =
				validated.generation === null ? null : await files.read(STREAMS);
			const likes = await readLikes(db);
			const t3 = performance.now();
			let handoffMs = 0;
			// Colors follow entities; a new dataset starts a new registry (web
			// `dataset.ts` does the same on reload).
			resetSeriesColors();
			await analytics.invalidateAnalytics((generation) => {
				const h0 = performance.now();
				const loaded = callEngine({
					op: "loadPack",
					bytes: bytes === null ? null : (bytes.buffer as ArrayBuffer),
					generation,
				});
				handoffMs = performance.now() - h0;
				return Promise.all([
					loaded,
					callEngine({ op: "setLikes", likes, generation }),
				]);
			});
			const t4 = performance.now();
			const stalls = stop();
			set({
				status: validated.generation === null ? "empty" : "ready",
				meta: validated.manifest
					? (JSON.parse(validated.manifest.meta) as DatasetMeta)
					: null,
				packGeneration: validated.generation,
				likesCount: likes.length,
				lastLoad: {
					openMs: t1 - t0,
					validateMs: t2 - t1,
					readMs: t3 - t2,
					engineMs: t4 - t3,
					handoffMs,
					totalMs: t4 - t0,
					worstStallMs: stalls.worst,
					longTasks: stalls.count,
					recovery: validated.plan.kind,
				},
			});
			// Widgets follow the library, and a launch rolls the 14-day
			// "on this day" window forward (§6.8).
			void refreshWidgets();
		} catch (err) {
			stop();
			set({
				status: "error",
				error: err instanceof Error ? err.message : String(err),
			});
		}
	},

	invalidate: () => get().load(),

	async commitPending(pack, meta, likes, origins) {
		const db = await openLibraryDatabase();
		let generation: number;
		let changed: ArtistOrigin[] = [];
		try {
			if (origins && origins.length > 0) {
				changed = newerOrigins(await readOrigins(db), origins);
			}
			generation = await commitDataset(
				{ db, files, now: Date.now },
				{
					pack: {
						bytes: new Uint8Array(pack.bytes),
						sha1: pack.sha1,
						rowCount: pack.rowCount,
					},
					meta,
					likes,
					origins: changed,
				},
			);
		} catch (err) {
			await callEngine({ op: "dropPending" });
			throw err;
		}
		resetSeriesColors();
		await analytics.invalidateAnalytics((g) =>
			Promise.all([
				callEngine({ op: "adoptPending", generation: g }),
				likes === null
					? Promise.resolve()
					: callEngine({ op: "setLikes", likes, generation: g }),
			]),
		);
		set({
			status: pack.rowCount > 0 ? "ready" : "empty",
			meta,
			packGeneration: generation,
			...(likes === null ? {} : { likesCount: likes.length }),
		});
		void refreshWidgets();
		return changed.length;
	},

	async clear() {
		await clearDataset({ db: await openLibraryDatabase(), files });
		await get().load();
	},

	async setLikes(likes) {
		const db = await openLibraryDatabase();
		if (likes.length === 0) await clearLikes(db);
		else await replaceLikes(db, likes);
		// The engine's copy of the likes is stale: a new generation re-asks
		// every page with the new likes in place.
		await analytics.invalidateAnalytics((generation) =>
			callEngine({ op: "setLikes", likes, generation }),
		);
		set({ likesCount: likes.length });
	},
}));
