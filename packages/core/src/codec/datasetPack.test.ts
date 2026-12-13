import { sha1 } from "@noble/hashes/legacy.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import { describe, expect, it } from "vitest";

import { sha1HexSync } from "../hash/sha1";
import type { StreamRecord } from "../model/types";
import {
	decodePack,
	encodePack,
	PACK_VERSION,
	PackError,
	packVersion,
} from "./datasetPack";

function rng(seed: number) {
	let s = seed >>> 0 || 1;
	return () => {
		s ^= s << 13;
		s ^= s >>> 17;
		s ^= s << 5;
		return (s >>> 0) / 0x1_0000_0000;
	};
}

const WORDS = [
	"Björk",
	"夜曲",
	"Same Name",
	"",
	"Future - Topic",
	"🎵",
	"a\ud800b",
	"x".repeat(300),
];

function randomRecords(
	seed: number,
	n: number,
	hexIds: boolean,
): StreamRecord[] {
	const r = rng(seed);
	const pick = <T>(xs: readonly T[]) => xs[Math.floor(r() * xs.length)] as T;
	const maybe = (v: string) => (r() < 0.2 ? null : v);
	return Array.from({ length: n }, (_, i) => ({
		id: hexIds ? sha1HexSync(`${seed}:${i}`) : `id-${seed}-${i}-${pick(WORDS)}`,
		ts: Math.floor(r() * 2_000_000_000_000) + (r() < 0.1 ? 0.5 : 0),
		kind: r() < 0.6 ? "music" : "youtube",
		videoId: maybe(`v${Math.floor(r() * 50)}`),
		title: `${pick(WORDS)} ${pick(WORDS)}`,
		rawTitle: `Vous avez regardé ${pick(WORDS)}`,
		artist: maybe(pick(WORDS)),
		artistKey: pick(WORDS).toLowerCase(),
		artistConfidence: pick(["topic", "parsed", "unknown"] as const),
		channel: maybe(pick(WORDS)),
		channelId: maybe(`UC${Math.floor(r() * 9)}`),
		adDriven: r() < 0.05,
	}));
}

describe("dataset pack", () => {
	it("round-trips random datasets exactly (property test)", () => {
		for (let seed = 1; seed <= 40; seed++) {
			const records = randomRecords(
				seed,
				1 + ((seed * 37) % 400),
				seed % 2 === 0,
			);
			expect(decodePack(encodePack(records))).toEqual(records);
		}
	});

	it("round-trips an empty dataset", () => {
		const bytes = encodePack([]);
		expect(packVersion(bytes)).toBe(PACK_VERSION);
		expect(decodePack(bytes)).toEqual([]);
	});

	it("stores 40-hex ids as 20 raw bytes", () => {
		const hex = randomRecords(5, 100, true);
		const other = hex.map((r, i) => ({ ...r, id: i === 0 ? "short" : r.id }));
		expect(encodePack(hex).length).toBeLessThan(encodePack(other).length);
	});

	it("golden: a deterministic 20k-row fixture encodes to pinned bytes", () => {
		const records = randomRecords(0x9e3779b9, 20_000, true);
		const bytes = encodePack(records);
		expect(bytes.length).toBe(GOLDEN_LENGTH);
		expect(bytesToHex(sha1(bytes))).toBe(GOLDEN_SHA1);
		expect(decodePack(bytes)).toEqual(records);
	});

	it("rejects foreign, truncated and future-version data", () => {
		const bytes = encodePack(randomRecords(3, 10, true));
		expect(() => decodePack(new Uint8Array([1, 2, 3]))).toThrow(PackError);
		expect(() => decodePack(bytes.subarray(0, bytes.length - 1))).toThrow(
			PackError,
		);
		const future = bytes.slice();
		future[4] = PACK_VERSION + 1;
		expect(() => decodePack(future)).toThrow(/not supported/);
	});
});

const GOLDEN_LENGTH = 1153464;
// Pinned from the v1 encoder. A change here means the byte format changed:
// bump PACK_VERSION and raise `minimum` in version.json (MOBILE.md §2.4).
const GOLDEN_SHA1 = "53a69cbafc629da08bb98022bafa95603276e3f6";
