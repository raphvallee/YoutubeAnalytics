/**
 * Pushes fresh props to the home-screen widgets (docs/MOBILE.md §6.8).
 *
 * Called after the library loads at startup (which also rolls the 14-day
 * "on this day" window forward), after every commit or Clear data, and when
 * Settings › Widgets changes the range. The payloads are computed on the
 * worker (`widgetPayloads`); the JS thread only adds colors and hands them
 * to `expo-widgets`, which stores them for the OS widget host. Calls that
 * arrive while one is running collapse into one more run.
 */

import type { WidgetPayloads } from "@musalytics/core/analytics/widgets";
import { Platform } from "react-native";

import { callEngine } from "@/engine/runtime";
import { WIDGET_RANGE_KEY } from "@/settings/widgetRange";
import { getPrefs } from "@/state/prefs";

import { rangeYear, widgetUpdates } from "./payloads";
import { CalendarWidget, OnThisDayWidget, TopArtistsWidget } from "./widgets";

let running: Promise<void> | null = null;
let again = false;

async function refreshOnce(): Promise<void> {
	const prefs = await getPrefs();
	const year = rangeYear(prefs.get(WIDGET_RANGE_KEY) ?? "all");
	const now = Date.now();
	const answer = await callEngine<{ payloads: WidgetPayloads; ms: number }>({
		op: "widgetPayloads",
		now,
		year,
	});
	const updates = widgetUpdates(answer.payloads, now);
	if (Platform.OS === "ios") {
		OnThisDayWidget.updateTimeline(updates.onThisDayTimeline);
	} else {
		OnThisDayWidget.updateSnapshot(updates.onThisDay);
	}
	TopArtistsWidget.updateSnapshot(updates.topArtists);
	CalendarWidget.updateSnapshot(updates.calendar);
	if (__DEV__) {
		const today = answer.payloads.onThisDay.days[0];
		console.log(
			`[widgets] refreshed in ${Math.round(answer.ms)}ms on the worker: ${answer.payloads.onThisDay.days.length} days from ${today?.date ?? "-"}, ${answer.payloads.topArtists.rows.length} artists (${year ?? "all time"}), ${answer.payloads.calendar.months.length} months, data until ${answer.payloads.onThisDay.dataUntil || "-"}`,
		);
	}
}

/** Recompute and push every widget's props. Never throws. */
export function refreshWidgets(): Promise<void> {
	if (running) {
		again = true;
		return running;
	}
	running = (async () => {
		do {
			again = false;
			try {
				await refreshOnce();
			} catch (err) {
				console.warn("[widgets] refresh failed", err);
			}
		} while (again);
		running = null;
	})();
	return running;
}
