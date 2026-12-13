import { Text, type TextProps } from "react-native";

import { colors, type as typeScale } from "@/theme";

/**
 * Font scale cap per variant. Text follows the system font size (Android font
 * scale, iOS Dynamic Type); dense variants (counts, captions, leaderboard
 * numbers) stop growing at a cap so rows and tiles keep their layout.
 * `undefined` means no cap.
 */
const MAX_SCALE: Record<keyof typeof typeScale, number | undefined> = {
	title: undefined,
	cardTitle: 2,
	body: 2,
	label: 1.5,
	caption: 1.5,
	stat: 1.3,
	mono: 1.3,
};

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
			maxFontSizeMultiplier={MAX_SCALE[variant]}
			{...rest}
			style={[typeScale[variant], { color: TONES[tone] }, style]}
		/>
	);
}
