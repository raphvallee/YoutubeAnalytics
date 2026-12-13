import { Pressable, StyleSheet } from "react-native";

import { hapticChange } from "@/lib/haptics";
import { colors, fonts, radius, space } from "@/theme";

import { AppText } from "./AppText";

export type PillProps = {
	label: string;
	selected?: boolean;
	onPress?: () => void;
};

/** Time-preset pill: white when active, like the website toolbar (§3.1). */
export function Pill({ label, selected = false, onPress }: PillProps) {
	return (
		<Pressable
			onPress={
				onPress &&
				(() => {
					if (!selected) hapticChange();
					onPress();
				})
			}
			accessibilityRole="button"
			accessibilityState={{ selected }}
			style={({ pressed }) => [
				styles.pill,
				selected && styles.selected,
				pressed && !selected && styles.pressed,
			]}
		>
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
	pill: {
		paddingHorizontal: space.md,
		paddingVertical: space.sm,
		borderRadius: radius.pill,
	},
	selected: { backgroundColor: colors.primary },
	pressed: { backgroundColor: colors.accent },
	text: { fontFamily: fonts.medium, color: "#d4d4d4" },
	selectedText: { color: colors.primaryForeground },
});
