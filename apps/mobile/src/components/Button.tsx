import type { ReactNode } from "react";
import { Pressable, StyleSheet } from "react-native";

import { colors, fonts, radius, space } from "@/theme";

import { AppText } from "./AppText";

export type ButtonProps = {
	label: string;
	onPress?: () => void;
	variant?: "primary" | "secondary";
	icon?: ReactNode;
	grow?: boolean;
	disabled?: boolean;
	testID?: string;
	/** Defaults to `label`: iOS would also read the icon's symbol name. */
	accessibilityLabel?: string;
};

/** Brand button: light primary or dark secondary, as in the mockups. */
export function Button({
	label,
	onPress,
	variant = "primary",
	icon,
	grow = false,
	disabled = false,
	testID,
	accessibilityLabel = label,
}: ButtonProps) {
	const primary = variant === "primary";
	return (
		<Pressable
			onPress={onPress}
			disabled={disabled}
			testID={testID}
			accessibilityLabel={accessibilityLabel}
			accessibilityRole="button"
			accessibilityState={{ disabled }}
			style={({ pressed }) => [
				styles.button,
				primary ? styles.primary : styles.secondary,
				grow && styles.grow,
				pressed && styles.pressed,
				disabled && styles.disabled,
			]}
		>
			{icon}
			<AppText
				variant="label"
				style={[
					styles.label,
					{ color: primary ? colors.primaryForeground : colors.foreground },
				]}
			>
				{label}
			</AppText>
		</Pressable>
	);
}

const styles = StyleSheet.create({
	button: {
		minHeight: 40,
		flexDirection: "row",
		alignItems: "center",
		justifyContent: "center",
		gap: space.sm - 2,
		paddingHorizontal: space.lg,
		borderRadius: radius.control,
	},
	primary: { backgroundColor: colors.primary },
	secondary: { backgroundColor: colors.secondary },
	grow: { flex: 1 },
	pressed: { opacity: 0.8 },
	disabled: { opacity: 0.45 },
	label: { fontFamily: fonts.semibold, fontSize: 13 },
});
