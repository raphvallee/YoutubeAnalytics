import { buildCalendar } from "@musalytics/core/analytics/heatmap";
import type { StreamRecord } from "@musalytics/core/model/types";

import {
	CELL,
	cellAt,
	cellOrigin,
	chunkBlocks,
	GAP,
	layoutCalendar,
	MONTH_GAP,
	monthColumns,
} from "@/charts/calendarLayout";

import {
	calendarSummary,
	dayTip,
	emptyViewsMessage,
	firstWatchLine,
	hourBars,
	PEAK_COLOR,
	trendSubtitle,
	unattributedNote,
	videosSubtitle,
	weekdayBars,
} from "../format";

const rec = (ts: number): StreamRecord =>
	({ ts, kind: "youtube", adDriven: false }) as unknown as StreamRecord;
const day = (y: number, m: number, d: number, h = 12) =>
	new Date(y, m - 1, d, h).getTime();

describe("videos format", () => {
	it("formats the header and empty state", () => {
		expect(videosSubtitle("All time", 16556)).toBe("All time · 16,556 views");
		expect(videosSubtitle("2025", 1)).toBe("2025 · 1 view");
		expect(videosSubtitle("2025", null)).toBe("2025");
		expect(emptyViewsMessage(day(2026, 9, 5))).toBe(
			"No views in this range. Your data ends Sep 5, 2026.",
		);
	});

	it("formats channel rows and the unattributed footnote like web", () => {
		expect(firstWatchLine(day(2024, 10, 3))).toBe("First watch 2024-10-03");
		expect(firstWatchLine(null)).toBe("First watch -");
		expect(unattributedNote(0)).toBeNull();
		expect(unattributedNote(1)).toBe(
			"1 view in this range not ranked - Takeout recorded no channel for it.",
		);
		expect(unattributedNote(1212)).toBe(
			"1,212 views in this range not ranked - Takeout recorded no channel for them.",
		);
	});

	it("highlights the peak hour only when there are views", () => {
		const hours = Array.from({ length: 24 }, (_, h) => (h === 21 ? 97 : h));
		const bars = hourBars(hours);
		expect(bars).toHaveLength(24);
		expect(bars[0]?.label).toBe("00");
		expect(bars[21]).toEqual({ label: "21", value: 97, color: PEAK_COLOR });
		expect(bars.filter((b) => b.color)).toHaveLength(1);
		expect(hourBars(new Array(24).fill(0)).some((b) => b.color)).toBe(false);
		expect(weekdayBars([1, 2, 3, 4, 5, 6, 7]).map((b) => b.label)).toEqual([
			"Mon",
			"Tue",
			"Wed",
			"Thu",
			"Fri",
			"Sat",
			"Sun",
		]);
		expect(trendSubtitle("month")).toBe("Views per month");
	});
});

describe("calendar layout", () => {
	// Feb 10 - Mar 20, 2025: Feb 1 2025 is a Saturday (offset 5).
	const records = [
		rec(day(2025, 2, 3)),
		rec(day(2025, 2, 12)),
		rec(day(2025, 2, 12)),
		rec(day(2025, 3, 15)),
	];
	const range = { from: day(2025, 2, 10, 0), to: day(2025, 3, 20, 23) };
	const calendar = buildCalendar(records, range);
	const layout = layoutCalendar(calendar.months);

	it("lays out month blocks side by side", () => {
		expect(calendar.months.map((m) => m.key)).toEqual(["2025-02", "2025-03"]);
		const feb = calendar.months[0];
		if (!feb) throw new Error("no Feb");
		expect(feb.offset).toBe(5);
		expect(monthColumns(feb)).toBe(5); // 5 blanks + 28 days = 33 slots
		expect(layout.blocks[1]?.x).toBe(5 * CELL + 4 * GAP + MONTH_GAP);
		expect(chunkBlocks(layout.blocks, 1)).toHaveLength(2);
	});

	it("hit-tests in-range days and ignores blank cells", () => {
		const feb = calendar.months[0];
		if (!feb) throw new Error("no Feb");
		const o = cellOrigin(feb, 11); // Feb 12
		const hit = cellAt(layout, o.x + 2, o.y + 2);
		expect(hit?.count).toBe(2);
		expect(hit && dayTip(hit)).toBe("2 streams · Feb 12, 2025");
		// Feb 3 has a play but is outside the range: blank, not tappable.
		const out = cellOrigin(feb, 2);
		expect(cellAt(layout, out.x + 2, out.y + 2)).toBeNull();
		// Leading padding cell (Mon of the first column).
		expect(cellAt(layout, 1, 1)).toBeNull();
		expect(cellAt(layout, 1, -5)).toBeNull();
	});

	it("summarizes like the web aria-label", () => {
		expect(calendarSummary(calendar)).toBe(
			"Watch-time calendar: 3 streams across 2 active days, busiest day 2 streams.",
		);
	});
});
