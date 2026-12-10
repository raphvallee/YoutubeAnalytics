import { describe, expect, it } from "vitest";
import type { StreamRecord } from "../model/types";
import { topArtists } from "./queries";
import {
	buildWidgetSnapshot,
	dataUntil,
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
