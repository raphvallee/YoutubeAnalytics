/**
 * Screen-reader summaries for every chart, shared by the web `aria-label`s
 * and the mobile `accessibilityLabel`s (TalkBack / VoiceOver), so both
 * platforms read the same sentence for the same chart (docs/MOBILE.md M11).
 *
 * Counts go through the caller's formatter: the web keeps
 * `toLocaleString()`, mobile uses its fixed "1,234" grouping.
 */

export type CountFormatter = (n: number) => string;

export type MapLabelMode = "dots" | "heat" | "heat-plays";

const MAP_MODE_LABELS: Record<MapLabelMode | "loading", string> = {
	dots: "World map with a point at each artist's place of origin",
	heat: "World map heat layer of artist origins, one glow per place",
	"heat-plays":
		"World map heat layer of artist origins weighted by all-time plays",
	loading: "World map of artist origins, loading",
};

export function worldMapLabel(mode: MapLabelMode, loading: boolean): string {
	return loading ? MAP_MODE_LABELS.loading : MAP_MODE_LABELS[mode];
}

export function affinityChartLabel(buckets: number): string {
	return `Play frequency area chart, ${buckets} buckets`;
}

export function stackedAreaLabel(
	seriesNames: readonly string[],
	expand: boolean,
): string {
	return `Stacked area chart over time: ${seriesNames.join(", ") || "no series"}${
		expand ? " (share of listening)" : ""
	}`;
}

export function calendarLabel(
	calendar: { total: number; activeDays: number; max: number },
	fmt: CountFormatter,
): string {
	return `Watch-time calendar: ${fmt(calendar.total)} streams across ${fmt(calendar.activeDays)} active days, busiest day ${fmt(calendar.max)} streams.`;
}

export function barsChartLabel(bars: number): string {
	return `Bar chart, ${bars} bars`;
}

export function trendChartLabel(periods: number): string {
	return `Trend line chart, ${periods} periods`;
}

export function compareTrendLabel(
	bucket: string,
	snapshotName: string,
): string {
	return `Compare trend: total music plays per ${bucket} for the current dataset and snapshot ${snapshotName}`;
}

export function viewingTrendLabel(bucket: string): string {
	return `Viewing trend line chart, views per ${bucket}`;
}

export const HOUR_BARS_LABEL = "Bar chart of views by hour of day, 24 bars";
export const WEEKDAY_BARS_LABEL = "Bar chart of views by weekday, 7 bars";
