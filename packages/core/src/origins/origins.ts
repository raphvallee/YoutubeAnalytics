/**
 * Pure halves of the artist-origin lookup (Phase 7): which artists still need
 * a lookup, how lookup results become a cache row, and when a cached row is
 * stale. The network loop and its store stay on each platform.
 */

import type { GeoHit } from "../lib/geocode";
import { classifyPrecision } from "../lib/geocode";
import { isoCountry } from "../lib/iso";
import type { MbArtistHit } from "../lib/mbArtist";
import type { ArtistOrigin, StreamRecord } from "../model/types";

/**
 * How long a resolved origin is trusted before it is looked up again.
 *
 * MusicBrainz data is not frozen: artists get a begin_area filled in, names
 * get corrected, an ambiguous match gets superseded. So a cached row is
 * refreshed eventually rather than kept forever - but the window has to be
 * wide enough that ordinary use (reload, re-import, revisit) never spends a
 * request, which is what makes the cache worth having at all.
 *
 * Six months is a compromise: long enough that a normal return visit hits
 * the cache, short enough that a year-old miss gets another chance.
 */
export const ORIGIN_TTL_MONTHS = 6;
const AVG_MONTH_MS = (365.25 / 12) * 24 * 60 * 60 * 1000;
export const ORIGIN_TTL_MS = Math.round(ORIGIN_TTL_MONTHS * AVG_MONTH_MS);

/**
 * Is this cached row due for a refetch? A row from the future (clock skew,
 * a restore from a backup) counts as fresh rather than being refetched on
 * every load forever.
 */
export function isOriginStale(row: ArtistOrigin, now: number): boolean {
	return now - row.resolvedAt >= ORIGIN_TTL_MS;
}

export interface OriginTarget {
	artistKey: string;
	artist: string;
	plays: number;
}

/**
 * Every attributed music artist over ALL records (the map is all-time by
 * definition), ranked by plays desc, minus the artistKeys already cached.
 *
 * `now` is injected rather than read from the clock so the staleness cutoff
 * is testable. A cached row still inside the TTL is skipped; an older one is
 * returned as a target again, so it gets refetched while remaining on the map
 * (the caller overwrites in place, no blanking).
 */
export function originTargets(
	records: StreamRecord[],
	cache: ArtistOrigin[],
	now: number = Date.now(),
): OriginTarget[] {
	const cached = new Set(
		cache.filter((c) => !isOriginStale(c, now)).map((c) => c.artistKey),
	);
	const counts = new Map<string, OriginTarget>();
	for (const r of records) {
		if (r.kind !== "music" || !r.artistKey) continue;
		let t = counts.get(r.artistKey);
		if (!t) {
			t = { artistKey: r.artistKey, artist: r.artist ?? r.artistKey, plays: 0 };
			counts.set(r.artistKey, t);
		}
		t.plays += 1;
	}
	return [...counts.values()]
		.sort((a, b) => b.plays - a.plays || a.artist.localeCompare(b.artist))
		.filter((t) => !cached.has(t.artistKey));
}

/** Plain code-point order: cheap on Hermes, unlike `localeCompare`. */
function codePointOrder(a: string, b: string): number {
	return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * `originTargets` for a caller that already holds the lifetime play totals
 * (`artistPlayTotals` / the `originPlays` answer) rather than the rows: the
 * mobile engine ranks on its worker runtime and ships only this list
 * (docs/MOBILE.md §2.6). `fresh` holds the artistKeys whose cached row is
 * still inside the TTL. Ties break by code point, not `localeCompare`: the
 * order only decides which artist is queried first, never what is shown, and
 * thousands of `localeCompare` calls cost seconds on Hermes.
 */
export function rankOriginTargets(
	plays: Map<string, { artist: string; plays: number }>,
	fresh: ReadonlySet<string>,
): OriginTarget[] {
	const out: OriginTarget[] = [];
	for (const [artistKey, t] of plays) {
		if (fresh.has(artistKey)) continue;
		out.push({ artistKey, artist: t.artist, plays: t.plays });
	}
	return out.sort(
		(a, b) => b.plays - a.plays || codePointOrder(a.artist, b.artist),
	);
}

/**
 * Pure decision matrix turning lookup results into a cache row (everything
 * but the primary key and timestamp). Priority: birth/foundation place >
 * state/province > country > miss.
 */
export function originFromLookups(
	mb: MbArtistHit | null,
	geo: GeoHit | null,
	centroid: { lat: number; lng: number } | null,
): Omit<ArtistOrigin, "artistKey" | "artistName" | "resolvedAt"> {
	if (!mb) {
		return {
			mbid: null,
			resolvedName: null,
			precision: "miss",
			placeName: null,
			subdivisionName: null,
			countryName: null,
			countryCode: null,
			lat: null,
			lng: null,
		};
	}
	const place = mb.beginAreaName ?? mb.areaName;
	if (place && geo) {
		// The begin area is the real origin; the `area` fallback is the main
		// area of activity - coarser, so it is labelled country-level.
		const fromBeginArea = mb.beginAreaName !== null;
		return {
			mbid: mb.mbid,
			resolvedName: mb.name,
			precision: fromBeginArea ? classifyPrecision(geo, place) : "country",
			placeName: fromBeginArea ? geo.name : null,
			subdivisionName: fromBeginArea ? geo.admin1 : null,
			countryName: geo.country,
			countryCode: geo.countryCode ?? mb.country,
			lat: geo.latitude,
			lng: geo.longitude,
		};
	}
	// No usable begin/area name (or it wouldn't geocode): fall back to the
	// country centroid - MusicBrainz' country is origin-ish for People and
	// an approximation for Groups (their begin area is usually absent).
	if (mb.country) {
		const iso = isoCountry(mb.country);
		if (centroid) {
			return {
				mbid: mb.mbid,
				resolvedName: mb.name,
				precision: "country",
				placeName: null,
				subdivisionName: null,
				countryName: iso?.name ?? null,
				countryCode: mb.country,
				lat: centroid.lat,
				lng: centroid.lng,
			};
		}
		// Unmappable country (e.g. XK Kosovo): still record the country.
		return {
			mbid: mb.mbid,
			resolvedName: mb.name,
			precision: "miss",
			placeName: null,
			subdivisionName: null,
			countryName: iso?.name ?? null,
			countryCode: mb.country,
			lat: null,
			lng: null,
		};
	}
	return {
		mbid: mb.mbid,
		resolvedName: mb.name,
		precision: "miss",
		placeName: null,
		subdivisionName: null,
		countryName: null,
		countryCode: null,
		lat: null,
		lng: null,
	};
}
