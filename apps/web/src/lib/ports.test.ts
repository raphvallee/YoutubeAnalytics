import { sha1HexNoble } from "@musalytics/core/hash/sha1";
import { describe, expect, it } from "vitest";

import { blobByteSource, sha1Hex } from "./ports";

describe("web ports", () => {
	it("crypto.subtle SHA-1 matches the pure-JS core adapter byte for byte", async () => {
		const samples = [
			"",
			"2024-03-01T10:00:00.000Z::dQw4w9WgXcQ",
			"Björk - Jóga 夜曲 🎵",
			"lone \ud800 surrogate",
		];
		for (const text of samples) {
			expect(await sha1Hex(text)).toBe(await sha1HexNoble(text));
		}
	});

	it("blobByteSource reads ranges and clamps past the end", async () => {
		const src = blobByteSource(new Blob([new Uint8Array([1, 2, 3, 4, 5])]));
		expect(src.size).toBe(5);
		expect([...(await src.read(1, 3))]).toEqual([2, 3, 4]);
		expect([...(await src.read(3, 10))]).toEqual([4, 5]);
		expect([...(await src.read(9, 2))]).toEqual([]);
	});
});
