import { readFileSync } from "node:fs";
import { join } from "node:path";

import { decodePack } from "@musalytics/core/codec/datasetPack";
import { sha1HexSync } from "@musalytics/core/hash/sha1";

import type { engineCall } from "../worker/engineCore";
import { ENGINE_SOURCE } from "../worker/engineSource.generated";

/**
 * The worker runtime has no `URL` global. Before M11, core called
 * `new URL(titleUrl).searchParams`, which threw there, so every row imported
 * on a phone lost its video id and got a different row id than on the web.
 * Jest has `URL`, so this test hides it from the evaluated bundle and checks
 * that an import still keeps the web's video ids and row ids.
 */
it("imports with the web's row ids when the runtime has no URL global", () => {
	const scope: { __musalyticsEngine?: { engineCall: typeof engineCall } } = {};
	new Function("globalThis", "URL", "URLSearchParams", ENGINE_SOURCE)(
		scope,
		undefined,
		undefined,
	);
	const call = scope.__musalyticsEngine?.engineCall as (c: unknown) => unknown;
	const text = readFileSync(
		join(
			__dirname,
			"../../../../../packages/core/src/test/fixtures/takeout-fixture.json",
		),
		"utf8",
	);
	const bytes = new TextEncoder().encode(text);
	call({ op: "importBegin" });
	call({
		op: "importFile",
		verdict: {
			role: "watch-history",
			name: "watch-history.json",
			size: bytes.length,
			reason: "",
		},
		entry: null,
	});
	call({ op: "importChunk", bytes: bytes.slice().buffer });
	call({ op: "importFileEnd" });
	const answer = call({
		op: "importFinish",
		mode: "replace",
		before: null,
		now: 0,
	}) as { ok: boolean; pack: { bytes: ArrayBuffer } };
	expect(answer.ok).toBe(true);
	const rows = decodePack(new Uint8Array(answer.pack.bytes));
	const entries = JSON.parse(text) as { time: string; titleUrl?: string }[];
	const expected = new Map<string, string | null>();
	for (const e of entries) {
		const videoId = e.titleUrl
			? new URL(e.titleUrl).searchParams.get("v")
			: null;
		if (videoId) expected.set(sha1HexSync(`${e.time}::${videoId}`), videoId);
	}
	// Search rows are dropped, so not every entry is a row: compare the rows.
	const withVideo = rows.filter((r) => r.videoId !== null);
	const matched = rows.filter((r) => expected.has(r.id));
	expect(matched.length).toBeGreaterThan(0);
	expect(matched.length).toBe(withVideo.length);
	for (const r of matched) expect(r.videoId).toBe(expected.get(r.id));
});
