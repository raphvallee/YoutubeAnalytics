/**
 * Mobile theme built from `@musalytics/tokens` (docs/MOBILE.md §3.2). Colors
 * are never redefined here: every value comes from the token package, so web
 * and mobile cannot drift. Only platform things live here (font family names,
 * spacing in points, content width).
 */

import {
	chart,
	heat,
	otherColor,
	series,
	colors as tokenColors,
	radius as tokenRadius,
} from "@musalytics/tokens";
import { DarkTheme, type Theme } from "expo-router";

export const colors = tokenColors;
export const palette = { series, other: otherColor, heat, chart } as const;
export const radius = { card: tokenRadius.px, pill: 7, control: 9 } as const;

export const space = {
	xs: 4,
	sm: 8,
	md: 12,
	lg: 16,
	xl: 24,
	xxl: 32,
} as const;

/** Content never grows wider than this on tablets and foldables (§0.12). */
export const maxContentWidth = 640;

/**
 * Font family names registered by `useBrandFonts`. Each weight is its own
 * family so the same name works on iOS and Android without `fontWeight`.
 */
export const fonts = {
	regular: "Geist_400Regular",
	medium: "Geist_500Medium",
	semibold: "Geist_600SemiBold",
	bold: "Geist_700Bold",
	mono: "GeistMono_400Regular",
	monoMedium: "GeistMono_500Medium",
} as const;

export const type = {
	title: { fontFamily: fonts.semibold, fontSize: 22, lineHeight: 28 },
	cardTitle: { fontFamily: fonts.medium, fontSize: 15, lineHeight: 20 },
	body: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 20 },
	label: { fontFamily: fonts.regular, fontSize: 12, lineHeight: 16 },
	caption: { fontFamily: fonts.regular, fontSize: 11, lineHeight: 15 },
	stat: {
		fontFamily: fonts.semibold,
		fontSize: 22,
		lineHeight: 26,
		fontVariant: ["tabular-nums"] as const,
	},
	mono: { fontFamily: fonts.mono, fontSize: 12, lineHeight: 16 },
} as const;

/** React Navigation theme: native chrome on the brand canvas. */
export const navigationTheme: Theme = {
	...DarkTheme,
	colors: {
		...DarkTheme.colors,
		primary: tokenColors.primary,
		background: tokenColors.background,
		card: tokenColors.background,
		text: tokenColors.foreground,
		border: tokenColors.border,
		notification: tokenColors.destructive,
	},
};
