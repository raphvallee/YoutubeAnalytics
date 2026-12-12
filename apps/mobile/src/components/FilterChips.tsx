/**
 * Time filter row under the large title (§3.4 `TimeFilterToolbar`): brand
 * chips for All time, the relative presets and the dataset years, newest
 * year first as on web. On Android the active chip carries the Material check
 * mark; on iOS it is the white pill. A custom range shows as its own active
 * chip at the start, and tapping it re-opens the range picker.
 */

import { type ComponentRef, useEffect, useRef } from "react";
import {
	Platform,
	Pressable,
	ScrollView,
	StyleSheet,
	View,
} from "react-native";
import { useReducedMotion } from "react-native-reanimated";

import { AppText } from "@/components/AppText";
import { Icon } from "@/components/Icon";
import { hapticChange } from "@/lib/haptics";
import { activeChip, type PresetKey, useFilterStore } from "@/state/filters";
import { colors, fonts, radius, space } from "@/theme";

const PRESETS: { key: PresetKey; label: string }[] = [
	{ key: "all", label: "All time" },
	{ key: "week", label: "7 days" },
	{ key: "month", label: "30 days" },
	{ key: "year", label: "365 days" },
];

export function FilterChips({
	years,
	customLabel,
	onCustomPress,
}: {
	years: number[];
	/** Label of the active custom range, shown as a chip. */
	customLabel: string | null;
	onCustomPress: () => void;
}) {
	const preset = useFilterStore((s) => s.preset);
	const selectedYear = useFilterStore((s) => s.selectedYear);
	const custom = useFilterStore((s) => s.custom);
	const setPreset = useFilterStore((s) => s.setPreset);
	const setYear = useFilterStore((s) => s.setYear);
	const active = activeChip({ preset, selectedYear, custom });
	const scroller = useRef<ComponentRef<typeof ScrollView>>(null);
	const isCustom = active === "custom";
	const reduceMotion = useReducedMotion();
	// The custom chip is inserted at the start; bring it into view.
	useEffect(() => {
		if (isCustom) scroller.current?.scrollTo({ x: 0, animated: !reduceMotion });
	}, [isCustom, reduceMotion]);

	return (
		<ScrollView
			ref={scroller}
			horizontal
			showsHorizontalScrollIndicator={false}
			contentContainerStyle={styles.row}
			accessibilityRole="tablist"
			testID="filter-chips"
		>
			{active === "custom" && customLabel ? (
				<Chip label={customLabel} selected onPress={onCustomPress} />
			) : null}
			{PRESETS.map((p) => (
				<Chip
					key={p.key}
					label={p.label}
					selected={active === p.key}
					onPress={() => setPreset(p.key)}
				/>
			))}
			{years.length > 0 ? <View style={styles.divider} /> : null}
			{[...years].reverse().map((y) => (
				<Chip
					key={y}
					label={String(y)}
					selected={active === y}
					onPress={() => setYear(y)}
				/>
			))}
		</ScrollView>
	);
}

function Chip({
	label,
	selected,
	onPress,
}: {
	label: string;
	selected: boolean;
	onPress: () => void;
}) {
	const android = Platform.OS === "android";
	return (
		<Pressable
			onPress={() => {
				if (!selected) hapticChange();
				onPress();
			}}
			accessibilityRole="tab"
			accessibilityState={{ selected }}
			testID={`chip-${label}`}
			style={({ pressed }) => [
				styles.chip,
				android && styles.chipAndroid,
				selected && styles.selected,
				pressed && !selected && styles.pressed,
			]}
		>
			{android && selected ? (
				<Icon
					ios="checkmark"
					android="check"
					size={14}
					color={colors.primaryForeground}
				/>
			) : null}
			<AppText
				variant="label"
				style={[styles.text, selected && styles.selectedText]}
			>
				{label}
			</AppText>
		</Pressable>
	);
}

const styles = StyleSheet.create({
	row: { gap: space.sm, paddingVertical: 2, alignItems: "center" },
	chip: {
		flexDirection: "row",
		alignItems: "center",
		gap: 4,
		paddingHorizontal: space.md,
		height: 32,
		borderRadius: radius.pill,
	},
	chipAndroid: {
		borderWidth: StyleSheet.hairlineWidth * 2,
		borderColor: colors.input,
		borderRadius: 8,
	},
	selected: { backgroundColor: colors.primary, borderColor: colors.primary },
	pressed: { backgroundColor: colors.accent },
	text: { fontFamily: fonts.medium, color: "#d4d4d4" },
	selectedText: { color: colors.primaryForeground },
	divider: { width: 1, height: 18, backgroundColor: colors.border },
});
