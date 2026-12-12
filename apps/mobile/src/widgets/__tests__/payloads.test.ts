import {
	buildWidgetPayloads,
	type WidgetPayloads,
} from "@musalytics/core/analytics/widgets";
import type { StreamRecord } from "@musalytics/core/model/types";
import { heat, series } from "@musalytics/tokens";

import {
	EMPTY_ON_THIS_DAY,
	rangeYear,
	WIDGET_THEME,
	widgetUpdates,
} from "../payloads";

jest.mock("expo-quick-actions", () => ({ setItems: jest.fn() }));

let n = 0;
function play(y: number, m: number, d: number, artist: string): StreamRecord {
	n++;
	return {
		id: `p${n}`,
		ts: new Date(y, m - 1, d, 20).getTime(),
		kind: "music",
		videoId: null,
		title: `${artist} song`,
		rawTitle: `${artist} song`,
		artist,
		artistKey: artist.toLowerCase(),
		artistConfidence: "topic",
		channel: null,
		channelId: null,
		adDriven: false,
	};
}

const records = [
	play(2024, 12, 12, "Khruangbin"),
	play(2024, 12, 12, "Khruangbin"),
	play(2025, 12, 13, "Frank Ocean"),
	play(2026, 9, 5, "Arctic Monkeys"),
];

describe("widget updates", () => {
	const now = new Date(2026, 11, 12, 9, 30).getTime();
	const payloads: WidgetPayloads = buildWidgetPayloads(records, {
		now,
		year: null,
	});

	it("adds the token colors to every widget", () => {
		const u = widgetUpdates(payloads, now);
		expect(u.topArtists.theme.series).toEqual([...series]);
		expect(u.calendar.theme.heat).toEqual([...heat.levels]);
		expect(u.calendar.theme.heatEmpty).toBe(heat.empty);
		expect(u.onThisDay.dataUntil).toBe("Sep 5, 2026");
		expect(u.topArtists.rows.map((r) => r.name)).toEqual([
			"Khruangbin",
			"Arctic Monkeys",
			"Frank Ocean",
		]);
	});

	it("builds a 14-day iOS timeline, one entry per local midnight", () => {
		const u = widgetUpdates(payloads, now);
		expect(u.onThisDayTimeline).toHaveLength(14);
		// The first entry starts now, the next ones at each local midnight.
		expect(u.onThisDayTimeline[0]?.date.getTime()).toBe(now);
		expect(u.onThisDayTimeline[1]?.date).toEqual(new Date(2026, 11, 13));
		expect(u.onThisDayTimeline[13]?.date).toEqual(new Date(2026, 11, 25));
		// Every entry carries all 14 days; the widget picks its own.
		for (const entry of u.onThisDayTimeline) {
			expect(entry.props.days).toHaveLength(14);
		}
		const days = u.onThisDay.days;
		expect(days[0]?.label).toBe("Dec 12");
		expect(days[0]?.lines[0]).toMatchObject({
			year: 2024,
			text: "Khruangbin - Khruangbin song",
			plays: "2 plays",
		});
		expect(days[1]?.lines[0]).toMatchObject({ year: 2025, plays: "1 play" });
		expect(days[2]?.lines).toEqual([]);
	});

	it("keeps one timeline entry for an empty library", () => {
		const empty = buildWidgetPayloads([], { now, year: null });
		const u = widgetUpdates({ ...empty, onThisDay: EMPTY_ON_THIS_DAY }, now);
		expect(u.onThisDayTimeline).toHaveLength(1);
		expect(u.onThisDay.empty).toBe(true);
		expect(u.onThisDay.theme).toBe(WIDGET_THEME);
	});

	it("maps the Settings range to the engine's year", () => {
		expect(rangeYear("all")).toBeNull();
		expect(rangeYear("2025")).toBe(2025);
		expect(rangeYear("garbage")).toBeNull();
	});
});

describe("quick actions", () => {
	it("deep-link Import, On this day and World Map with per-OS icons", () => {
		const { quickActionHref, quickActionItems } =
			require("@/navigation/quickActions") as typeof import("@/navigation/quickActions");
		const android = quickActionItems("android");
		expect(android.map((a) => [a.title, a.params?.href, a.icon])).toEqual([
			["Import Takeout", "/library", "shortcut_import"],
			["On this day", "/on-this-day", "shortcut_on_this_day"],
			["World Map", "/map", "shortcut_map"],
		]);
		expect(android.map(quickActionHref)).toEqual([
			"/library",
			"/on-this-day",
			"/map",
		]);
		expect(quickActionHref({ id: "x", title: "x", params: null })).toBeNull();
		expect(
			quickActionHref({ id: "x", title: "x", params: { href: "https://x" } }),
		).toBeNull();
		expect(quickActionItems("ios").map((a) => a.icon)).toEqual([
			"symbol:square.and.arrow.down",
			"symbol:calendar",
			"symbol:globe",
		]);
	});

	it("maps widget deep links to routes and skips the dev launcher", () => {
		const { deepLinkHref } =
			require("@/navigation/quickActions") as typeof import("@/navigation/quickActions");
		expect(deepLinkHref("musalytics://on-this-day")).toBe("/on-this-day");
		expect(deepLinkHref("musalytics:///music?x=1")).toBe("/music");
		expect(deepLinkHref("musalytics://")).toBe("/");
		expect(
			deepLinkHref("musalytics://expo-development-client/?url=http%3A"),
		).toBeNull();
		expect(deepLinkHref("https://example.com/music")).toBeNull();
	});
});
