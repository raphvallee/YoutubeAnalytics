import { Pressable, StyleSheet } from "react-native";

import { colors } from "@/theme";

import { Icon, type IconProps } from "./Icon";

export type HeaderButtonProps = Pick<IconProps, "ios" | "android"> & {
	label: string;
	onPress: () => void;
};

/** Icon button for the native header (`headerRight`). */
export function HeaderButton({
	ios,
	android,
	label,
	onPress,
}: HeaderButtonProps) {
	return (
		<Pressable
			onPress={onPress}
			accessibilityRole="button"
			accessibilityLabel={label}
			hitSlop={8}
			style={({ pressed }) => [styles.button, pressed && styles.pressed]}
		>
			<Icon ios={ios} android={android} color={colors.foreground} />
		</Pressable>
	);
}

const styles = StyleSheet.create({
	button: {
		width: 40,
		height: 40,
		alignItems: "center",
		justifyContent: "center",
		borderRadius: 20,
	},
	pressed: { backgroundColor: colors.accent },
});
