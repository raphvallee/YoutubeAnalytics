/**
 * World map geometry, identical to the web `WorldMap`: Natural Earth 110m
 * (world-atlas, Antarctica dropped by core), Equal Earth fitted into a
 * 960 x 500 box with a 10 unit margin. Everything is in those map units; the
 * canvas scales the whole drawing, so the paths are built once per app run.
 *
 * Zoom math (`clampView`, `zoomAt`) mirrors core `mapZoom.ts` as worklets so
 * pinch and pan run on the UI thread.
 */

import { worldFeatures } from "@musalytics/core/lib/geo";
import { geoEqualEarth, geoPath } from "d3-geo";

export const MAP_W = 960;
export const MAP_H = 500;
export const MAP_MAX_K = 10;

const projection = geoEqualEarth().fitExtent(
	[
		[10, 10],
		[MAP_W - 10, MAP_H - 10],
	],
	{ type: "Sphere" },
);
const pathGen = geoPath(projection);

export interface CountryShape {
	/** ISO 3166-1 numeric id, or a synthetic `x<i>` for unnamed territories. */
	id: string;
	d: string;
}

let shapes: CountryShape[] | null = null;

/** SVG path data per country, computed on first use. */
export function countryShapes(): CountryShape[] {
	shapes ??= worldFeatures.map((f, i) => ({
		id: f.id === undefined || f.id === null ? `x${i}` : String(f.id),
		d: pathGen(f) ?? "",
	}));
	return shapes;
}

/** [lng, lat] to map units; null for points the projection cannot place. */
export function project(lng: number, lat: number): [number, number] | null {
	return projection([lng, lat]);
}

export interface MapView {
	k: number;
	x: number;
	y: number;
}

/** Keep k in [1, MAX] and the map covering the box (core `clampView`). */
export function clampView(k: number, x: number, y: number): MapView {
	"worklet";
	const kk = Math.min(MAP_MAX_K, Math.max(1, k));
	return {
		k: kk,
		x: Math.min(0, Math.max(MAP_W - MAP_W * kk, x)),
		y: Math.min(0, Math.max(MAP_H - MAP_H * kk, y)),
	};
}

/** Scale by `factor` keeping map-box point (vx, vy) fixed (core `zoomAtPoint`). */
export function zoomAt(
	v: MapView,
	vx: number,
	vy: number,
	factor: number,
): MapView {
	"worklet";
	const k = Math.min(MAP_MAX_K, Math.max(1, v.k * factor));
	const f = k / v.k;
	return clampView(k, vx - (vx - v.x) * f, vy - (vy - v.y) * f);
}

/** Dot radius in map units, as on web: 3 + 5 * sqrt(plays / max). */
export function dotRadius(plays: number, maxPlays: number): number {
	return 3 + 5 * Math.sqrt(plays / Math.max(1, maxPlays));
}

export const HEAT_BLUR = 10;
export const HEAT_MIN_R = 9;
export const HEAT_SPAN_R = 24;
export const HEAT_MIN_OPACITY = 0.2;
export const HEAT_OPACITY_SPAN = 0.65;

/**
 * The point under a tap, in map units: the nearest place whose drawn circle
 * (or a minimum finger-sized target, `minR`) contains the tap.
 */
export function hitTest<T>(
	items: ReadonlyArray<{ x: number; y: number; r: number; item: T }>,
	mx: number,
	my: number,
	minR: number,
): T | null {
	let best: T | null = null;
	let bestD = Number.POSITIVE_INFINITY;
	for (const it of items) {
		const d = Math.hypot(it.x - mx, it.y - my);
		if (d <= Math.max(it.r, minR) && d < bestD) {
			best = it.item;
			bestD = d;
		}
	}
	return best;
}
