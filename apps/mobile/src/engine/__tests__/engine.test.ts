import { decodePack } from "@musalytics/core/codec/datasetPack";
import { syntheticStreams } from "@musalytics/core/fixtures/synthetic";
import type { StreamRecord } from "@musalytics/core/model/types";
import { sha1 } from "@noble/hashes/legacy.js";
import { bytesToHex } from "@noble/hashes/utils.js";

import { mergeRecords } from "../merge";
import {
	type EncodedPack,
	encodeDataset,
	engineCall,
} from "../worker/engineCore";

describe("mergeRecords", () => {
	const a = syntheticStreams(50, 1);
	const b = syntheticStreams(30, 2);

	it("add upserts by id, last writer wins, sorted by time", () => {
		const changed = { ...(a[0] as StreamRecord), title: "renamed" };
		const { records, added } = mergeRecords(a, [...b, changed], "add");
		expect(added).toBe(30);
		expect(records).toHaveLength(80);
		expect(records.find((r) => r.id === changed.id)?.title).toBe("renamed");
		expect(
			records.every(
				(r, i) => i === 0 || (records[i - 1] as StreamRecord).ts <= r.ts,
			),
		).toBe(true);
	});

	it("re-adding the same rows changes nothing", () => {
		const { records, added } = mergeRecords(a, a, "add");
		expect(added).toBe(0);
		expect(records).toEqual([...a].sort((x, y) => x.ts - y.ts));
	});

	it("replace keeps only the incoming rows", () => {
		const { records, added } = mergeRecords(a, b, "replace");
		expect(records).toHaveLength(30);
		expect(added).toBe(30);
	});
});

describe("engine merge and pending adoption", () => {
	it("encodes the merged pack with its SHA-1 and adopts it only on request", () => {
		const base = encodeDataset(syntheticStreams(100, 3));
		engineCall({ op: "loadPack", bytes: base.bytes, generation: 1 });
		const incoming = encodeDataset(syntheticStreams(40, 4));
		const merged = engineCall({
			op: "merge",
			mode: "add",
			incoming: incoming.bytes,
		}) as EncodedPack & { added: number };
		expect(merged.added).toBe(40);
		expect(merged.rowCount).toBe(140);
		expect(merged.sha1).toBe(bytesToHex(sha1(new Uint8Array(merged.bytes))));
		expect(decodePack(new Uint8Array(merged.bytes))).toHaveLength(140);
		// Not adopted until the commit protocol says so.
		expect(engineCall({ op: "stats" })).toMatchObject({ rowCount: 100 });
		engineCall({ op: "adoptPending", generation: 2 });
		expect(engineCall({ op: "stats" })).toMatchObject({
			rowCount: 140,
			generation: 2,
		});
		expect(() => engineCall({ op: "adoptPending", generation: 3 })).toThrow();
	});

	it("streams a chunked export through the splitter", () => {
		const text = `[${JSON.stringify({
			header: "YouTube Music",
			title: "Vous avez regardé Song",
			titleUrl: "https://music.youtube.com/watch?v=abc",
			subtitles: [{ name: "Artist - Topic" }],
			time: "2024-01-01T00:00:00.000Z",
		})}]`;
		const bytes = new TextEncoder().encode(text);
		engineCall({ op: "ingestBegin" });
		for (let i = 0; i < bytes.length; i += 7) {
			engineCall({ op: "ingestChunk", bytes: bytes.slice(i, i + 7).buffer });
		}
		expect(engineCall({ op: "ingestEnd" })).toEqual({
			rows: 1,
			elements: 1,
			bytes: bytes.length,
		});
	});
});
