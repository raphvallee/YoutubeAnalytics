/**
 * Real-data check for the streaming splitter and the dataset pack codec.
 * Run: bun scripts/verify-pack.ts [path/to/watch-history.json]
 * (defaults to watch-history.json at the repository root)
 *
 * 1. Splits the file with JsonArrayStream fed in 4MB byte chunks and asserts
 *    the elements equal one big JSON.parse.
 * 2. Normalizes, encodes a pack, decodes it and asserts the rows are equal.
 * Prints sizes and timings. Nothing is written to disk.
 */
import { decodePack, encodePack } from "../src/codec/datasetPack";
import { sha1HexNoble } from "../src/hash/sha1";
import { JsonArrayStream } from "../src/ingestion/arrayStream";
import {
	normalizeBatch,
	type RawTakeoutEntry,
} from "../src/ingestion/normalize";

const path =
	process.argv[2] ?? `${import.meta.dir}/../../../watch-history.json`;
const bytes = new Uint8Array(await Bun.file(path).arrayBuffer());
const CHUNK = 4 * 1024 * 1024;

let t0 = performance.now();
const streamed: unknown[] = [];
const splitter = new JsonArrayStream({
	batchSize: 2000,
	onBatch: (items) => {
		for (const item of items) streamed.push(item);
	},
});
for (let at = 0; at < bytes.length; at += CHUNK) {
	splitter.feedBytes(bytes.subarray(at, at + CHUNK));
}
splitter.end();
const splitMs = performance.now() - t0;
const parsed = JSON.parse(new TextDecoder().decode(bytes)) as unknown[];
if (Bun.deepEquals(streamed, parsed, true) !== true) {
	throw new Error("streamed elements differ from JSON.parse");
}
console.log(
	`split:  ${streamed.length} elements from ${(bytes.length / 1e6).toFixed(1)} MB in ${splitMs.toFixed(0)} ms (equal to JSON.parse)`,
);

const stats = {
	prefixesSeen: [],
	droppedCount: 0,
	droppedSearch: 0,
	droppedBadTime: 0,
};
const records = await normalizeBatch(
	parsed as RawTakeoutEntry[],
	new Set(),
	stats,
	sha1HexNoble,
);
t0 = performance.now();
const pack = encodePack(records);
const encodeMs = performance.now() - t0;
t0 = performance.now();
const decoded = decodePack(pack);
const decodeMs = performance.now() - t0;
if (Bun.deepEquals(decoded, records, true) !== true) {
	throw new Error("decoded pack differs from the records");
}
console.log(
	`pack:   ${records.length} rows -> ${(pack.length / 1e6).toFixed(2)} MB, encode ${encodeMs.toFixed(0)} ms, decode ${decodeMs.toFixed(0)} ms (round-trip equal)`,
);
console.log("OK");
