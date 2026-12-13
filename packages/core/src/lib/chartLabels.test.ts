import { describe, expect, it } from "vitest";

import {
	affinityChartLabel,
	calendarLabel,
	compareTrendLabel,
	stackedAreaLabel,
	worldMapLabel,
} from "./chartLabels";

describe("chart labels", () => {
	it("keeps the web aria-label wording", () => {
		expect(affinityChartLabel(12)).toBe(
			"Play frequency area chart, 12 buckets",
		);
		expect(stackedAreaLabel(["A", "B"], true)).toBe(
			"Stacked area chart over time: A, B (share of listening)",
		);
		expect(stackedAreaLabel([], false)).toBe(
			"Stacked area chart over time: no series",
		);
		expect(compareTrendLabel("month", "Spring")).toBe(
			"Compare trend: total music plays per month for the current dataset and snapshot Spring",
		);
	});

	it("formats calendar counts with the caller's formatter", () => {
		expect(
			calendarLabel({ total: 1234, activeDays: 56, max: 78 }, (n) => `#${n}`),
		).toBe(
			"Watch-time calendar: #1234 streams across #56 active days, busiest day #78 streams.",
		);
	});

	it("names the map mode, or loading", () => {
		expect(worldMapLabel("heat", false)).toBe(
			"World map heat layer of artist origins, one glow per place",
		);
		expect(worldMapLabel("dots", true)).toBe(
			"World map of artist origins, loading",
		);
	});
});
