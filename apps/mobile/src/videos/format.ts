/**
 * Display helpers for the Videos tab. Pure, like `music/format.ts`: every
 * input is an engine answer (24 hours, 7 weekdays, at most 25 channels, the
 * calendar the worker built), so nothing here counts rows.
 */

import type { Bucket } from "@musalytics/core/analytics/buckets";
import type { Calendar, HeatCell } from "@musalytics/core/analytics/heatmap";
import { formatCount, formatDay, isoDay } from "@/music/format";
import { palette } from "@/theme";

export const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
/** Peak hour color, the web `ACCENT` (series slot 2). */
export const PEAK_COLOR = palette.series[1];

export interface BarDatum {
	label: string;
	value: number;
	/** Highlight color for this bar (the peak hour). */
	color?: string;
}

/** "1 view" / "16,556 views". */
export function formatViews(n: number): string {
	return `${formatCount(n)} ${n === 1 ? "view" : "views"}`;
}

/** Header line under the large title: "All time · 16,556 views". */
export function videosSubtitle(label: string, views: number | null): string {
	return views === null ? label : `${label} · ${formatViews(views)}`;
}

/** §0.5 for the Videos tab: an empty range says when the data ends. */
export function emptyViewsMessage(dataMaxTs: number | null): string {
	return dataMaxTs === null
		? "No views in this range."
		: `No views in this range. Your data ends ${formatDay(dataMaxTs)}.`;
}

/** Channel row secondary line (mockup: "First watch 2024-10-03"). */
export function firstWatchLine(firstWatch: number | null): string {
	return `First watch ${firstWatch === null ? "-" : isoDay(new Date(firstWatch))}`;
}

/** Web `UnattributedNote`, or null when every view has a channel. */
export function unattributedNote(unattributed: number): string | null {
	if (unattributed <= 0) return null;
	return `${formatCount(unattributed)} view${unattributed === 1 ? "" : "s"} in this range not ranked - Takeout recorded no channel for ${unattributed === 1 ? "it" : "them"}.`;
}

/** Web `hourData`: 24 bars "00".."23", the peak hour (if any views) in orange. */
export function hourBars(hours: readonly number[]): BarDatum[] {
	const peak = hours.indexOf(Math.max(...hours));
	return hours.map((value, h) => ({
		label: String(h).padStart(2, "0"),
		value,
		color: value > 0 && h === peak ? PEAK_COLOR : undefined,
	}));
}

/** Web `weekdayData`: Mon..Sun. */
export function weekdayBars(weekdays: readonly number[]): BarDatum[] {
	return WEEKDAYS.map((label, i) => ({ label, value: weekdays[i] ?? 0 }));
}

/** Trend card subtitle: "Views per month". */
export function trendSubtitle(bucket: Bucket): string {
	return `Views per ${bucket}`;
}

/** Calendar tap tooltip (web hover): "14 streams · Aug 6, 2026". */
export function dayTip(cell: HeatCell): string {
	return `${formatCount(cell.count)} stream${cell.count === 1 ? "" : "s"} · ${formatDay(cell.day)}`;
}

/** Screen-reader summary, the web calendar's aria-label. */
export function calendarSummary(calendar: Calendar): string {
	return `Watch-time calendar: ${formatCount(calendar.total)} streams across ${formatCount(calendar.activeDays)} active days, busiest day ${formatCount(calendar.max)} streams.`;
}
