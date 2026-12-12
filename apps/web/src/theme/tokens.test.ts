import { OTHER_COLOR, SERIES_COLORS } from "@musalytics/core/lib/palette";
import { darkCssVars, otherColor, series } from "@musalytics/tokens";
import { describe, expect, it } from "vitest";

import css from "../index.css?raw";

/** Parse the `--name: value;` declarations of the first `selector { ... }` block. */
function cssVarsOf(source: string, selector: string): Record<string, string> {
	const start = source.indexOf(`${selector} {`);
	if (start < 0) throw new Error(`${selector} block not found`);
	const body = source.slice(start, source.indexOf("}", start));
	const vars: Record<string, string> = {};
	for (const m of body.matchAll(/--([\w-]+):\s*([^;]+);/g)) {
		vars[m[1] as string] = (m[2] as string).trim();
	}
	return vars;
}

describe("index.css matches @musalytics/tokens", () => {
	it(".dark custom properties equal darkCssVars exactly", () => {
		expect(cssVarsOf(css, ".dark")).toEqual(darkCssVars);
	});

	it("the chart palette equals the token series", () => {
		expect(SERIES_COLORS).toEqual([...series]);
		expect(OTHER_COLOR).toBe(otherColor);
	});
});
