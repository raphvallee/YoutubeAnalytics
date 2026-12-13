/**
 * Time-filter resolution shared by every platform: preset, year slice or
 * custom dates to a concrete range plus its label. Relative presets are
 * trailing windows ending now (BLUEPRINT §3.6, MOBILE.md §0.5). The store that
 * holds the selection stays on each platform.
 */

import { endOfYear, startOfYear, subDays } from "date-fns";

import type { Range } from "../analytics/queries";

export type PresetKey = "all" | "week" | "month" | "year" | "custom";

export type CustomDates = { from: string; to: string }; // yyyy-MM-dd strings

/** The part of the filter state that decides the range. */
export interface FilterSelection {
	preset: PresetKey;
	/** Selected year when the user picked a year button, else null. */
	selectedYear: number | null;
	custom: CustomDates;
}

function parseDay(day: string, endOfDay = false): number | null {
	if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
	const ts = new Date(`${day}T00:00:00`).getTime();
	if (Number.isNaN(ts)) return null;
	return endOfDay ? ts + 86_399_999 : ts;
}

/**
 * Resolve the active filter to a concrete range + human label.
 * Relative presets are trailing windows ending now (BLUEPRINT §3.6).
 */
export function resolveRange(
	s: FilterSelection,
	dataMinTs: number,
	dataMaxTs: number,
): { range: Range; label: string } {
	const now = Date.now();
	const year = s.selectedYear;
	switch (s.selectedYear !== null ? "yearSel" : s.preset) {
		case "week":
			return {
				range: { from: subDays(now, 7).getTime(), to: now },
				label: "Last 7 days",
			};
		case "month":
			return {
				range: { from: subDays(now, 30).getTime(), to: now },
				label: "Last 30 days",
			};
		case "year":
			return {
				range: { from: subDays(now, 365).getTime(), to: now },
				label: "Last 365 days",
			};
		case "yearSel": {
			if (year === null) break;
			return {
				range: {
					from: startOfYear(new Date(year, 0, 1)).getTime(),
					to: endOfYear(new Date(year, 0, 1)).getTime(),
				},
				label: String(year),
			};
		}
		case "custom": {
			const from = parseDay(s.custom.from);
			const to = parseDay(s.custom.to, true);
			if (from === null || to === null) break;
			return {
				range: { from, to },
				label: `${s.custom.from} → ${s.custom.to}`,
			};
		}
		default:
			break;
	}
	return { range: { from: dataMinTs, to: dataMaxTs }, label: "All time" };
}
