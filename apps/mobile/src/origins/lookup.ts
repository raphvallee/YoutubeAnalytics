/**
 * The artist-origin lookup loop on the RN runtime (docs/MOBILE.md §2.6), the
 * mobile twin of the web `runLookups` (apps/web/src/state/origins.ts).
 *
 * Everything platform-shaped is injected (HTTP, sleep, clock, persistence), so
 * Jest drives the loop with fakes. The pure halves come from core: query and
 * URL builders, response parsers, `originFromLookups`, country centroids.
 *
 * Differences from web, all deliberate:
 * - The HTTP layer sends a meaningful `User-Agent` (MusicBrainz asks API
 *   clients for one; browsers cannot set it).
 * - Waiting goes through `deps.sleep`, which the app backs with a native timer:
 *   React Native pauses JS timers while the app is in the background, and the
 *   foreground service is only useful if the loop keeps ticking (§5.2).
 * - A network failure (no response at all) is retried with the same backoff as
 *   a 503, since a phone run lasts an hour and crosses network changes.
 */

import { countryCentroid } from "@musalytics/core/lib/geo";
import {
	buildGeocodeUrl,
	type GeoHit,
	parseGeocodeResponse,
} from "@musalytics/core/lib/geocode";
import {
	buildArtistQuery,
	MB_ARTIST_ENDPOINT,
	type MbArtistHit,
	parseArtistResponse,
} from "@musalytics/core/lib/mbArtist";
import { MB_MIN_INTERVAL_MS } from "@musalytics/core/lib/musicbrainz";
import type { ArtistOrigin } from "@musalytics/core/model/types";
import {
	type OriginTarget,
	originFromLookups,
} from "@musalytics/core/origins/origins";
import { abortError, isAbortError } from "@musalytics/core/ports";

export interface HttpAnswer {
	status: number;
	/** Parsed body when `status` is 2xx, else null. */
	json: unknown;
}

export interface LookupDeps {
	/** GET a JSON URL. Rejects only when no response arrived (or on abort). */
	getJson(url: string, signal: AbortSignal): Promise<HttpAnswer>;
	/** Wait `ms`; rejects with an abort error when `signal` aborts. */
	sleep(ms: number, signal: AbortSignal): Promise<void>;
	now(): number;
}

/** Transient MusicBrainz statuses worth waiting out (same set as web). */
const RETRY_STATUS = new Set([429, 502, 503]);
/**
 * Waits before each retry: core `fetchMbArtist`'s 5 / 10 / 15 s, then every
 * 30 s for about ten more minutes. A phone run lasts an hour and runs in the
 * background, so a MusicBrainz busy spell or a dead zone is waited out rather
 * than ending the run; only a non-retryable answer or a long outage stops it.
 */
export const BACKOFF_MS: readonly number[] = [
	5000,
	10000,
	15000,
	...Array.from({ length: 20 }, () => 30000),
];

export class HttpError extends Error {
	constructor(
		readonly service: string,
		readonly status: number,
	) {
		super(`${service} responded ${status}`);
	}
}

/** Longest gap the pacer stretches to between MusicBrainz requests. */
export const MAX_PACE_MS = 3000;

/**
 * The gap after each MusicBrainz request. It starts at the documented 1 s and
 * stretches by half on every 503 / 429 (MusicBrainz' "slow down"), then eases
 * back 25 ms per clean answer. A fixed 1 s gap that keeps drawing 503s spends
 * more time in 5 s backoffs, and more of the server's patience, than a slightly
 * longer gap that does not.
 */
export class Pacer {
	ms: number = MB_MIN_INTERVAL_MS;
	throttled(): void {
		this.ms = Math.min(MAX_PACE_MS, Math.round(this.ms * 1.5));
	}
	ok(): void {
		this.ms = Math.max(MB_MIN_INTERVAL_MS, this.ms - 25);
	}
}

