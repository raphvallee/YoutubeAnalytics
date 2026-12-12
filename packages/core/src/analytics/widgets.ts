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

/* ------------------------------------------------------------------------ */
/* Widget props: what each home-screen widget is handed, already worded.     */
/* ------------------------------------------------------------------------ */

/**
 * The widgets render in a separate JS runtime that cannot import anything,
 * so every string they show is built here, and the payloads stay small plain
 * JSON (they are stored by the OS widget host).
 */

export interface OnThisDayWidgetLine {
	year: number;
	/** "Khruangbin - Texas Sun" (title alone for an unattributed track). */
	text: string;
	/** "6 plays" / "1 play". */
	plays: string;
	/** For the app's "On this day" sheet (opens the artist sheet). */
	artist: string | null;
	artistKey: string;
}

export interface OnThisDayWidgetDay {
	/** Local `YYYY-MM-DD` the entry is shown on. */
	date: string;
	/** "Dec 9". */
	label: string;
	lines: OnThisDayWidgetLine[];
}

export interface OnThisDayWidgetProps {
	empty: boolean;
	/** "Sep 5, 2026", or "" for an empty library. */
	dataUntil: string;
	/** One entry per day of the timeline, oldest first. */
	days: OnThisDayWidgetDay[];
}

export interface TopArtistsWidgetRow {
	name: string;
	/** "1,284". */
	plays: string;
	/** Plays relative to the first row, 0..1 (bar length). */
	share: number;
}

export interface TopArtistsWidgetProps {
	empty: boolean;
	dataUntil: string;
	/** "Top artists, 2025" or "Top artists, all time". */
	title: string;
	rows: TopArtistsWidgetRow[];
}

export interface CalendarWidgetMonth {
	/** "Aug". */
	label: string;
	/** Empty leading cells, Mon-first. */
	offset: number;
	/** One heat level (0..4) per day of the month. */
	levels: number[];
}

export interface CalendarWidgetProps {
	empty: boolean;
	dataUntil: string;
	/** "Listening, Jun - Aug 2026". */
	title: string;
	months: CalendarWidgetMonth[];
}

export interface WidgetPayloads {
	onThisDay: OnThisDayWidgetProps;
	topArtists: TopArtistsWidgetProps;
	calendar: CalendarWidgetProps;
}

export interface WidgetPayloadOptions {
	/** First day of the "on this day" timeline (normally now). */
	now: number;
	/** Top artists of one calendar year, or null for all time. */
	year: number | null;
	/** Days of "on this day" entries. Default 14. */
	days?: number;
	/** Lines per "on this day" entry. Default 3. */
	perDay?: number;
	/** Artists in the top list. Default 5. */
	topLimit?: number;
	/** Months in the calendar grid. Default 3. */
	calendarMonths?: number;
}

/** "1,284": thousands grouping without `Intl` (slow on Hermes). */
export function groupThousands(n: number): string {
	const s = String(Math.round(Math.abs(n)));
	let out = "";
	for (let i = 0; i < s.length; i++) {
		if (i > 0 && (s.length - i) % 3 === 0) out += ",";
		out += s[i];
	}
	return n < 0 ? `-${out}` : out;
}

function playsLabel(n: number): string {
	return `${groupThousands(n)} ${n === 1 ? "play" : "plays"}`;
}

function calendarTitle(months: HeatMonth[]): string {
	const first = months[0];
	const last = months[months.length - 1];
	if (!first || !last) return "Listening";
	const year = last.key.slice(0, 4);
	if (first === last) return `Listening, ${last.label} ${year}`;
	const firstYear = first.key.slice(0, 4);
	return firstYear === year
		? `Listening, ${first.label} - ${last.label} ${year}`
		: `Listening, ${first.label} ${firstYear} - ${last.label} ${year}`;
}

/**
 * Every widget's props in one pass over the dataset, computed on the worker
 * at each import or commit and when the widget range setting changes.
 * "On this day" is a timeline of `days` entries so the widget can move to
 * the next entry each day without the app running.
 */
export function buildWidgetPayloads(
	records: StreamRecord[],
	options: WidgetPayloadOptions,
): WidgetPayloads {
	const until = dataUntil(records);
	const empty = until === null;
	const label = until?.label ?? "";

	const timeline = onThisDay(
		records,
		options.now,
		options.days ?? 14,
		options.perDay ?? 3,
	);
	const days: OnThisDayWidgetDay[] = timeline.map((entry) => ({
		date: entry.date,
		label: `${MONTHS[entry.month - 1] ?? ""} ${entry.day}`,
		lines: entry.picks.map((p) => ({
			year: p.year,
			text: p.artist ? `${p.artist} - ${p.title}` : p.title,
			plays: playsLabel(p.plays),
			artist: p.artist,
			artistKey: p.artistKey,
		})),
	}));

	const top = topArtistsWidget(records, options.year, options.topLimit ?? 5);
	const maxPlays = top[0]?.plays ?? 0;
	const rows: TopArtistsWidgetRow[] = top.map((a) => ({
		name: a.artist,
		plays: groupThousands(a.plays),
		share: maxPlays > 0 ? a.plays / maxPlays : 0,
	}));

	const grid = lastFullMonthsCalendar(records, options.calendarMonths ?? 3);

	return {
		onThisDay: { empty, dataUntil: label, days },
		topArtists: {
			empty,
			dataUntil: label,
			title:
				options.year === null
					? "Top artists, all time"
					: `Top artists, ${options.year}`,
			rows,
		},
		calendar: {
			empty,
			dataUntil: label,
			title: calendarTitle(grid.months),
			months: grid.months.map((m) => ({
				label: m.label,
				offset: m.offset,
				levels: m.days.map((d) => d.level),
			})),
		},
	};
}
