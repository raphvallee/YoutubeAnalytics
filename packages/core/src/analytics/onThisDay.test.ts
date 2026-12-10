import { describe, expect, it } from "vitest";
import type { StreamRecord } from "../model/types";
import { onThisDay } from "./onThisDay";

let n = 0;
function play(
	y: number,
	m: number,
	d: number,
	title: string,
	artist = "Khruangbin",
	extra: Partial<StreamRecord> = {},
): StreamRecord {
	n++;
	return {
		id: `r${n}`,
		ts: new Date(y, m - 1, d, 12, n % 60).getTime(),
		kind: "music",
		videoId: null,
		title,
		rawTitle: title,
		artist,
		artistKey: artist.toLowerCase(),
		artistConfidence: "topic",
		channel: `${artist} - Topic`,
		channelId: null,
		adDriven: false,
		...extra,
	};
}

describe("onThisDay", () => {
	const records = [
		...Array.from({ length: 6 }, () => play(2024, 12, 9, "Texas Sun")),
		...Array.from({ length: 2 }, () => play(2023, 12, 9, "Maria También")),
		// Same day this year does not count: on this day looks back.
		...Array.from({ length: 9 }, () => play(2026, 12, 9, "Now Playing")),
		// Ads and videos are not music plays.
		...Array.from({ length: 9 }, () =>
			play(2022, 12, 10, "Ad", "Brand", { adDriven: true }),
		),
		...Array.from({ length: 9 }, () =>
			play(2022, 12, 10, "Vlog", "Someone", { kind: "youtube" }),
		),
		play(2022, 12, 10, "Lonely Track", "Solo"),
		// Ties: same plays in 2021 and 2023 -> the most recent year wins.
		play(2021, 12, 11, "Old Tie"),
		play(2023, 12, 11, "New Tie"),
	];

	it("picks the most played track of that date in an earlier year", () => {
		const [dec9, dec10, dec11, dec12] = onThisDay(
			records,
			new Date(2026, 11, 9, 8).getTime(),
			4,
		);
		expect(dec9).toEqual({
			date: "2026-12-09",
			month: 12,
			day: 9,
			pick: {
				year: 2024,
				yearsAgo: 2,
				title: "Texas Sun",
				artist: "Khruangbin",
				artistKey: "khruangbin",
				trackKey: "texas sun",
				plays: 6,
			},
		});
		expect(dec10?.pick?.title).toBe("Lonely Track");
		expect(dec10?.pick?.plays).toBe(1);
		expect(dec11?.pick?.title).toBe("New Tie");
		expect(dec12).toEqual({
			date: "2026-12-12",
			month: 12,
			day: 12,
			pick: null,
		});
	});

	it("returns N consecutive days across month and year ends", () => {
		const days = onThisDay(records, new Date(2026, 11, 30).getTime(), 4);
		expect(days.map((d) => d.date)).toEqual([
			"2026-12-30",
			"2026-12-31",
			"2027-01-01",
			"2027-01-02",
		]);
	});

	it("handles an empty dataset", () => {
		expect(onThisDay([], Date.now(), 2).every((d) => d.pick === null)).toBe(
			true,
		);
	});
});
