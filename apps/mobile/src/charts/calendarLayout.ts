/**
 * Geometry of the watch-time calendar (web `HeatmapCalendar`): one block per
 * month, Mon-first columns of 7 days, `offset` blank cells before the 1st.
 * Pure: it lays out the months the engine already built, at most a few
 * thousand cells, and never counts rows.
 */

import type { HeatCell, HeatMonth } from "@musalytics/core/analytics/heatmap";

export const CELL = 12;
export const GAP = 3;
/** Space between two month blocks (web `gap-2`). */
export const MONTH_GAP = 8;
/** Month label line above the grid. */
export const LABEL_HEIGHT = 18;
/** Months per Skia canvas, so no canvas outgrows the GPU texture limit. */
export const MONTHS_PER_CHUNK = 12;

export const GRID_HEIGHT = 7 * CELL + 6 * GAP;
export const CALENDAR_HEIGHT = LABEL_HEIGHT + GRID_HEIGHT;

export interface MonthBlock {
	month: HeatMonth;
	/** Left edge of the block, from the start of the calendar. */
	x: number;
	width: number;
}

export interface CalendarLayout {
	blocks: MonthBlock[];
	width: number;
}

/** Columns a month needs: its leading blanks plus its days, 7 per column. */
export function monthColumns(month: HeatMonth): number {
	return Math.max(1, Math.ceil((month.offset + month.days.length) / 7));
}

export function layoutCalendar(months: readonly HeatMonth[]): CalendarLayout {
	let x = 0;
	const blocks = months.map((month, i) => {
		const cols = monthColumns(month);
		const width = cols * CELL + (cols - 1) * GAP;
		const block = { month, x, width };
		x += width + (i < months.length - 1 ? MONTH_GAP : 0);
		return block;
	});
	return { blocks, width: x };
}

/** Top-left of day `index` of a month, relative to its block (grid only). */
export function cellOrigin(
	month: HeatMonth,
	index: number,
): { x: number; y: number } {
	const slot = month.offset + index;
	return {
		x: Math.floor(slot / 7) * (CELL + GAP),
		y: (slot % 7) * (CELL + GAP),
	};
}

/**
 * The in-range cell under a point given in calendar coordinates (x from the
 * first block, y from the top of the grid, under the labels). Gaps, padding
 * and out-of-range cells hit nothing, as on web where they are not hoverable.
 */
export function cellAt(
	layout: CalendarLayout,
	x: number,
	y: number,
): HeatCell | null {
	if (y < 0 || y >= GRID_HEIGHT) return null;
	const block = layout.blocks.find((b) => x >= b.x && x < b.x + b.width);
	if (!block) return null;
	const col = Math.floor((x - block.x) / (CELL + GAP));
	const row = Math.floor(y / (CELL + GAP));
	// A touch in the gap between cells still picks the cell before it: the
	// cells are 12pt, a finger is wider than the 3pt gap.
	const index = col * 7 + row - block.month.offset;
	const cell = block.month.days[index];
	return cell?.inRange ? cell : null;
}

/** Split the blocks into canvases of `MONTHS_PER_CHUNK` months. */
export function chunkBlocks(
	blocks: readonly MonthBlock[],
	size = MONTHS_PER_CHUNK,
): MonthBlock[][] {
	const out: MonthBlock[][] = [];
	for (let i = 0; i < blocks.length; i += size) {
		out.push(blocks.slice(i, i + size));
	}
	return out;
}
