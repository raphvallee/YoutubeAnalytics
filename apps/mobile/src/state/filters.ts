/**
 * Shared time filter for Music and Videos (docs/MOBILE.md §4 "Shared filter
 * across Music and Videos"), a port of the web store in
 * `apps/web/src/state/filters.ts`. The selection is the same shape and the
 * range comes from the same core `resolveRange`, so a preset means exactly
 * what it means on web: relative presets count back from now (§0.5).
 */

import {
	type CustomDates,
	type FilterSelection,
	type PresetKey,
	resolveRange,
} from "@musalytics/core/filters/resolveRange";
import { useMemo } from "react";
import { create } from "zustand";

import { useDatasetStore } from "./dataset";

export type { CustomDates, PresetKey };

export interface FilterState extends FilterSelection {
	setPreset: (p: PresetKey) => void;
	setYear: (y: number) => void;
	/** Set both custom days at once (the range picker confirms a pair). */
	setCustom: (c: CustomDates) => void;
	reset: () => void;
}

export const useFilterStore = create<FilterState>((set) => ({
	preset: "all",
	selectedYear: null,
	custom: { from: "", to: "" },
	setPreset: (preset) => set({ preset, selectedYear: null }),
	setYear: (selectedYear) => set({ selectedYear }),
	setCustom: (custom) => set({ custom, preset: "custom", selectedYear: null }),
	reset: () =>
		set({ preset: "all", selectedYear: null, custom: { from: "", to: "" } }),
}));

/** Active chip: a year when a year slice is selected, else the preset. */
export function activeChip(s: FilterSelection): PresetKey | number {
	return s.selectedYear ?? s.preset;
}

export interface ResolvedFilter {
	from: number;
	to: number;
	label: string;
}

/**
 * The active range for the loaded dataset. Keyed on the selection and the
 * dataset span, not on from/to: `resolveRange` reads the clock for the
 * relative presets, so the memo must re-run whenever the selection changes
 * (the same rule as the web `MusicView`).
 */
export function useResolvedRange(): ResolvedFilter {
	const preset = useFilterStore((s) => s.preset);
	const selectedYear = useFilterStore((s) => s.selectedYear);
	const custom = useFilterStore((s) => s.custom);
	const meta = useDatasetStore((s) => s.meta);
	const minTs = meta?.minTs ?? 0;
	const maxTs = meta?.maxTs ?? 0;
	return useMemo(() => {
		const { range, label } = resolveRange(
			{ preset, selectedYear, custom },
			minTs,
			maxTs,
		);
		return { from: range.from, to: range.to, label };
	}, [preset, selectedYear, custom, minTs, maxTs]);
}
