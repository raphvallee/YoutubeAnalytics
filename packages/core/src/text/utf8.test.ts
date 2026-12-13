import { describe, expect, it } from "vitest";

import { createUtf8Decoder, encodeUtf8, PureUtf8Decoder } from "./utf8";

// Core compiles without the DOM lib; the test runner (Node) has both classes.
const { TextEncoder, TextDecoder } = globalThis as unknown as {
	TextEncoder: new () => { encode(s: string): Uint8Array };
	TextDecoder: new () => { decode(b: Uint8Array): string };
};

let seed = 12345;
function rnd(): number {
	seed = (seed * 1103515245 + 12345) & 0x7fffffff;
	return seed / 0x7fffffff;
}

const SAMPLES = [
	"",
	"plain ascii",
	"Vous avez regardé Björk - Jóga",
	"夜曲 신라면 🎵🎶",
	"lone high \ud800 and low \udc00",
	"﻿bom first",
];

describe("encodeUtf8", () => {
	it("matches TextEncoder, lone surrogates included", () => {
		const enc = new TextEncoder();
		for (const s of SAMPLES) expect(encodeUtf8(s)).toEqual(enc.encode(s));
		for (let i = 0; i < 200; i++) {
			const units = Array.from({ length: 20 }, () =>
				Math.floor(rnd() * 0x10000),
			);
			const s = String.fromCharCode(...units);
			expect(encodeUtf8(s)).toEqual(enc.encode(s));
		}
	});
});

describe("PureUtf8Decoder", () => {
	it("matches TextDecoder on valid and invalid bytes, whole and chunked", () => {
		for (let i = 0; i < 300; i++) {
			const bytes =
				i % 3 === 0
					? encodeUtf8(SAMPLES[i % SAMPLES.length] as string)
					: Uint8Array.from({ length: 40 }, () => Math.floor(rnd() * 256));
			const expected = new TextDecoder().decode(bytes);
			expect(new PureUtf8Decoder().decode(bytes)).toBe(expected);

			const pure = new PureUtf8Decoder();
			let out = "";
			let at = 0;
			while (at < bytes.length) {
				const n = 1 + Math.floor(rnd() * 5);
				out += pure.decode(bytes.subarray(at, at + n), true);
				at += n;
			}
			out += pure.decode(new Uint8Array(0), false);
			expect(out).toBe(expected);
		}
	});

	it("strips a leading BOM like TextDecoder", () => {
		const bytes = encodeUtf8("﻿hello");
		expect(new PureUtf8Decoder().decode(bytes)).toBe("hello");
		expect(createUtf8Decoder().decode(bytes, true)).toBe("hello");
	});
});
