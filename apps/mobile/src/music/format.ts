/**
 * Display helpers for the Music tab and the artist sheet. Pure: no React, no
 * clock, no locale. Numbers are grouped with commas on purpose, matching the
 * mockups and staying identical on every device locale (the web uses the
 * browser locale; the digits are the same).
 *
 * Nothing here aggregates rows: every input is an answer from the engine, and
 * the helpers only shape at most a few dozen leaderboard rows for display.
 */

import type { Bucket } from "@musalytics/core/analytics/buckets";
import type { ArtistDelta } from "@musalytics/core/analytics/compare";
import {
	type ArtistAgg,
	estSeconds,
	type StackRow,
} from "@musalytics/core/analytics/queries";
import { formatDuration } from "@musalytics/core/lib/format";

const MONTHS = [
	"Jan",
	"Feb",
	"Mar",
	"Apr",
	"May",
	"Jun",
	"Jul",
	"Aug",
	"Sep",
	"Oct",
	"Nov",
	"Dec",
];

/** 39744 -> "39,744". */
export function formatCount(n: number): string {
	const sign = n < 0 ? "-" : "";
	const digits = String(Math.trunc(Math.abs(n)));
	return sign + digits.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

/** "1 play" / "1,284 plays". */
export function formatPlays(n: number): string {
	return `${formatCount(n)} ${n === 1 ? "play" : "plays"}`;
}

/** Estimated listening time for a play count ("74h 54m"). */
export function formatEst(plays: number): string {
	return formatDuration(estSeconds(plays));
}

/** Local day, "Sep 5, 2026". */
export function formatDay(ts: number): string {
	const d = new Date(ts);
	return `${MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;
}

/** Local day as the `yyyy-MM-dd` string the filter store keeps. */
export function isoDay(date: Date): string {
	const pad = (n: number) => String(n).padStart(2, "0");
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/**
 * The date-range picker reports days as UTC midnights; read the calendar day
 * in UTC so a phone west of Greenwich does not shift the range by one day.
 */
export function pickerDay(date: Date): string {
	const pad = (n: number) => String(n).padStart(2, "0");
	return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}

/** Header line under the large title: "All time · 39,744 plays". */
export function rangeSubtitle(label: string, plays: number | null): string {
	return plays === null ? label : `${label} · ${formatPlays(plays)}`;
}

/** §0.5: an empty range says when the data ends. */
export function emptyRangeMessage(dataMaxTs: number | null): string {
	return dataMaxTs === null
		? "No plays in this range."
		: `No plays in this range. Your data ends ${formatDay(dataMaxTs)}.`;
}

/** "monthly" for the play-frequency heading, as on web. */
export function bucketAdjective(bucket: Bucket): string {
	return bucket === "week"
		? "weekly"
		: bucket === "month"
			? "monthly"
			: "yearly";
}

/** Snapshot delta for a row: "new", "▲ 12%", "▼ 4%", or null without one. */
export function formatDelta(delta: ArtistDelta | undefined): {
	text: string;
	tone: "up" | "down" | "new";
} | null {
	if (!delta) return null;
	if (delta.pct === null) return { text: "new", tone: "new" };
	const pct = Math.round(delta.pct * 100);
	return pct >= 0
		? { text: `▲ ${pct}%`, tone: "up" }
		: { text: `▼ ${Math.abs(pct)}%`, tone: "down" };
}

/** Secondary line of a leaderboard row: est. time, likes, and the delta. */
export function artistSubtitle(
	plays: number,
	likes: number | undefined,
): string {
	const parts = [`est. ${formatEst(plays)}`];
	if (likes !== undefined) {
		parts.push(`${formatCount(likes)} ${likes === 1 ? "like" : "likes"}`);
	}
	return parts.join(" · ");
}

export type ArtistSort = "plays" | "likes" | "delta" | "name";

export const ARTIST_SORT_LABELS: Record<ArtistSort, string> = {
	plays: "Plays",
	likes: "Likes",
	delta: "Change vs snapshot",
	name: "Name",
};

export interface RankedArtist extends ArtistAgg {
	/** Rank by plays (the web's "#" column), kept under every sort. */
	rank: number;
}

/**
 * Re-order the engine's leaderboard (at most 25 rows, already ranked by
 * plays) for the "Sort by" menu. Ties keep the plays order. Rows without a
 * value for the key go last.
 */
export function sortArtists(
	artists: readonly ArtistAgg[],
	sort: ArtistSort,
	likes?: ReadonlyMap<string, number>,
	deltas?: ReadonlyMap<string, ArtistDelta> | null,
): RankedArtist[] {
	const ranked = artists.map((a, i) => ({ ...a, rank: i + 1 }));
	if (sort === "plays") return ranked;
	const value = (a: RankedArtist): number | null => {
		if (sort === "likes") return likes?.get(a.artistKey) ?? null;
		if (sort === "delta") {
			const d = deltas?.get(a.artistKey);
			if (!d) return null;
			return d.pct === null ? Number.POSITIVE_INFINITY : d.pct;
		}
		return null;
	};
	if (sort === "name") {
		return ranked.sort((a, b) => {
			const x = a.artist.toLowerCase();
			const y = b.artist.toLowerCase();
			return x < y ? -1 : x > y ? 1 : a.rank - b.rank;
		});
	}
	return ranked.sort((a, b) => {
		const x = value(a);
		const y = value(b);
		if (x === null && y === null) return a.rank - b.rank;
		if (x === null) return 1;
		if (y === null) return -1;
		return y - x || a.rank - b.rank;
	});
}

/** Case-insensitive substring match for the header search. */
export function matchesQuery(text: string | null, query: string): boolean {
	const q = query.trim().toLowerCase();
	if (q === "") return true;
	return text?.toLowerCase().includes(q) ?? false;
}

/** "2026-03" -> "Mar 2026", "2026-W09" -> "W09 2026", "2026" -> "2026". */
export function formatBucketKey(key: string): string {
	const month = /^(\d{4})-(\d{2})$/.exec(key);
	if (month) return `${MONTHS[Number(month[2]) - 1]} ${month[1]}`;
	const week = /^(\d{4})-W(\d{2})$/.exec(key);
	if (week) return `W${week[2]} ${week[1]}`;
	return key;
}

/** Column values of a stacked chart row, in series order. */
export function stackValues(
	row: StackRow,
	seriesNames: readonly string[],
): number[] {
	return seriesNames.map((name) => {
		const v = row[name];
		return typeof v === "number" ? v : 0;
	});
}
