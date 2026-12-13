/**
 * Renders the app icon, adaptive icon layers and splash image from the SVG
 * sources in assets/brand/ (docs/MOBILE.md §3.3).
 *
 *   bun run icons        (from apps/mobile)
 *
 * The PNGs are committed, so a build never needs this script. Re-run it after
 * editing an SVG.
 */

import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { Resvg } from "@resvg/resvg-js";

const root = join(import.meta.dir, "..");
const brand = (name: string) =>
	readFileSync(join(root, "assets/brand", name), "utf8");
const out = (name: string) => join(root, "assets/images", name);

/**
 * Zooms the 60-unit design grid out so it covers `fraction` of the canvas,
 * centered. Android adaptive icons are drawn on a 108dp canvas of which the
 * launcher shows about 72dp, so the grid gets 72/108 of it.
 */
function zoomOut(svg: string, fraction: number): string {
	const size = 60 / fraction;
	const offset = (size - 60) / 2;
	return svg.replace(
		'viewBox="0 0 60 60"',
		`viewBox="${-offset} ${-offset} ${size} ${size}"`,
	);
}

function render(svg: string, file: string, size = 1024): void {
	const png = new Resvg(svg, {
		fitTo: { mode: "width", value: size },
		background: "rgba(0,0,0,0)",
	})
		.render()
		.asPng();
	writeFileSync(out(file), png);
	console.log(`wrote assets/images/${file} (${png.length} bytes)`);
}

const mark = brand("mark.svg");
const bars = brand("bars.svg");
const mono = brand("bars-mono.svg");
const ADAPTIVE = 72 / 108;

// iOS (and the generic `icon`): full-bleed, opaque. The OS applies the mask.
render(mark, "icon.png");
// iOS 18+ dark and tinted appearances: transparent background, the system
// draws its own dark or tinted backdrop.
render(bars, "icon-ios-dark.png");
render(mono, "icon-ios-tinted.png");
// Android adaptive icon: background is a flat color in app.json.
render(zoomOut(bars, ADAPTIVE), "android-icon-foreground.png");
render(zoomOut(mono, ADAPTIVE), "android-icon-monochrome.png");
// Splash: the bars alone on the canvas color set in app.json.
render(bars, "splash-icon.png", 512);

/**
 * UI icons for native menus and header toolbars on Android, which take image
 * sources rather than symbol names. Paths are Material Icons (Apache 2.0),
 * 24dp grid, white so the system tints them. Rendered at 1x, 2x and 3x.
 */
const UI_ICONS: Record<string, string> = {
	search:
		"M15.5 14h-.79l-.28-.27C15.41 12.59 16 11.11 16 9.5 16 5.91 13.09 3 9.5 3S3 5.91 3 9.5 5.91 16 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z",
	"date-range":
		"M9 11H7v2h2v-2zm4 0h-2v2h2v-2zm4 0h-2v2h2v-2zm2-7h-1V2h-2v2H8V2H6v2H5c-1.11 0-1.99.9-1.99 2L3 20c0 1.1.89 2 2 2h14c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 16H5V9h14v11z",
	"more-vert":
		"M12 8c1.1 0 2-.9 2-2s-.9-2-2-2-2 .9-2 2 .9 2 2 2zm0 2c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm0 6c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2z",
	share:
		"M18 16.08c-.76 0-1.44.3-1.96.77L8.91 12.7c.05-.23.09-.46.09-.7s-.04-.47-.09-.7l7.05-4.11c.54.5 1.25.81 2.04.81 1.66 0 3-1.34 3-3s-1.34-3-3-3-3 1.34-3 3c0 .24.04.47.09.7L8.04 9.81C7.5 9.31 6.79 9 6 9c-1.66 0-3 1.34-3 3s1.34 3 3 3c.79 0 1.5-.31 2.04-.81l7.12 4.16c-.05.21-.08.43-.08.65 0 1.61 1.31 2.92 2.92 2.92 1.61 0 2.92-1.31 2.92-2.92s-1.31-2.92-2.92-2.92z",
	download: "M19 9h-4V3H9v6H5l7 7 7-7zM5 18v2h14v-2H5z",
	check: "M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z",
	"open-in-new":
		"M19 19H5V5h7V3H5c-1.11 0-2 .9-2 2v14c0 1.1.89 2 2 2h14c1.1 0 2-.9 2-2v-7h-2v7zM14 3v2h3.59l-9.83 9.83 1.41 1.41L19 6.41V10h2V3h-7z",
	copy: "M16 1H4c-1.1 0-2 .9-2 2v14h2V3h12V1zm3 4H8c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h11c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm0 16H8V7h11v14z",
};

for (const [name, d] of Object.entries(UI_ICONS)) {
	const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="#ffffff" d="${d}"/></svg>`;
	for (const scale of [1, 2, 3]) {
		const png = new Resvg(svg, {
			fitTo: { mode: "width", value: 24 * scale },
			background: "rgba(0,0,0,0)",
		})
			.render()
			.asPng();
		const file = `${name}${scale === 1 ? "" : `@${scale}x`}.png`;
		writeFileSync(join(root, "assets/icons", file), png);
	}
	console.log(`wrote assets/icons/${name}.png (1x, 2x, 3x)`);
}
