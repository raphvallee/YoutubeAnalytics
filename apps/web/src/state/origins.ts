import {
	originFromLookups,
	originTargets,
} from "@musalytics/core/origins/origins";
import { isAbortError } from "@musalytics/core/ports";
import { create } from "zustand";

import { webPrefs } from "@/lib/ports";

// The pure halves live in core; the TTL is re-exported for the lookup card.
export { ORIGIN_TTL_MONTHS } from "@musalytics/core/origins/origins";

import { countryCentroid } from "@musalytics/core/lib/geo";
import { fetchGeocode, type GeoHit } from "@musalytics/core/lib/geocode";
import {
	buildArtistQuery,
	fetchMbArtist,
	type MbArtistHit,
} from "@musalytics/core/lib/mbArtist";
import { MB_MIN_INTERVAL_MS, sleep } from "@musalytics/core/lib/musicbrainz";
import type { ArtistOrigin } from "@musalytics/core/model/types";

import {
	allArtistOrigins,
	clearArtistOrigins,
	putArtistOrigins,
} from "@/db/db";
import { useDatasetStore } from "@/state/dataset";

const OPTIN_KEY = "origin-lookup-optin";
/** Same key as the mobile app: "1" once the one-time notice was dismissed. */
const NOTICE_KEY = "origin-notice-seen";

/**
 * User-toggled permission for the Phase 7 network lookups (MusicBrainz
 * artist search + Open-Meteo geocoding). Unlike the Phase 6 opt-in this
 * defaults to ON: absent key means allowed, only an explicit "0" opts out.
 */
export function isOriginLookupOn(): boolean {
	return webPrefs.get(OPTIN_KEY) !== "0";
}
export function setOriginLookupOn(on: boolean): void {
	webPrefs.set(OPTIN_KEY, on ? null : "0");
}

function readPref(read: () => boolean, fallback: boolean): boolean {
	try {
		return read();
	} catch {
		return fallback;
	}
}

interface OriginsState {
	/** The lookup switch (docs/MOBILE.md §2.6): on unless turned off. */
	enabled: boolean;
	/** Whether the one-time notice dialog was dismissed in this browser. */
	noticeSeen: boolean;
	setEnabled: (on: boolean) => void;
	markNoticeSeen: () => void;
	cache: ArtistOrigin[];
	running: boolean;
	progress: { done: number; total: number };
	error: string | null;
	reload: () => void;
	/** Start resolving uncached artists (no-op when already running). */
	start: () => void;
	/** Abort the current run; batched progress already persisted survives. */
	cancel: () => void;
}

let activeController: AbortController | null = null;

export const useOriginsStore = create<OriginsState>((set, get) => ({
	enabled: readPref(isOriginLookupOn, true),
	noticeSeen: readPref(() => webPrefs.get(NOTICE_KEY) === "1", false),
	setEnabled: (on) => {
		try {
			setOriginLookupOn(on);
		} catch {
			// storage disabled - the switch holds for this session only
		}
		set({ enabled: on });
		// Off stops every request right away; on resumes where the cache ends.
		if (on) get().start();
		else activeController?.abort();
	},
	markNoticeSeen: () => {
		try {
			webPrefs.set(NOTICE_KEY, "1");
		} catch {
			// storage disabled - the notice may show again next session
		}
		set({ noticeSeen: true });
	},
	cache: [],
	running: false,
	progress: { done: 0, total: 0 },
	error: null,
	reload: () => {
		void allArtistOrigins().then((cache) => set({ cache }));
	},
	start: () => {
		if (get().running) return;
		if (!get().enabled) return;
		// Hydrate the cache from Dexie before computing targets: a
		// just-opened app may start the run before reload() resolves, and
		// stale-empty targets would re-query already-cached artists.
		void (async () => {
			const cache = await allArtistOrigins();
			if (get().running || !get().enabled) return;
			set({ cache });
			// Records are read after the await, not before: an import may
			// land during the Dexie read and change the lifetime plays these
			// targets are ranked by.
			const records = useDatasetStore.getState().records;
			if (records.length === 0) return;
			if (originTargets(records, cache).length === 0) return;
			const controller = new AbortController();
			activeController = controller;
			void runLookups(controller.signal, set, get);
		})();
	},
	cancel: () => {
		activeController?.abort();
	},
}));

