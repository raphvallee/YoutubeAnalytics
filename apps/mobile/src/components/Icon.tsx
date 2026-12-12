import { SymbolView } from "expo-symbols";
import type { ComponentProps } from "react";
import type { ColorValue, StyleProp, ViewStyle } from "react-native";

import { colors } from "@/theme";

type SymbolName = ComponentProps<typeof SymbolView>["name"];

export type IconProps = {
	/** SF Symbol name on iOS, Material Symbol name on Android (§3.3). */
	ios: Extract<SymbolName, string>;
	android: string;
	size?: number;
	color?: ColorValue;
	style?: StyleProp<ViewStyle>;
};

/** SF Symbols on iOS, Material Symbols on Android, through `expo-symbols`. */
export function Icon({
	ios,
	android,
	size = 22,
	color = colors.foreground,
	style,
}: IconProps) {
	return (
		<SymbolView
			name={{ ios, android, web: android } as SymbolName}
			size={size}
			tintColor={color}
			style={[{ width: size, height: size }, style]}
		/>
	);
}
