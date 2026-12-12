/**
 * Data range for the widgets (Settings › Widgets, docs/MOBILE.md §6.8):
 * "all" or one dataset year. Widgets avoid "this week" content because a
 * static export goes stale, so the choices are all-time and whole years.
 * Stored here in M8; `src/widgets/refresh.ts` reads it (M10).
 */

export const WIDGET_RANGE_KEY = "widget-range";

export type WidgetRange = "all" | `${number}`;

export function parseWidgetRange(raw: string | null): WidgetRange {
	return raw !== null && /^\d{4}$/.test(raw) ? (raw as WidgetRange) : "all";
}

/** Years the dataset covers, newest first (local time, as the pills). */
export function datasetYears(minTs: number, maxTs: number): number[] {
	if (!minTs || !maxTs || maxTs < minTs) return [];
	const first = new Date(minTs).getFullYear();
	const last = new Date(maxTs).getFullYear();
	const years: number[] = [];
	for (let y = last; y >= first; y--) years.push(y);
	return years;
}

export function widgetRangeLabel(range: WidgetRange): string {
	return range === "all" ? "All time" : range;
}
