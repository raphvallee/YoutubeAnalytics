/**
 * Chart geometry shared by the Skia charts. Pure and small: it lays out at
 * most a few hundred buckets the engine already aggregated (the web hands
 * the same rows to Recharts, which does the same stacking in the page).
 */

import type { StackRow } from "@musalytics/core/analytics/queries";

export interface StackLayout {
	/** Per series, the cumulative top of the band at each bucket. */
	tops: number[][];
	/** Raw value per series per bucket. */
	values: number[][];
	/** Column totals (before any share normalization). */
	totals: number[];
	/** Highest stacked total (1 in share mode). */
	max: number;
}

/**
 * Stack the series bottom-up in `seriesNames` order. `expand` turns every
 * column into shares of its total (Recharts `stackOffset="expand"`); a column
 * with no plays stays at zero.
 */
export function stackLayout(
	rows: readonly StackRow[],
	seriesNames: readonly string[],
	expand: boolean,
): StackLayout {
	const values = seriesNames.map((name) =>
		rows.map((row) => {
			const v = row[name];
			return typeof v === "number" ? v : 0;
		}),
	);
	const totals = rows.map((_, i) =>
		values.reduce((sum, series) => sum + (series[i] ?? 0), 0),
	);
	const running = rows.map(() => 0);
	const tops = values.map((series) =>
		series.map((v, i) => {
			const total = totals[i] ?? 0;
			const add = expand ? (total > 0 ? v / total : 0) : v;
			running[i] = (running[i] ?? 0) + add;
			return running[i] ?? 0;
		}),
	);
	const max = expand ? 1 : Math.max(0, ...totals);
	return { tops, values, totals, max };
}

/** Gridlines above zero on every chart. */
export const TICK_COUNT = 4;

/**
 * Axis maximum for `TICK_COUNT` gridlines: the smallest "nice" step (1, 1.5,
 * 2, 2.5, 3, 4, 5, 6 or 8 times a power of ten) whose multiple covers `value`, so every
 * tick label is a round number.
 */
export function niceMax(value: number, count = TICK_COUNT): number {
	if (!(value > 0)) return count;
	const raw = value / count;
	const power = 10 ** Math.floor(Math.log10(raw));
	for (const step of [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) {
		if (step * power * count >= value)
			return Math.max(count, step * power * count);
	}
	return 10 * power * count;
}

/** `count` evenly spaced ticks from 0 to `max` inclusive. */
export function ticks(max: number, count = 4): number[] {
	return Array.from({ length: count + 1 }, (_, i) => (max * i) / count);
}

/** Short tick label: 1200 -> "1.2k", 0.25 -> "25%" in share mode. */
export function tickLabel(value: number, share = false): string {
	if (share) return `${Math.round(value * 100)}%`;
	if (value >= 1000) {
		const k = value / 1000;
		return `${Number.isInteger(k) ? k : k.toFixed(1)}k`;
	}
	return String(Math.round(value));
}

/**
 * Which bucket indices get an x label. Prefers the first bucket of each year
 * (bucket keys start with the year), thinned to at most `maxLabels`; a range
 * inside one year falls back to evenly spaced buckets.
 */
export function xLabelIndices(
	keys: readonly string[],
	maxLabels = 5,
): number[] {
	if (keys.length === 0) return [];
	const yearStarts: number[] = [];
	let lastYear = "";
	keys.forEach((key, i) => {
		const year = key.slice(0, 4);
		if (year !== lastYear) {
			yearStarts.push(i);
			lastYear = year;
		}
	});
	if (yearStarts.length >= 2) {
		const step = Math.ceil(yearStarts.length / maxLabels);
		return yearStarts.filter((_, i) => i % step === 0);
	}
	const count = Math.min(maxLabels, keys.length);
	if (count === 1) return [0];
	const out = new Set<number>();
	for (let i = 0; i < count; i++) {
		out.add(Math.round((i * (keys.length - 1)) / (count - 1)));
	}
	return [...out];
}

/** x of bucket `i` of `n` across `width` (one bucket spans the full width). */
export function xAt(i: number, n: number, width: number): number {
	"worklet";
	return n <= 1 ? width / 2 : (i * width) / (n - 1);
}

/** Nearest bucket index under `x`. */
export function indexAtX(x: number, n: number, width: number): number {
	"worklet";
	if (n <= 1 || width <= 0) return 0;
	const i = Math.round((x / width) * (n - 1));
	return Math.max(0, Math.min(n - 1, i));
}
