import { formatDuration } from "@musalytics/core/lib/format";
import { series, colors as tokenColors } from "@musalytics/tokens";

import { colors, maxContentWidth, navigationTheme, palette } from "../index";

describe("mobile theme", () => {
	it("takes every color from the token package", () => {
		expect(colors).toBe(tokenColors);
		expect(palette.series).toBe(series);
		expect(navigationTheme.colors.background).toBe(tokenColors.background);
		expect(navigationTheme.dark).toBe(true);
	});

	it("caps content width for tablets", () => {
		expect(maxContentWidth).toBe(640);
	});

	it("resolves workspace core modules", () => {
		expect(formatDuration(83640)).toBe("23h 14m");
	});
});
