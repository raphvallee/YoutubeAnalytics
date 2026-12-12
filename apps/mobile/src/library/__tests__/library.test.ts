import {
	datasetYears,
	parseWidgetRange,
	widgetRangeLabel,
} from "@/settings/widgetRange";

import { defaultSnapshotName, parseLikesUploads } from "../library";

const CSV = `Video ID,Playlist Video Creation Timestamp
abc123def45,2024-01-02T03:04:05+00:00
xyz987uvw65,2024-02-03T03:04:05+00:00
`;

describe("liked playlist upload", () => {
	it("parses every file and concatenates", () => {
		const likes = parseLikesUploads([
			{ name: "Liked music.csv", text: CSV },
			{
				name: "likes.json",
				text: JSON.stringify([{ videoId: "q1w2e3r4t5y", title: "Song" }]),
			},
		]);
		expect(likes.map((l) => l.videoId)).toEqual([
			"abc123def45",
			"xyz987uvw65",
			"q1w2e3r4t5y",
		]);
	});
	it("refuses the whole upload when one file has no rows", () => {
		expect(() =>
			parseLikesUploads([
				{ name: "Liked music.csv", text: CSV },
				{ name: "notes.csv", text: "nothing here" },
			]),
		).toThrow(/notes\.csv: no recognizable playlist rows/);
	});
	it("names snapshots like the web", () => {
		expect(defaultSnapshotName(() => "2026-12-11 10:00", 0)).toBe(
			"Snapshot 2026-12-11 10:00",
		);
	});
});

describe("widget data range", () => {
	it("reads all time or a year", () => {
		expect(parseWidgetRange(null)).toBe("all");
		expect(parseWidgetRange("2024")).toBe("2024");
		expect(parseWidgetRange("last-week")).toBe("all");
		expect(widgetRangeLabel("all")).toBe("All time");
	});
	it("lists the dataset years newest first", () => {
		expect(datasetYears(Date.UTC(2022, 5, 1), Date.UTC(2024, 1, 1))).toEqual([
			2024, 2023, 2022,
		]);
		expect(datasetYears(0, 0)).toEqual([]);
	});
});
