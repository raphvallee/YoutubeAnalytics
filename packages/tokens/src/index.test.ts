import { describe, expect, it } from "vitest";

import {
	achromaticOklchToHex,
	colorSource,
	colors,
	darkCssVars,
	toCssBlock,
} from "./index";

describe("tokens", () => {
	it("every achromatic mobile color equals its oklch CSS source", () => {
		let checked = 0;
		for (const [key, cssName] of Object.entries(colorSource)) {
			const hex = achromaticOklchToHex(darkCssVars[cssName]);
			if (hex === null) continue;
			expect(colors[key as keyof typeof colors], key).toBe(hex);
			checked++;
		}
		expect(checked).toBeGreaterThanOrEqual(15);
	});

	it("alpha colors keep the CSS alpha", () => {
		expect(darkCssVars.border).toBe("oklch(1 0 0 / 10%)");
		expect(colors.border).toBe("rgba(255, 255, 255, 0.1)");
		expect(darkCssVars.input).toBe("oklch(1 0 0 / 15%)");
		expect(colors.input).toBe("rgba(255, 255, 255, 0.15)");
	});

	it("generates a CSS custom-property block", () => {
		const css = toCssBlock(".dark", { background: "oklch(0.145 0 0)" });
		expect(css).toBe(".dark {\n  --background: oklch(0.145 0 0);\n}\n");
	});
});
