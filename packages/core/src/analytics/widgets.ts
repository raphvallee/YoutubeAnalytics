/**
 * Pure functions behind the home-screen widget payloads (docs/MOBILE.md §6.8).
 *
 * Widgets show content that stays true on a static export: all-time and
 * per-year top artists, the last full months as a heat grid, "on this day",
 * and always the day the data ends, so staleness is visible.
 */

import type { StreamRecord } from "../model/types";
import {
	dayCounts,
	type HeatCell,
	type HeatMonth,
	levelOf,
	levelThresholds,
} from "./heatmap";
import { type OnThisDayEntry, onThisDay } from "./onThisDay";
import { type ArtistAgg, topArtists } from "./queries";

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
] as const;

const pad = (n: number) => String(n).padStart(2, "0");

export interface DataUntil {
	/** Timestamp of the latest row. */
	ts: number;
	/** Local `YYYY-MM-DD`. */
	date: string;
	/** "Sep 5, 2026", as the widgets print it. */
	label: string;
}

/** The day the export ends, or null for an empty dataset. */
export function dataUntil(records: readonly StreamRecord[]): DataUntil | null {
	let max = Number.NEGATIVE_INFINITY;
	for (const r of records) if (r.ts > max) max = r.ts;
	if (!Number.isFinite(max)) return null;
	const d = new Date(max);
	return {
		ts: max,
		date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
		label: `${MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`,
	};
}

/**
 * Top artists for the widget: all time (`year` null) or one calendar year.
 * Same counting as the Music page leaderboard (organic, attributed music).
 */
export function topArtistsWidget(
	records: StreamRecord[],
	year: number | null,
	limit = 5,
): ArtistAgg[] {
	const range =
		year === null
			? { from: Number.NEGATIVE_INFINITY, to: Number.POSITIVE_INFINITY }
			: {
					from: new Date(year, 0, 1).getTime(),
					to: new Date(year + 1, 0, 1).getTime() - 1,
				};
	return topArtists(records, range, {}, limit);
}

export interface CalendarGrid {
	/** Oldest first; always exactly the requested number of months. */
	months: HeatMonth[];
	total: number;
	max: number;
}

/**
 * The last `count` full months of the export as a heat grid of music plays.
 * The month holding the last row counts only when the data reaches its last
 * day; otherwise the grid ends with the month before. Levels use the same
 * quartile rule as the web calendar, over the days shown.
 */
export function lastFullMonthsCalendar(
	records: StreamRecord[],
	count: number,
): CalendarGrid {
	const until = dataUntil(records);
	if (!until || count <= 0) return { months: [], total: 0, max: 0 };
	const last = new Date(until.ts);
	const lastDayOfMonth = new Date(
		last.getFullYear(),
		last.getMonth() + 1,
		0,
	).getDate();
	const endMonth =
		last.getDate() === lastDayOfMonth
			? new Date(last.getFullYear(), last.getMonth(), 1)
			: new Date(last.getFullYear(), last.getMonth() - 1, 1);
	const startMonth = new Date(
		endMonth.getFullYear(),
		endMonth.getMonth() - (count - 1),
		1,
	);
	const range = {
		from: startMonth.getTime(),
		to:
			new Date(endMonth.getFullYear(), endMonth.getMonth() + 1, 1).getTime() -
			1,
	};
	const music = records.filter((r) => r.kind === "music");
	const counts = dayCounts(music, range);
	const thresholds = levelThresholds([...counts.values()]);

	const months: HeatMonth[] = [];
	let total = 0;
	let max = 0;
	for (let m = 0; m < count; m++) {
		const first = new Date(
			startMonth.getFullYear(),
			startMonth.getMonth() + m,
			1,
		);
		const y = first.getFullYear();
		const mo = first.getMonth();
		const dim = new Date(y, mo + 1, 0).getDate();
		const days: HeatCell[] = [];
		for (let d = 1; d <= dim; d++) {
			const day = new Date(y, mo, d).getTime();
			const c = counts.get(day) ?? 0;
			total += c;
			if (c > max) max = c;
			days.push({
				day,
				count: c,
				level: levelOf(c, thresholds),
				inRange: true,
			});
		}
		months.push({
			key: `${y}-${pad(mo + 1)}`,
			label: MONTHS[mo] ?? "",
			offset: (first.getDay() + 6) % 7, // Mon-first, as on web
			days,
		});
	}
	return { months, total, max };
}

export interface WidgetSnapshot {
	dataUntil: DataUntil | null;
	onThisDay: OnThisDayEntry[];
	topArtistsAllTime: ArtistAgg[];
	/** Top artists per calendar year present in the data, newest first. */
	topArtistsByYear: Array<{ year: number; artists: ArtistAgg[] }>;
	calendar: CalendarGrid;
}

export interface WidgetSnapshotOptions {
	/** First day of the "on this day" timeline (normally now). */
	now: number;
	/** Days of "on this day" entries to precompute. Default 14. */
	days?: number;
	/** Artists per top list. Default 5. */
	topLimit?: number;
	/** Months in the calendar grid. Default 3. */
	calendarMonths?: number;
}

/** Everything the widgets show, computed once per import. */
export function buildWidgetSnapshot(
	records: StreamRecord[],
	options: WidgetSnapshotOptions,
): WidgetSnapshot {
	const limit = options.topLimit ?? 5;
	const years = new Set<number>();
	for (const r of records) {
		if (r.kind === "music") years.add(new Date(r.ts).getFullYear());
	}
	return {
		dataUntil: dataUntil(records),
		onThisDay: onThisDay(records, options.now, options.days ?? 14),
		topArtistsAllTime: topArtistsWidget(records, null, limit),
		topArtistsByYear: [...years]
			.sort((a, b) => b - a)
			.map((year) => ({
				year,
				artists: topArtistsWidget(records, year, limit),
			})),
		calendar: lastFullMonthsCalendar(records, options.calendarMonths ?? 3),
	};
}
