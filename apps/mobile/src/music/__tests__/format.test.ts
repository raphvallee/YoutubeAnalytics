import {
	artistSubtitle,
	bucketAdjective,
	emptyRangeMessage,
	formatBucketKey,
	formatCount,
	formatDay,
	formatDelta,
	formatEst,
	formatPlays,
	isoDay,
	matchesQuery,
	pickerDay,
	rangeSubtitle,
	sortArtists,
} from "../format";

const ARTISTS = [
	{ artist: "Billie Eilish", artistKey: "billie eilish", plays: 1284 },
	{ artist: "Future", artistKey: "future", plays: 1102 },
	{ artist: "arctic Monkeys", artistKey: "arctic monkeys", plays: 846 },
	{ artist: "Kendrick Lamar", artistKey: "kendrick lamar", plays: 731 },
];

describe("music formatting", () => {
	it("groups digits with commas on every locale", () => {
		expect(formatCount(0)).toBe("0");
		expect(formatCount(999)).toBe("999");
		expect(formatCount(39744)).toBe("39,744");
		expect(formatCount(1234567)).toBe("1,234,567");
		expect(formatCount(-1200)).toBe("-1,200");
		expect(formatPlays(1)).toBe("1 play");
		expect(formatPlays(1284)).toBe("1,284 plays");
	});

	it("estimates listening time like web (plays x 3.5 min)", () => {
		expect(formatEst(1284)).toBe("74h 54m");
		expect(formatEst(39744)).toBe("2318h 24m");
	});

	it("builds the header subtitle and the empty-range line", () => {
		expect(rangeSubtitle("All time", 39744)).toBe("All time · 39,744 plays");
		expect(rangeSubtitle("2024", null)).toBe("2024");
		const sep5 = new Date(2026, 8, 5, 21, 30).getTime();
		expect(formatDay(sep5)).toBe("Sep 5, 2026");
		expect(emptyRangeMessage(sep5)).toBe(
			"No plays in this range. Your data ends Sep 5, 2026.",
		);
		expect(emptyRangeMessage(null)).toBe("No plays in this range.");
	});

	it("converts days for the filter store and the picker", () => {
		expect(isoDay(new Date(2024, 0, 9))).toBe("2024-01-09");
		// Compose reports UTC midnights; read them back in UTC.
		expect(pickerDay(new Date(Date.UTC(2024, 2, 31)))).toBe("2024-03-31");
	});

	it("formats deltas and row subtitles", () => {
		expect(formatDelta(undefined)).toBeNull();
		expect(formatDelta({ snap: 0, pct: null })).toEqual({
			text: "new",
			tone: "new",
		});
		expect(formatDelta({ snap: 10, pct: 0.124 })).toEqual({
			text: "▲ 12%",
			tone: "up",
		});
		expect(formatDelta({ snap: 10, pct: -0.04 })).toEqual({
			text: "▼ 4%",
			tone: "down",
		});
		expect(artistSubtitle(1284, 31)).toBe("est. 74h 54m · 31 likes");
		expect(artistSubtitle(1284, undefined)).toBe("est. 74h 54m");
		expect(artistSubtitle(1, 1)).toBe("est. 3m · 1 like");
	});

	it("labels buckets", () => {
		expect(bucketAdjective("week")).toBe("weekly");
		expect(bucketAdjective("month")).toBe("monthly");
		expect(bucketAdjective("year")).toBe("yearly");
		expect(formatBucketKey("2026-03")).toBe("Mar 2026");
		expect(formatBucketKey("2026-W09")).toBe("W09 2026");
		expect(formatBucketKey("2026")).toBe("2026");
	});
});

describe("sortArtists", () => {
	it("keeps the engine order and plays rank by default", () => {
		const out = sortArtists(ARTISTS, "plays");
		expect(out.map((a) => a.rank)).toEqual([1, 2, 3, 4]);
		expect(out.map((a) => a.artist)).toEqual(ARTISTS.map((a) => a.artist));
	});

	it("sorts by name case-insensitively and keeps the plays rank", () => {
		const out = sortArtists(ARTISTS, "name");
		expect(out.map((a) => a.artist)).toEqual([
			"arctic Monkeys",
			"Billie Eilish",
			"Future",
			"Kendrick Lamar",
		]);
		expect(out[0]?.rank).toBe(3);
	});

	it("sorts by likes, rows without likes last", () => {
		const likes = new Map([
			["future", 12],
			["kendrick lamar", 30],
		]);
		const out = sortArtists(ARTISTS, "likes", likes);
		expect(out.map((a) => a.artistKey)).toEqual([
			"kendrick lamar",
			"future",
			"billie eilish",
			"arctic monkeys",
		]);
	});

	it("sorts by snapshot change, new artists first", () => {
		const deltas = new Map([
			["billie eilish", { snap: 1000, pct: 0.284 }],
			["future", { snap: 0, pct: null }],
			["arctic monkeys", { snap: 900, pct: -0.06 }],
		]);
		const out = sortArtists(ARTISTS, "delta", undefined, deltas);
		expect(out.map((a) => a.artistKey)).toEqual([
			"future",
			"billie eilish",
			"arctic monkeys",
			"kendrick lamar",
		]);
	});

	it("matches the header search case-insensitively", () => {
		expect(matchesQuery("Billie Eilish", "eil")).toBe(true);
		expect(matchesQuery("Billie Eilish", "  ")).toBe(true);
		expect(matchesQuery(null, "x")).toBe(false);
		expect(matchesQuery("Future", "monkeys")).toBe(false);
	});
});
