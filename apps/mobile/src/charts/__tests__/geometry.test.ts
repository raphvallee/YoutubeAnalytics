import { exportFileStem, exportSize } from "@/share/captureImage";

import {
	indexAtX,
	niceMax,
	stackLayout,
	tickLabel,
	ticks,
	xAt,
	xLabelIndices,
} from "../geometry";

jest.mock("react-native-view-shot", () => ({ captureRef: jest.fn() }));
jest.mock("react-native-skia", () => ({ Skia: {}, ImageFormat: { PNG: 4 } }));
jest.mock("expo-media-library", () => ({}));
jest.mock("expo-sharing", () => ({}));

const ROWS = [
	{ key: "2024-01", A: 2, B: 2, Other: 0 },
	{ key: "2024-02", A: 1, B: 0, Other: 3 },
	{ key: "2024-03", A: 0, B: 0, Other: 0 },
];

describe("stackLayout", () => {
	it("stacks bottom-up in series order", () => {
		const out = stackLayout(ROWS, ["A", "B", "Other"], false);
		expect(out.tops).toEqual([
			[2, 1, 0],
			[4, 1, 0],
			[4, 4, 0],
		]);
		expect(out.totals).toEqual([4, 4, 0]);
		expect(out.max).toBe(4);
	});

	it("turns columns into shares in expand mode; empty columns stay 0", () => {
		const out = stackLayout(ROWS, ["A", "B", "Other"], true);
		expect(out.tops[0]).toEqual([0.5, 0.25, 0]);
		expect(out.tops[2]).toEqual([1, 1, 0]);
		expect(out.max).toBe(1);
	});
});

describe("axes", () => {
	it("rounds the axis max up to a nice value", () => {
		// Four gridlines, every one on a round number.
		expect(niceMax(0)).toBe(4);
		expect(niceMax(3)).toBe(4);
		expect(niceMax(7)).toBe(8);
		expect(niceMax(96)).toBe(100);
		expect(niceMax(130)).toBe(160);
		expect(niceMax(2200)).toBe(2400);
		expect(niceMax(3400)).toBe(4000);
	});

	it("labels ticks", () => {
		expect(ticks(100, 4)).toEqual([0, 25, 50, 75, 100]);
		expect(tickLabel(1200)).toBe("1.2k");
		expect(tickLabel(2000)).toBe("2k");
		expect(tickLabel(75)).toBe("75");
		expect(tickLabel(0.25, true)).toBe("25%");
	});

	it("prefers year starts for x labels and thins them", () => {
		const keys = Array.from({ length: 48 }, (_, i) => {
			const y = 2020 + Math.floor(i / 12);
			return `${y}-${String((i % 12) + 1).padStart(2, "0")}`;
		});
		expect(xLabelIndices(keys, 5)).toEqual([0, 12, 24, 36]);
		expect(xLabelIndices(keys, 2)).toEqual([0, 24]);
		expect(xLabelIndices(["2024-01", "2024-02", "2024-03"], 5)).toEqual([
			0, 1, 2,
		]);
		expect(xLabelIndices([], 5)).toEqual([]);
	});

	it("maps buckets to x and back", () => {
		expect(xAt(0, 5, 100)).toBe(0);
		expect(xAt(4, 5, 100)).toBe(100);
		expect(xAt(0, 1, 100)).toBe(50);
		expect(indexAtX(49, 5, 100)).toBe(2);
		expect(indexAtX(-20, 5, 100)).toBe(0);
		expect(indexAtX(500, 5, 100)).toBe(4);
	});
});

describe("image export", () => {
	it("names files after the card", () => {
		expect(exportFileStem("Favorite artists")).toBe(
			"musalytics-favorite-artists",
		);
		expect(exportFileStem("Compare: Before Beyoncé")).toBe(
			"musalytics-compare-before-beyonce",
		);
		expect(exportFileStem("!!!")).toBe("musalytics");
	});

	it("adds the 12pt margin and renders at 2x", () => {
		expect(exportSize(358, 400)).toEqual({ width: 764, height: 848 });
	});
});
