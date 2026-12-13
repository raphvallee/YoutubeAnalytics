import { describe, expect, it } from "vitest";

import type { StreamRecord } from "../model/types";
import { topArtists } from "./queries";
import {
	buildWidgetPayloads,
	buildWidgetSnapshot,
	dataUntil,
	groupThousands,
	lastFullMonthsCalendar,
	topArtistsWidget,
} from "./widgets";

let n = 0;
function play(
	y: number,
	m: number,
	d: number,
	artist: string,
	extra: Partial<StreamRecord> = {},
): StreamRecord {
	n++;
	return {
		id: `w${n}`,
		ts: new Date(y, m - 1, d, 15).getTime(),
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
		...extra,
	};
}

const times = (k: number, f: () => StreamRecord) =>
	Array.from({ length: k }, f);

const records: StreamRecord[] = [
	...times(5, () => play(2025, 3, 10, "Alpha")),
	...times(2, () => play(2026, 6, 1, "Alpha")),
	...times(4, () => play(2026, 7, 15, "Beta")),
	...times(3, () => play(2026, 8, 31, "Gamma")),
	...times(7, () => play(2026, 8, 2, "Video", { kind: "youtube" })),
	play(2026, 9, 5, "Delta"),
];

describe("widgets", () => {
	it("dataUntil names the last day of the export", () => {
		expect(dataUntil(records)).toMatchObject({
			date: "2026-09-05",
			label: "Sep 5, 2026",
		});
		expect(dataUntil([])).toBeNull();
	});

	it("top artists all time equal the Music page leaderboard", () => {
		const all = {
			from: Number.NEGATIVE_INFINITY,
			to: Number.POSITIVE_INFINITY,
		};
		expect(topArtistsWidget(records, null, 3)).toEqual(
			topArtists(records, all, {}, 3),
		);
		expect(topArtistsWidget(records, null, 3).map((a) => a.artist)).toEqual([
			"Alpha",
			"Beta",
			"Gamma",
		]);
	});

	it("top artists per year only count that year", () => {
		expect(topArtistsWidget(records, 2025, 5)).toEqual([
			{ artist: "Alpha", artistKey: "alpha", plays: 5 },
		]);
		expect(
			topArtistsWidget(records, 2026, 5).map((a) => [a.artist, a.plays]),
		).toEqual([
			["Beta", 4],
			["Gamma", 3],
			["Alpha", 2],
			["Delta", 1],
		]);
	});

	it("calendar covers the last full months, skipping the partial last one", () => {
		const cal = lastFullMonthsCalendar(records, 3);
		expect(cal.months.map((m) => m.key)).toEqual([
			"2026-06",
			"2026-07",
			"2026-08",
		]);
		expect(cal.months.map((m) => m.days.length)).toEqual([30, 31, 31]);
		// Music only: the 7 video plays on Aug 2 are not counted.
		expect(cal.total).toBe(2 + 4 + 3);
		expect(cal.max).toBe(4);
		const aug31 = cal.months[2]?.days[30];
		expect(aug31?.count).toBe(3);
		expect(aug31?.level).toBeGreaterThan(0);
		expect(cal.months[2]?.days[1]?.count).toBe(0);
	});

	it("calendar keeps the last month when the data reaches its last day", () => {
		const cal = lastFullMonthsCalendar(
			records.filter((r) => r.artist !== "Delta"),
			2,
		);
		expect(cal.months.map((m) => m.key)).toEqual(["2026-07", "2026-08"]);
	});

	it("builds the whole snapshot", () => {
		const snap = buildWidgetSnapshot(records, {
			now: new Date(2027, 2, 10).getTime(),
			days: 14,
		});
		expect(snap.onThisDay).toHaveLength(14);
		expect(snap.onThisDay[0]?.pick).toMatchObject({ year: 2025, plays: 5 });
		expect(snap.topArtistsByYear.map((y) => y.year)).toEqual([2026, 2025]);
		expect(snap.calendar.months).toHaveLength(3);
		expect(snap.dataUntil?.label).toBe("Sep 5, 2026");
	});
});

describe("widget payloads", () => {
	it("groups thousands without Intl", () => {
		expect(groupThousands(0)).toBe("0");
		expect(groupThousands(999)).toBe("999");
		expect(groupThousands(1284)).toBe("1,284");
		expect(groupThousands(1234567)).toBe("1,234,567");
		expect(groupThousands(-4200)).toBe("-4,200");
	});

	it("words every widget's props from the dataset", () => {
		const p = buildWidgetPayloads(records, {
			now: new Date(2027, 2, 10).getTime(),
			year: null,
		});
		expect(p.onThisDay.empty).toBe(false);
		expect(p.onThisDay.dataUntil).toBe("Sep 5, 2026");
		expect(p.onThisDay.days).toHaveLength(14);
		expect(p.onThisDay.days[0]).toEqual({
			date: "2027-03-10",
			label: "Mar 10",
			lines: [
				{
					year: 2025,
					text: "Alpha - Alpha song",
					plays: "5 plays",
					artist: "Alpha",
					artistKey: "alpha",
				},
			],
		});
		expect(p.onThisDay.days[1]?.lines).toEqual([]);
		expect(p.topArtists.title).toBe("Top artists, all time");
		expect(p.topArtists.rows.map((r) => [r.name, r.plays, r.share])).toEqual([
			["Alpha", "7", 1],
			["Beta", "4", 4 / 7],
			["Gamma", "3", 3 / 7],
			["Delta", "1", 1 / 7],
		]);
		expect(p.calendar.title).toBe("Listening, Jun - Aug 2026");
		expect(p.calendar.months.map((m) => m.levels.length)).toEqual([30, 31, 31]);
		// Jun 1 2026 is a Monday, Aug 1 a Saturday (Mon-first offsets).
		expect(p.calendar.months.map((m) => m.offset)).toEqual([0, 2, 5]);
		expect(p.calendar.months[2]?.levels[30]).toBeGreaterThan(0);
	});

	it("follows the chosen year and covers a year with no plays", () => {
		const y2025 = buildWidgetPayloads(records, { now: 0, year: 2025 });
		expect(y2025.topArtists.title).toBe("Top artists, 2025");
		expect(y2025.topArtists.rows).toEqual([
			{ name: "Alpha", plays: "5", share: 1 },
		]);
		expect(
			buildWidgetPayloads(records, { now: 0, year: 2019 }).topArtists.rows,
		).toEqual([]);
	});

	it("labels singular plays and spans years in the calendar title", () => {
		const p = buildWidgetPayloads(
			[play(2025, 12, 20, "Solo"), play(2026, 1, 31, "Solo")],
			{ now: new Date(2026, 11, 20).getTime(), year: null, calendarMonths: 2 },
		);
		expect(p.onThisDay.days[0]?.lines[0]?.plays).toBe("1 play");
		expect(p.calendar.title).toBe("Listening, Dec 2025 - Jan 2026");
	});

	it("marks an empty library", () => {
		const p = buildWidgetPayloads([], { now: 0, year: null });
		expect(p.onThisDay.empty).toBe(true);
		expect(p.onThisDay.dataUntil).toBe("");
		expect(p.topArtists.rows).toEqual([]);
		expect(p.calendar.months).toEqual([]);
		expect(p.calendar.title).toBe("Listening");
	});
});
