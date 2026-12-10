import { Text, type TextProps } from "react-native";
import { colors, type as typeScale } from "@/theme";

export type AppTextProps = TextProps & {
	variant?: keyof typeof typeScale;
	tone?: "default" | "muted" | "destructive";
};

const TONES = {
	default: colors.foreground,
	muted: colors.mutedForeground,
	destructive: colors.destructive,
} as const;

/** Brand text: Geist on the dark canvas, with the shared type scale. */
export function AppText({
	variant = "body",
	tone = "default",
	style,
	...rest
}: AppTextProps) {
	return (
		<Text
			{...rest}
			style={[typeScale[variant], { color: TONES[tone] }, style]}
		/>
	);
}
