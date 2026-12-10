/**
 * Musalytics design tokens - the single source of truth for both platforms
 * (docs/MOBILE.md §3.2).
 *
 * - `darkCssVars` is the shadcn theme the website ships (`.dark` in
 *   `apps/web/src/index.css`, the only theme it uses). A web test asserts the
 *   stylesheet still matches it, and `toCssBlock` generates the same block.
 * - `colors` are the same values as hex / rgba for React Native, which has no
 *   oklch. A test proves each achromatic hex equals its oklch source.
 * - The data palette (series, heat ramp, chart axes) is shared verbatim.
 */

/** `.dark` CSS custom properties, name without the leading `--`. */
export const darkCssVars = {
	background: "oklch(0.145 0 0)",
	foreground: "oklch(0.985 0 0)",
	card: "oklch(0.205 0 0)",
	"card-foreground": "oklch(0.985 0 0)",
	popover: "oklch(0.205 0 0)",
	"popover-foreground": "oklch(0.985 0 0)",
	primary: "oklch(0.922 0 0)",
	"primary-foreground": "oklch(0.205 0 0)",
	secondary: "oklch(0.269 0 0)",
	"secondary-foreground": "oklch(0.985 0 0)",
	muted: "oklch(0.269 0 0)",
	"muted-foreground": "oklch(0.708 0 0)",
	accent: "oklch(0.269 0 0)",
	"accent-foreground": "oklch(0.985 0 0)",
	destructive: "oklch(0.704 0.191 22.216)",
	border: "oklch(1 0 0 / 10%)",
	input: "oklch(1 0 0 / 15%)",
	ring: "oklch(0.556 0 0)",
	"chart-1": "oklch(0.87 0 0)",
	"chart-2": "oklch(0.556 0 0)",
	"chart-3": "oklch(0.439 0 0)",
	"chart-4": "oklch(0.371 0 0)",
	"chart-5": "oklch(0.269 0 0)",
	sidebar: "oklch(0.205 0 0)",
	"sidebar-foreground": "oklch(0.985 0 0)",
	"sidebar-primary": "oklch(0.488 0.243 264.376)",
	"sidebar-primary-foreground": "oklch(0.985 0 0)",
	"sidebar-accent": "oklch(0.269 0 0)",
	"sidebar-accent-foreground": "oklch(0.985 0 0)",
	"sidebar-border": "oklch(1 0 0 / 10%)",
	"sidebar-ring": "oklch(0.556 0 0)",
} as const;

export type CssVarName = keyof typeof darkCssVars;

/** Card corner radius: `--radius: 0.625rem` on web, 10 points on mobile. */
export const radius = { css: "0.625rem", px: 10 } as const;

/** Theme colors for platforms without oklch (React Native). */
export const colors = {
	background: "#0a0a0a",
	foreground: "#fafafa",
	card: "#171717",
	cardForeground: "#fafafa",
	popover: "#171717",
	popoverForeground: "#fafafa",
	primary: "#e5e5e5",
	primaryForeground: "#171717",
	secondary: "#262626",
	secondaryForeground: "#fafafa",
	muted: "#262626",
	mutedForeground: "#a1a1a1",
	accent: "#262626",
	accentForeground: "#fafafa",
	destructive: "#ff6467",
	border: "rgba(255, 255, 255, 0.1)",
	input: "rgba(255, 255, 255, 0.15)",
	ring: "#737373",
} as const;

/** Which CSS variable each mobile color comes from. */
export const colorSource: Record<keyof typeof colors, CssVarName> = {
	background: "background",
	foreground: "foreground",
	card: "card",
	cardForeground: "card-foreground",
	popover: "popover",
	popoverForeground: "popover-foreground",
	primary: "primary",
	primaryForeground: "primary-foreground",
	secondary: "secondary",
	secondaryForeground: "secondary-foreground",
	muted: "muted",
	mutedForeground: "muted-foreground",
	accent: "accent",
	accentForeground: "accent-foreground",
	destructive: "destructive",
	border: "border",
	input: "input",
	ring: "ring",
};

/** Categorical chart series, fixed slot order (entity-bound, never cycled). */
export const series = [
	"#3987e5",
	"#d95926",
	"#199e70",
	"#c98500",
	"#d55181",
	"#008300",
	"#9085e9",
	"#e66767",
] as const;

/** The "Other" bucket color, never a categorical slot. */
export const otherColor = "#898781";

/** Sequential heat ramp, low to high, plus the empty-cell color. */
export const heat = {
	levels: ["#184f95", "#256abf", "#5598e7", "#86b6ef"],
	empty: "#232322",
} as const;

/** Chart chrome shared by every chart. */
export const chart = {
	tick: "#898781",
	grid: "#2c2c2a",
	axis: "#383835",
	/** Background of exported chart images (12px margin). */
	exportBackground: "#0d0d0d",
} as const;

/** Render a CSS custom-property block, e.g. `toCssBlock(".dark", darkCssVars)`. */
export function toCssBlock(
	selector: string,
	vars: Readonly<Record<string, string>>,
): string {
	const lines = Object.entries(vars).map(
		([name, value]) => `  --${name}: ${value};`,
	);
	return `${selector} {\n${lines.join("\n")}\n}\n`;
}

/**
 * Hex for an achromatic oklch color (`oklch(L 0 0)`), or null when the color
 * has chroma or an alpha. Used to prove `colors` match `darkCssVars`.
 */
export function achromaticOklchToHex(value: string): string | null {
	const m = /^oklch\(([\d.]+) 0 0\)$/.exec(value);
	if (!m) return null;
	const linear = Number(m[1]) ** 3;
	const srgb =
		linear <= 0.0031308 ? 12.92 * linear : 1.055 * linear ** (1 / 2.4) - 0.055;
	const byte = Math.round(Math.min(1, Math.max(0, srgb)) * 255);
	const hex = byte.toString(16).padStart(2, "0");
	return `#${hex}${hex}${hex}`;
}