async function runLookups(
	signal: AbortSignal,
	set: (partial: Partial<OriginsState>) => void,
	get: () => OriginsState,
): Promise<void> {
	// The queue is re-derived, never iterated as a frozen snapshot: a run is
	// paced at 1 req/s, so a long one routinely outlives an import. Comparing
	// `records` by reference is a reliable "dataset changed" signal because
	// `reload()` always sets a freshly-read array.
	let recordsRef = useDatasetStore.getState().records;
	let queue = originTargets(recordsRef, get().cache);
	let i = 0;
	let done = 0;
	set({
		running: true,
		error: null,
		progress: { done, total: queue.length },
	});
	try {
		while (true) {
			if (i >= queue.length) {
				// Queue drained. Before declaring victory, check whether an
				// import replaced the dataset while we were running - the
				// trigger from App.tsx was dropped by `start()`'s already-running
				// guard, so this re-check is the only thing that picks up the
				// new artists (re-ranked by their updated lifetime plays).
				const records = useDatasetStore.getState().records;
				if (records === recordsRef) break;
				recordsRef = records;
				queue = originTargets(records, get().cache);
				i = 0;
				set({ progress: { done, total: done + queue.length } });
				continue;
			}
			signal.throwIfAborted();
			const target = queue[i];
			if (!target) break;
			i += 1;

			let mb: MbArtistHit | null = null;
			try {
				mb = await fetchMbArtist(buildArtistQuery(target.artist), signal);
			} finally {
				// MusicBrainz etiquette: pace every request, hit or miss.
				await sleep(MB_MIN_INTERVAL_MS, signal);
			}

			let geo: GeoHit | null = null;
			const place = mb?.beginAreaName ?? mb?.areaName;
			if (place && mb) {
				geo = await fetchGeocode(place, mb.country, signal);
			}
			const centroid = geo ? null : countryCentroid(mb?.country);

			const row: ArtistOrigin = {
				artistKey: target.artistKey,
				artistName: target.artist,
				resolvedAt: Date.now(),
				...originFromLookups(mb, geo, centroid),
			};
			done += 1;
			// `total` counts known work outstanding, so it grows when an
			// import adds artists mid-run instead of leaving done > total.
			set({ progress: { done, total: done + queue.length - i } });
			// Persist every row as soon as it resolves, and grow the cache in
			// the same step, so the map fills in while a long run is going.
			//
			// One write per artist, not a batch: a run is paced at 1 req/s, so
			// the write is free next to the request it follows. Buffering was
			// what made a reload throw work away - a reload unmounts the page
			// without running `finally`, so every row still sitting in the
			// buffer was lost and re-queried from scratch on the next load,
			// which is exactly the restart this is meant to avoid.
			await putArtistOrigins([row]);
			set({ cache: upsertOrigin(get().cache, row) });
		}
	} catch (err) {
		// HTTP/network errors write no row: only clean empty responses are
		// permanent misses, so a transient blip never poisons the cache.
		if (!isAbortError(err)) {
			set({
				error:
					err instanceof Error ? err.message : "Artist-origin lookup failed",
			});
		}
	} finally {
		// Nothing to flush: every row is already durable (see the write in
		// the loop), so an abort at any point keeps the work done so far.
		set({ running: false });
		activeController = null;
	}
}

/**
 * Replace the cache entry for one artistKey, or append it if absent.
 *
 * A TTL refresh re-resolves an artist that is *already* in the cache, so a
 * blind append would leave two rows under one key: the map would double-count
 * that artist's plays and the table would list them twice. Dexie's bulkPut
 * overwrites by primary key; this keeps the in-memory mirror honest.
 */
function upsertOrigin(
	cache: ArtistOrigin[],
	row: ArtistOrigin,
): ArtistOrigin[] {
	const i = cache.findIndex((c) => c.artistKey === row.artistKey);
	if (i === -1) return [...cache, row];
	const next = [...cache];
	next[i] = row;
	return next;
}

export async function clearOriginsCache(): Promise<void> {
	activeController?.abort();
	await clearArtistOrigins();
	useOriginsStore.getState().reload();
}
