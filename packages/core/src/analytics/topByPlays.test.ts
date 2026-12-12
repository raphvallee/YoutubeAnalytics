import { describe, expect, it } from "vitest";

import { syntheticRng } from "../fixtures/synthetic";
import { topByPlays } from "./topByPlays";

describe("topByPlays", () => {
	it("equals a full sort then slice, ties and stability included", () => {
		for (let seed = 1; seed <= 200; seed++) {
			const r = syntheticRng(seed);
			const n = Math.floor(r() * 60);
			const items = Array.from({ length: n }, (_, i) => ({
				name: ["b", "a", "B", "é", "e", ""][Math.floor(r() * 6)] as string,
				plays: Math.floor(r() * 5),
				i,
			}));
			const limit = Math.floor(r() * 30);
			const tie = (a: (typeof items)[number], b: (typeof items)[number]) =>
				a.name.localeCompare(b.name);
			const expected = [...items]
				.sort((a, b) => b.plays - a.plays || tie(a, b))
				.slice(0, limit);
			expect(topByPlays([...items], limit, tie)).toEqual(expected);
		}
	});
});
