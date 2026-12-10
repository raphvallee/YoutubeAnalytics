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
