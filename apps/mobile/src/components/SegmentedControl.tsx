import { Pressable, StyleSheet, View } from "react-native";

import { hapticChange } from "@/lib/haptics";
import { colors, fonts, radius, space } from "@/theme";

import { AppText } from "./AppText";

export type SegmentOption<T extends string> = {
	value: T;
	title: string;
	subtitle?: string;
	/** Selected state uses the destructive color (Replace). */
	destructive?: boolean;
	testID?: string;
};

export type SegmentedControlProps<T extends string> = {
	value: T;
	options: SegmentOption<T>[];
	onChange: (value: T) => void;
	disabled?: boolean;
	accessibilityLabel?: string;
};

/**
 * Two or three exclusive choices with a line of explanation each (Add /
 * Replace). Brand-styled like the web control; the selected segment is the
 * white pill, or the destructive color for a destructive choice.
 */
export function SegmentedControl<T extends string>({
	value,
	options,
	onChange,
	disabled = false,
	accessibilityLabel,
}: SegmentedControlProps<T>) {
	return (
		<View
			style={styles.group}
			accessibilityRole="radiogroup"
			accessibilityLabel={accessibilityLabel}
		>
			{options.map((option, i) => {
				const selected = option.value === value;
				const fg = selected
					? option.destructive
						? colors.foreground
						: colors.primaryForeground
					: colors.foreground;
				return (
					<Pressable
						key={option.value}
						testID={option.testID}
						disabled={disabled}
						onPress={() => {
							if (!selected) hapticChange();
							onChange(option.value);
						}}
						accessibilityRole="radio"
						accessibilityState={{ checked: selected, disabled }}
						style={({ pressed }) => [
							styles.segment,
							i > 0 && styles.divider,
							selected &&
								(option.destructive
									? styles.selectedDestructive
									: styles.selected),
							pressed && !selected && styles.pressed,
							disabled && styles.disabled,
						]}
					>
						<AppText style={[styles.title, { color: fg }]}>
							{option.title}
						</AppText>
						{option.subtitle ? (
							<AppText
								variant="caption"
								style={{
									color: selected ? fg : colors.mutedForeground,
									opacity: selected ? 0.8 : 1,
								}}
							>
								{option.subtitle}
							</AppText>
						) : null}
					</Pressable>
				);
			})}
		</View>
	);
}

const styles = StyleSheet.create({
	group: {
		flexDirection: "row",
		borderWidth: StyleSheet.hairlineWidth * 2,
		borderColor: colors.border,
		borderRadius: radius.control,
		overflow: "hidden",
	},
	segment: {
		flex: 1,
		paddingHorizontal: space.md,
		paddingVertical: space.sm,
		gap: 2,
	},
	divider: {
		borderLeftWidth: StyleSheet.hairlineWidth * 2,
		borderLeftColor: colors.border,
	},
	selected: { backgroundColor: colors.primary },
	selectedDestructive: { backgroundColor: colors.destructive },
	pressed: { backgroundColor: colors.accent },
	disabled: { opacity: 0.6 },
	title: { fontFamily: fonts.medium, fontSize: 13, lineHeight: 18 },
});
