/**
 * What the World Map draws, from the origin cache and the lifetime plays per
 * artist (the `originPlays` answer). The same grouping and ordering as the web
 * `MapWorldView` (apps/web/src/pages/MapWorldView.tsx), kept pure so Jest
 * pins it. Works on at most a few thousand cache rows, never on stream rows.
 */

import { isoNumeric } from "@musalytics/core/lib/iso";
import type { ArtistOrigin } from "@musalytics/core/model/types";

import { formatCount } from "@/music/format";

export type MapMode = "dots" | "heat" | "heat-plays";

export interface MapPoint {
	key: string;
	lat: number;
	lng: number;
	/** All-time plays of every artist placed here. */
	plays: number;
	artists: Array<{ name: string; plays: number }>;
	place: string;
	precision: "city" | "subdivision" | "country";
}

export type ArtistPlays = Map<string, { artist: string; plays: number }>;

const playsOf = (plays: ArtistPlays | null, key: string): number =>
	plays?.get(key)?.plays ?? 0;

/** One point per place, plays desc; artists inside a place plays desc. */
export function mapPoints(
	cache: ArtistOrigin[],
	plays: ArtistPlays | null,
): MapPoint[] {
	const groups = new Map<string, MapPoint>();
	for (const o of cache) {
		if (o.precision === "miss" || o.lat === null || o.lng === null) continue;
		const p = playsOf(plays, o.artistKey);
		// Rows of artists no longer in the dataset have no plays: not drawn.
		if (p < 1) continue;
		const key = `${o.placeName ?? o.countryName ?? ""}|${o.countryCode ?? ""}`;
		let g = groups.get(key);
		if (!g) {
			g = {
				key,
				lat: o.lat,
				lng: o.lng,
				plays: 0,
				artists: [],
				place: o.placeName ?? o.countryName ?? "Unknown",
				precision: o.precision,
			};
			groups.set(key, g);
		}
		g.plays += p;
		g.artists.push({ name: o.artistName, plays: p });
	}
	const out = [...groups.values()];
	for (const g of out) g.artists.sort((a, b) => b.plays - a.plays);
	return out.sort((a, b) => b.plays - a.plays);
}

/** ISO numeric ids of countries holding at least one placed, played artist. */
export function shadedCountryIds(
	cache: ArtistOrigin[],
	plays: ArtistPlays | null,
): Set<string> {
	const out = new Set<string>();
	for (const c of cache) {
		if (c.precision === "miss" || playsOf(plays, c.artistKey) < 1) continue;
		const id = isoNumeric(c.countryCode);
		if (id !== null) out.add(id);
	}
	return out;
}

export interface OriginRow extends ArtistOrigin {
	plays: number;
	/** MusicBrainz resolved a different name than the one looked up. */
	mismatch: boolean;
	/** "Place, subdivision, country", or "-". */
	origin: string;
}

const codePoint = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * The origins list: placed artists by plays, misses last (web `OriginTable`
 * order). Name ties break by code point instead of `localeCompare`, which
 * costs tens of microseconds a call on Hermes over thousands of rows.
 */
export function originRows(
	cache: ArtistOrigin[],
	plays: ArtistPlays | null,
): OriginRow[] {
	return cache
		.map((o) => ({
			...o,
			plays: playsOf(plays, o.artistKey),
			mismatch:
				o.resolvedName !== null &&
				o.resolvedName.toLowerCase() !== o.artistName.toLowerCase(),
			origin:
				[o.placeName, o.subdivisionName, o.countryName]
					.filter((p) => p !== null)
					.join(", ") || "-",
		}))
		.sort(
			(a, b) =>
				(b.precision === "miss" ? 0 : b.plays) -
					(a.precision === "miss" ? 0 : a.plays) ||
				b.plays - a.plays ||
				codePoint(a.artistName, b.artistName),
		);
}

export const PRECISION_LABEL: Record<ArtistOrigin["precision"], string> = {
	city: "City",
	subdivision: "State / region",
	country: "Country",
	miss: "Not found",
};

/** Header line: "1,912 / 3,255 artists placed" (web wording). */
export function placedLine(cache: ArtistOrigin[]): string {
	const placed = cache.filter((c) => c.precision !== "miss").length;
	return `${formatCount(placed)} / ${formatCount(cache.length)} artists placed`;
}

export function playsLine(p: MapPoint): string {
	const n = p.artists.length;
	return `${formatCount(p.plays)} all-time plays · ${n} artist${n === 1 ? "" : "s"}`;
}
