import type {
	CustomDates,
	FilterSelection,
	PresetKey,
} from "@musalytics/core/filters/resolveRange";
import { create } from "zustand";

export { resolveRange } from "@musalytics/core/filters/resolveRange";
export type { CustomDates, PresetKey };

interface FilterState extends FilterSelection {
	setPreset: (p: PresetKey) => void;
	setYear: (y: number) => void;
	setCustom: (c: Partial<CustomDates>) => void;
	reset: () => void;
}

export const useFilterStore = create<FilterState>((set) => ({
	preset: "all",
	selectedYear: null,
	custom: { from: "", to: "" },
	setPreset: (preset) => set({ preset, selectedYear: null }),
	setYear: (selectedYear) => set({ selectedYear }),
	setCustom: (c) =>
		set((s) => ({
			custom: { ...s.custom, ...c },
			preset: "custom",
			selectedYear: null,
		})),
	reset: () =>
		set({ preset: "all", selectedYear: null, custom: { from: "", to: "" } }),
}));

/** Active preset selector: preset==='all' with selectedYear set means a year slice. */
export function activePreset(s: FilterState): PresetKey | number {
	if (s.selectedYear !== null) return s.selectedYear;
	return s.preset;
}
