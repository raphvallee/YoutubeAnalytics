/**
 * What the home-screen widgets are handed (docs/MOBILE.md §6.8). The worker
 * computes the worded payloads (`buildWidgetPayloads` in core); this module
 * adds the brand colors, which the widget runtime cannot import, and turns
 * them into per-platform updates: one snapshot per widget on Android, a
 * timeline with one entry per local midnight on iOS.
 *
 * Pure (no native module), so Jest covers it.
 */

import type {
	CalendarWidgetProps,
	OnThisDayWidgetProps,
	TopArtistsWidgetProps,
	WidgetPayloads,
} from "@musalytics/core/analytics/widgets";
import { colors, heat, series } from "@musalytics/tokens";

/** Colors a widget draws with, all from the token package. */
export interface WidgetTheme {
	background: string;
	foreground: string;
	muted: string;
	/** The "Data until" footer. */
	faint: string;
	/** Bars of the top-artists widget, entity order like the charts. */
	series: string[];
	/** Heat ramp, low to high. */
	heat: string[];
	heatEmpty: string;
}

export const WIDGET_THEME: WidgetTheme = {
	background: colors.card,
	foreground: colors.foreground,
	muted: colors.mutedForeground,
	faint: "#737373",
	series: [...series],
	heat: [...heat.levels],
	heatEmpty: heat.empty,
};

export type OnThisDayWidgetData = OnThisDayWidgetProps & { theme: WidgetTheme };
export type TopArtistsWidgetData = TopArtistsWidgetProps & {
	theme: WidgetTheme;
};
export type CalendarWidgetData = CalendarWidgetProps & { theme: WidgetTheme };

/** Shown before the app has computed anything (fresh install). */
export const EMPTY_ON_THIS_DAY: OnThisDayWidgetData = {
	empty: true,
	dataUntil: "",
	days: [],
	theme: WIDGET_THEME,
};
export const EMPTY_TOP_ARTISTS: TopArtistsWidgetData = {
	empty: true,
	dataUntil: "",
	title: "Top artists",
	rows: [],
	theme: WIDGET_THEME,
};
export const EMPTY_CALENDAR: CalendarWidgetData = {
	empty: true,
	dataUntil: "",
	title: "Listening",
	months: [],
	theme: WIDGET_THEME,
};

export interface WidgetUpdates {
	onThisDay: OnThisDayWidgetData;
	topArtists: TopArtistsWidgetData;
	calendar: CalendarWidgetData;
	/**
	 * iOS timeline of "On this day": one entry per day of the payload, dated
	 * at that day's local midnight (the first one now). Every entry carries
	 * the same props; the widget shows the day matching its entry date.
	 */
	onThisDayTimeline: Array<{ date: Date; props: OnThisDayWidgetData }>;
}

/** Local midnight of a `YYYY-MM-DD` key. */
function localMidnight(key: string): Date {
	const [y, m, d] = key.split("-").map(Number);
	return new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1);
}

export function widgetUpdates(
	payloads: WidgetPayloads,
	now: number,
	theme: WidgetTheme = WIDGET_THEME,
): WidgetUpdates {
	const onThisDay = { ...payloads.onThisDay, theme };
	const onThisDayTimeline = payloads.onThisDay.days.map((day, i) => ({
		date: i === 0 ? new Date(now) : localMidnight(day.date),
		props: onThisDay,
	}));
	return {
		onThisDay,
		topArtists: { ...payloads.topArtists, theme },
		calendar: { ...payloads.calendar, theme },
		onThisDayTimeline:
			onThisDayTimeline.length > 0
				? onThisDayTimeline
				: [{ date: new Date(now), props: onThisDay }],
	};
}

/** Settings › Widgets range ("all" or a year) as the engine's `year`. */
export function rangeYear(range: string): number | null {
	return /^\d{4}$/.test(range) ? Number(range) : null;
}