/** GET with backoff on transient failures; non-retryable statuses throw. */
async function getWithBackoff(
	deps: LookupDeps,
	service: string,
	url: string,
	signal: AbortSignal,
	retryStatuses: ReadonlySet<number>,
	pacer?: Pacer,
): Promise<unknown> {
	const backoffs = [...BACKOFF_MS];
	for (;;) {
		let failure: Error;
		try {
			const answer = await deps.getJson(url, signal);
			if (answer.status >= 200 && answer.status < 300) {
				pacer?.ok();
				return answer.json;
			}
			if (answer.status === 503 || answer.status === 429) pacer?.throttled();
			failure = new HttpError(service, answer.status);
			if (!retryStatuses.has(answer.status)) throw failure;
		} catch (err) {
			if (isAbortError(err) || signal.aborted) throw abortError();
			if (err instanceof HttpError && !retryStatuses.has(err.status)) {
				throw err;
			}
			failure = err instanceof Error ? err : new Error(String(err));
		}
		const delay = backoffs.shift();
		if (delay === undefined) throw failure;
		await deps.sleep(delay, signal);
	}
}

export function mbArtistUrl(artist: string): string {
	return `${MB_ARTIST_ENDPOINT}?query=${encodeURIComponent(buildArtistQuery(artist))}&fmt=json&limit=1`;
}

/**
 * Resolve one artist: MusicBrainz search (then the 1 req/s pause, hit or
 * miss), Open-Meteo for the begin / main area, a country centroid otherwise.
 */
export async function lookupOne(
	target: OriginTarget,
	deps: LookupDeps,
	signal: AbortSignal,
	pacer: Pacer = new Pacer(),
): Promise<ArtistOrigin> {
	let mb: MbArtistHit | null;
	try {
		mb = parseArtistResponse(
			await getWithBackoff(
				deps,
				"MusicBrainz",
				mbArtistUrl(target.artist),
				signal,
				RETRY_STATUS,
				pacer,
			),
		);
	} finally {
		// MusicBrainz etiquette: pace every request, hit, miss or error.
		if (!signal.aborted) await deps.sleep(pacer.ms, signal);
	}
	let geo: GeoHit | null = null;
	const place = mb?.beginAreaName ?? mb?.areaName;
	if (place && mb) {
		geo = parseGeocodeResponse(
			await getWithBackoff(
				deps,
				"Geocoding",
				buildGeocodeUrl(place, mb.country),
				signal,
				RETRY_STATUS,
			),
		);
	}
	const centroid = geo ? null : countryCentroid(mb?.country);
	return {
		artistKey: target.artistKey,
		artistName: target.artist,
		resolvedAt: deps.now(),
		...originFromLookups(mb, geo, centroid),
	};
}

export interface RunOptions {
	/** The ranked queue, recomputed from the current cache on each call. */
	loadTargets(): Promise<{ generation: number; targets: OriginTarget[] }>;
	/** The dataset generation right now (an import bumps it). */
	currentGeneration(): number;
	/** Persist and publish one row; awaited before the next artist. */
	onRow(row: ArtistOrigin): Promise<void>;
	onProgress(done: number, total: number): void;
	deps: LookupDeps;
	signal: AbortSignal;
}

/**
 * Work through the queue until it is empty. The queue is re-derived when it
 * drains and an import changed the dataset meanwhile (the web does the same),
 * so artists that arrived mid-run are picked up, ranked by their new plays.
 * Every row is persisted the moment it resolves: an abort, a crash or the OS
 * killing the process loses at most the artist in flight.
 */
export async function runOriginLookup(opts: RunOptions): Promise<number> {
	const { deps, signal } = opts;
	const pacer = new Pacer();
	let { generation, targets: queue } = await opts.loadTargets();
	let i = 0;
	let done = 0;
	opts.onProgress(done, queue.length);
	for (;;) {
		if (signal.aborted) throw abortError();
		if (i >= queue.length) {
			if (opts.currentGeneration() === generation) return done;
			({ generation, targets: queue } = await opts.loadTargets());
			i = 0;
			opts.onProgress(done, done + queue.length);
			continue;
		}
		const target = queue[i] as OriginTarget;
		i += 1;
		const row = await lookupOne(target, deps, signal, pacer);
		done += 1;
		await opts.onRow(row);
		// `total` counts known work outstanding, so it grows when an import
		// adds artists mid-run instead of leaving done > total.
		opts.onProgress(done, done + queue.length - i);
	}
}
