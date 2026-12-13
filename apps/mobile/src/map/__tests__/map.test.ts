import {
	clampView as coreClamp,
	zoomAtPoint as coreZoom,
} from "@musalytics/core/lib/mapZoom";
import type { ArtistOrigin } from "@musalytics/core/model/types";

import {
	clampView,
	countryShapes,
	dotRadius,
	hitTest,
	project,
	zoomAt,
} from "../geometry";
import {
	mapPoints,
	originRows,
	placedLine,
	playsLine,
	shadedCountryIds,
} from "../points";

function origin(over: Partial<ArtistOrigin>): ArtistOrigin {
	return {
		artistKey: "k",
		artistName: "K",
		resolvedAt: 1,
		mbid: "m",
		resolvedName: "K",
		precision: "city",
		placeName: "Los Angeles",
		subdivisionName: "California",
		countryName: "United States",
		countryCode: "US",
		lat: 34,
		lng: -118,
		...over,
	};
}

const cache: ArtistOrigin[] = [
	origin({ artistKey: "billie", artistName: "Billie Eilish" }),
	origin({ artistKey: "doja", artistName: "Doja Cat", resolvedName: "Doja" }),
	origin({
		artistKey: "am",
		artistName: "Arctic Monkeys",
		placeName: "Sheffield",
		subdivisionName: "England",
		countryName: "United Kingdom",
		countryCode: "GB",
		lat: 53.4,
		lng: -1.5,
	}),
	origin({
		artistKey: "gone",
		artistName: "Gone",
		placeName: "Paris",
		countryCode: "FR",
	}),
	origin({
		artistKey: "miss",
		artistName: "Nobody",
		precision: "miss",
		mbid: null,
		resolvedName: null,
		placeName: null,
		subdivisionName: null,
		countryName: null,
		countryCode: null,
		lat: null,
		lng: null,
	}),
];
const plays = new Map([
	["billie", { artist: "Billie Eilish", plays: 1284 }],
	["doja", { artist: "Doja Cat", plays: 412 }],
	["am", { artist: "Arctic Monkeys", plays: 846 }],
	["miss", { artist: "Nobody", plays: 999 }],
]);

describe("map points", () => {
	it("groups by place, drops unplayed and misses, plays desc", () => {
		const points = mapPoints(cache, plays);
		expect(points.map((p) => [p.place, p.plays])).toEqual([
			["Los Angeles", 1696],
			["Sheffield", 846],
		]);
		expect(points[0]?.artists.map((a) => a.name)).toEqual([
			"Billie Eilish",
			"Doja Cat",
		]);
		expect(playsLine(points[0] as never)).toBe(
			"1,696 all-time plays · 2 artists",
		);
	});

	it("shades the countries of played origins by ISO numeric id", () => {
		expect([...shadedCountryIds(cache, plays)].sort()).toEqual(["826", "840"]);
	});

	it("lists placed artists by plays, misses last, with mismatch hints", () => {
		const rows = originRows(cache, plays);
		expect(rows.map((r) => r.artistKey)).toEqual([
			"billie",
			"am",
			"doja",
			// Web order: unplaced rows tie at 0, then raw plays break the tie.
			"miss",
			"gone",
		]);
		expect(rows.find((r) => r.artistKey === "doja")?.mismatch).toBe(true);
		expect(rows[0]?.origin).toBe("Los Angeles, California, United States");
		expect(placedLine(cache)).toBe("4 / 5 artists placed");
	});
});

describe("map geometry", () => {
	it("projects into the 960 x 500 box like the web map", () => {
		expect(countryShapes().length).toBeGreaterThan(150);
		const [x, y] = project(0, 0) ?? [0, 0];
		expect(x).toBeCloseTo(480, 0);
		expect(y).toBeCloseTo(250, 0);
	});

	it("zoom math matches core mapZoom", () => {
		const v = { k: 2, x: -100, y: -50 };
		expect(zoomAt(v, 300, 200, 1.8)).toEqual(coreZoom(v, 300, 200, 1.8));
		expect(clampView(12, 50, -9999)).toEqual(
			coreClamp({ k: 12, x: 50, y: -9999 }),
		);
	});

	it("hit-tests the nearest place within a finger-sized target", () => {
		const items = [
			{ x: 10, y: 10, r: 3, item: "a" },
			{ x: 30, y: 10, r: 3, item: "b" },
		];
		expect(hitTest(items, 12, 10, 8)).toBe("a");
		expect(hitTest(items, 26, 10, 8)).toBe("b");
		expect(hitTest(items, 100, 100, 8)).toBeNull();
		expect(dotRadius(100, 100)).toBe(8);
	});
});
