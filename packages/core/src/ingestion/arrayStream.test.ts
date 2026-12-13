import { describe, expect, it } from "vitest";

import fixtureJson from "../test/fixtures/takeout-fixture.json";
import { encodeUtf8 } from "../text/utf8";
import {
	ArrayStreamError,
	JsonArrayStream,
	splitJsonArray,
} from "./arrayStream";

let seed = 7;
function rnd(): number {
	seed = (seed * 1103515245 + 12345) & 0x7fffffff;
	return seed / 0x7fffffff;
}

function chunked(text: string, maxChunk: number): string[] {
	const out: string[] = [];
	let at = 0;
	while (at < text.length) {
		const n = 1 + Math.floor(rnd() * maxChunk);
		out.push(text.slice(at, at + n));
		at += n;
	}
	return out;
}

function collect(chunks: string[], batchSize = 3) {
	const batches: unknown[][] = [];
	const s = new JsonArrayStream({ batchSize, onBatch: (b) => batches.push(b) });
	for (const c of chunks) s.feed(c);
	s.end();
	return batches;
}

const TRICKY = [
	{ title: 'brace } in "string" { and [ ]', n: 1 },
	{ esc: 'quote \\" backslash \\ end', nested: { a: [1, { b: "]" }] } },
	"plain string with , and ]",
	42,
	-1.5e3,
	true,
	false,
	null,
	[],
	{},
	{ uni: "Björk 夜曲 🎵  nbsp" },
];

describe("JsonArrayStream", () => {
	it("splits the Takeout fixture exactly like JSON.parse, at any chunking", () => {
		const text = JSON.stringify(fixtureJson, null, 2);
		const expected = JSON.parse(text) as unknown[];
		for (let round = 0; round < 20; round++) {
			const batches = collect(chunked(text, 1 + round * 7));
			expect(batches.flat()).toEqual(expected);
			expect(batches.slice(0, -1).every((b) => b.length === 3)).toBe(true);
		}
	});

	it("handles strings, escapes and scalars across chunk boundaries", () => {
		for (const spacing of [0, 2]) {
			const text = JSON.stringify(TRICKY, null, spacing);
			for (let size = 1; size <= 9; size++) {
				expect(collect(chunked(text, size)).flat()).toEqual(TRICKY);
			}
		}
	});

	it("decodes UTF-8 bytes split inside multi-byte characters", () => {
		const text = `﻿${JSON.stringify(TRICKY)}`;
		const bytes = encodeUtf8(text);
		for (let size = 1; size <= 5; size++) {
			const items: unknown[] = [];
			const s = new JsonArrayStream({ onBatch: (b) => items.push(...b) });
			for (let at = 0; at < bytes.length; at += size) {
				s.feedBytes(bytes.subarray(at, at + size));
			}
			s.end();
			expect(items).toEqual(TRICKY);
		}
	});

	it("accepts empty arrays and surrounding whitespace", () => {
		expect(splitJsonArray("  [ ]\n")).toEqual([]);
		expect(splitJsonArray("﻿[1, 2]")).toEqual([1, 2]);
	});

	it("rejects what is not one complete JSON array", () => {
		const bad = [
			"",
			'{"a": 1}',
			"[1, 2",
			'[{"a": 1}',
			"[1,]",
			"[,1]",
			"[1 2]",
			"[1] x",
			'[{"a": }]',
		];
		for (const text of bad) {
			expect(() => splitJsonArray(text), text).toThrow(ArrayStreamError);
		}
	});

	it("counts elements as it goes", () => {
		const s = new JsonArrayStream({ batchSize: 100, onBatch: () => {} });
		s.feed("[1,2,");
		expect(s.count).toBe(2);
		s.feed("3]");
		s.end();
		expect(s.count).toBe(3);
	});
});
