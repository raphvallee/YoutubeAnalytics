/**
 * The mobile engine: everything that runs on the worker runtime
 * (docs/MOBILE.md §2.3).
 *
 * This module owns the dataset in memory, exactly like the web analytics
 * worker does, and is the only place on the phone that ever holds
 * `StreamRecord[]`. The RN runtime moves bytes (pack files, file chunks) in and
 * gets small aggregates or encoded packs back.
 *
 * It is plain TypeScript over `@musalytics/core`: no React Native import may
 * appear here, because the worker runtime has no React Native. Jest runs it
 * directly (the golden test), and the runtime host calls `engineCall` through
 * `runOnRuntimeAsync`. Every call and answer must be a worklets serializable
 * (plain objects, arrays, Map, Set, ArrayBuffer).
 */

import { bucketKey } from "@musalytics/core/analytics/buckets";
import { answerAnalytics } from "@musalytics/core/analytics/dispatch";
import type { AnalyticsRequest } from "@musalytics/core/analytics/protocol";
import {
	artistPlayTotals,
	availableYears,
	macroSeries,
	musicSummary,
	topArtists,
	topTracks,
	trackErasSeries,
} from "@musalytics/core/analytics/queries";
import { buildWidgetPayloads } from "@musalytics/core/analytics/widgets";
import { decodePack, encodePack } from "@musalytics/core/codec/datasetPack";
import {
	encodeLibraryFile,
	type LibraryPlatform,
} from "@musalytics/core/codec/libraryFile";
import {
	syntheticStreams,
	syntheticTakeoutEntries,
} from "@musalytics/core/fixtures/synthetic";
import { sha1HexSync } from "@musalytics/core/hash/sha1";
import { JsonArrayStream } from "@musalytics/core/ingestion/arrayStream";
import type { FileVerdict } from "@musalytics/core/ingestion/detect";
import {
	normalizeEntry,
	type RawTakeoutEntry,
} from "@musalytics/core/ingestion/normalize";
import { resetTrackKeyMemo } from "@musalytics/core/ingestion/titleParse";
import type { ZipEntry } from "@musalytics/core/ingestion/zip";
import type {
	ArtistOrigin,
	DatasetMeta,
	LikedTrack,
	StreamRecord,
} from "@musalytics/core/model/types";
import {
	type OriginTarget,
	rankOriginTargets,
} from "@musalytics/core/origins/origins";
import { encodeUtf8 } from "@musalytics/core/text/utf8";
import { sha1 } from "@noble/hashes/legacy.js";
import { bytesToHex } from "@noble/hashes/utils.js";

import { mergeRecords } from "../merge";
import {
	type ClassifyInput,
	classifyBytes,
	type FinishAnswer,
	type ImportMode,
	ImportRun,
	ZipProbe,
} from "./importRun";

/** A pack produced by the engine, ready for the commit protocol. */
export interface EncodedPack {
	bytes: ArrayBuffer;
	/** Lowercase hex SHA-1 of `bytes`, stored in `pack_manifest`. */
	sha1: string;
	rowCount: number;
	musicCount: number;
	youtubeCount: number;
	minTs: number | null;
	maxTs: number | null;
	ms: number;
}

export type EngineCall =
	| { op: "loadPack"; bytes: ArrayBuffer | null; generation: number }
	| { op: "loadRows"; rows: StreamRecord[]; generation: number }
	| { op: "setLikes"; likes: LikedTrack[]; generation: number }
	| { op: "query"; generation: number; request: AnalyticsRequest }
	| { op: "loadSnapshot"; id: string; bytes: ArrayBuffer | null }
	/**
	 * Merge `incoming` into the dataset and encode the result. The merged rows
	 * wait as "pending" until the RN runtime has committed the pack
	 * (`adoptPending`) or given up (`dropPending`): the commit protocol, not
	 * the engine, decides when the dataset changes.
	 */
	| { op: "merge"; mode: "add" | "replace"; incoming: ArrayBuffer }
	| { op: "adoptPending"; generation: number }
	| { op: "dropPending" }
	/** Dev: a synthetic dataset, encoded and left pending like a merge. */
	| { op: "synth"; rows: number; seed: number }
	| { op: "synthExport"; start: number; count: number; seed: number }
	| { op: "ingestBegin" }
	| { op: "ingestChunk"; bytes: ArrayBuffer }
	| { op: "ingestEnd" }
	| { op: "stats" }
	/** Import preflight: a plain file's head and tail (§2.5 step 2). */
	| { op: "classify"; input: ClassifyInput }
	/** Import preflight of a zip entry: inflate its head, then classify. */
	| { op: "probeBegin"; entry: ZipEntry }
	| { op: "probeChunk"; bytes: ArrayBuffer; final: boolean }
	| { op: "probeEnd"; name: string }
	/** Import run (§2.5 step 3); `finish` leaves the merged rows pending. */
	| { op: "importBegin" }
	| { op: "importFile"; verdict: FileVerdict; entry: ZipEntry | null }
	| { op: "importChunk"; bytes: ArrayBuffer }
	| { op: "importFileEnd" }
	| {
			op: "importFinish";
			mode: ImportMode;
			before: DatasetMeta | null;
			now: number;
	  }
	| { op: "importAbort" }
	/**
	 * Artists the origin lookup still has to query, ranked by lifetime plays
	 * (§2.6): the RN runtime never holds rows, so the ranking happens here.
	 * `fresh` = artistKeys whose cached origin is still inside the TTL.
	 */
	| { op: "originTargets"; fresh: string[] }
	/**
	 * Library export file (§6.9): the committed pack bytes (read by the RN
	 * runtime from disk), likes, origins and meta, zipped with checksums here
	 * so the JS thread never compresses or hashes megabytes.
	 */
	| {
			op: "libraryEncode";
			pack: ArrayBuffer | null;
			meta: DatasetMeta | null;
			likes: LikedTrack[];
			origins: ArtistOrigin[];
			createdAt: number;
			app: { platform: LibraryPlatform; version: string };
	  }
	/**
	 * Home-screen widget props (§6.8): a 14-day "on this day" timeline, the
	 * top artists of `year` (null = all time) and the calendar grid.
	 */
	| { op: "widgetPayloads"; now: number; year: number | null }
	/** Dev: timing splits of the music dashboard's parts on this runtime. */
	| { op: "profile"; range: { from: number; to: number } };

export interface OriginTargetsAnswer {
	/** Dataset generation the ranking ran against. */
	generation: number;
	targets: OriginTarget[];
}

export interface QueryAnswer {
	/** Generation the answer was computed against, echoed to the client. */
	generation: number;
	value: unknown;
	ms: number;
}

interface EngineState {
	records: StreamRecord[];
	likes: LikedTrack[];
	generation: number;
	snapshot: { id: string; records: StreamRecord[] } | null;
	pending: StreamRecord[] | null;
	ingest: {
		stream: JsonArrayStream;
		ids: Set<string>;
		rows: StreamRecord[];
		bytes: number;
	} | null;
	probe: ZipProbe | null;
	run: ImportRun | null;
}

export type ImportFinish = FinishAnswer<EncodedPack>;

const state: EngineState = {
	records: [],
	likes: [],
	generation: 0,
	snapshot: null,
	pending: null,
	ingest: null,
	probe: null,
	run: null,
};

function currentRun(): ImportRun {
	if (state.run === null) throw new Error("importBegin first");
	return state.run;
}

const now = (): number =>
	typeof performance !== "undefined" ? performance.now() : Date.now();

/** Copy the viewed bytes into a standalone ArrayBuffer (what crosses runtimes). */
function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
	if (
		bytes.byteOffset === 0 &&
		bytes.byteLength === bytes.buffer.byteLength &&
		bytes.buffer instanceof ArrayBuffer
	) {
		return bytes.buffer;
	}
	return bytes.slice().buffer as ArrayBuffer;
}

export function encodeDataset(records: readonly StreamRecord[]): EncodedPack {
	const t0 = now();
	const bytes = encodePack(records);
	let music = 0;
	let minTs: number | null = null;
	let maxTs: number | null = null;
	for (const r of records) {
		if (r.kind === "music") music += 1;
		if (minTs === null || r.ts < minTs) minTs = r.ts;
		if (maxTs === null || r.ts > maxTs) maxTs = r.ts;
	}
	return {
		bytes: toArrayBuffer(bytes),
		sha1: bytesToHex(sha1(bytes)),
		rowCount: records.length,
		musicCount: music,
		youtubeCount: records.length - music,
		minTs,
		maxTs,
		ms: now() - t0,
	};
}

/** Replace the in-memory dataset. Drops the per-title memo with it. */
function adopt(records: StreamRecord[], generation: number): void {
	resetTrackKeyMemo();
	state.records = records;
	state.snapshot = null;
	state.generation = generation;
}

function query(request: AnalyticsRequest, generation: number): QueryAnswer {
	const t0 = now();
	const snap =
		request.name === "compare" &&
		request.snapshotId !== null &&
		state.snapshot?.id === request.snapshotId
			? state.snapshot.records
			: null;
	const value = answerAnalytics(
		{ records: state.records, likes: state.likes },
		request,
		snap,
	);
	return { generation, value, ms: now() - t0 };
}

function ingestBegin(): void {
	const ids = new Set<string>();
	const rows: StreamRecord[] = [];
	const stream = new JsonArrayStream({
		batchSize: 2000,
		onBatch: (items) => {
			for (const item of items) {
				const entry = item as RawTakeoutEntry;
				const result = normalizeEntry(entry);
				if ("drop" in result) continue;
				const base = result.record;
				const id = sha1HexSync(
					`${entry.time}::${base.videoId ?? base.rawTitle}`,
				);
				if (ids.has(id)) continue;
				ids.add(id);
				rows.push({ ...base, id });
			}
		},
	});
	state.ingest = { stream, ids, rows, bytes: 0 };
}

/** Dev-only timing splits (see `profile`). */
export function profileMusic(
	records: StreamRecord[],
	range: { from: number; to: number },
): Record<string, number> {
	const out: Record<string, number> = {};
	const time = (name: string, f: () => unknown) => {
		const t0 = now();
		f();
		out[name] = Math.round(now() - t0);
	};
	const tracks = topTracks(records, range, {}, { limit: 25 });
	time("topTracks", () => topTracks(records, range, {}, { limit: 25 }));
	time("availableYears", () => availableYears(records));
	time("musicSummary", () => musicSummary(records, range));
	time("topArtists", () => topArtists(records, range, {}, 25));
	time("macroSeries", () =>
		macroSeries(records, range, { bucket: "month", topN: 8 }),
	);
	time("trackErasSeries", () =>
		trackErasSeries(records, range, {
			bucket: "month",
			topN: 8,
			tracks: tracks.slice(0, 8),
		}),
	);
	const titles = records.slice(0, 20000).map((r) => r.title);
	let n = 0;
	time("localeCompare x20k", () => {
		for (let i = 1; i < titles.length; i++)
			n += (titles[i] as string).localeCompare(titles[i - 1] as string);
	});
	time("compare< x20k", () => {
		for (let i = 1; i < titles.length; i++)
			n += (titles[i] as string) < (titles[i - 1] as string) ? 1 : 0;
	});
	time("getFullYear x120k", () => {
		for (const r of records) n += new Date(r.ts).getFullYear();
	});
	time("bucketKey month x120k", () => {
		for (const r of records) n += bucketKey(r.ts, "month").length;
	});
	time("template key x120k", () => {
		for (const r of records) n += `${r.artistKey}|${r.title}`.length;
	});
	time("normalize NFKD x2k", () => {
		for (let i = 0; i < 2000; i++)
			n += (titles[i] as string).normalize("NFKD").length;
	});
	out.sink = n % 2;
	return out;
}

/**
 * The single entry point the runtime host calls. Synchronous on purpose: one
 * call is one uninterrupted pass on the worker thread, so calls never
 * interleave and the generation a query echoes is the one it ran against.
 */
export function engineCall(call: EngineCall): unknown {
	switch (call.op) {
		case "loadPack": {
			const t0 = now();
			const records =
				call.bytes === null ? [] : decodePack(new Uint8Array(call.bytes));
			adopt(records, call.generation);
			return { rowCount: records.length, ms: now() - t0 };
		}
		case "loadRows": {
			adopt(call.rows, call.generation);
			return { rowCount: call.rows.length };
		}
		case "setLikes": {
			state.likes = call.likes;
			state.generation = call.generation;
			return null;
		}
		case "query":
			return query(call.request, call.generation);
		case "originTargets":
			return {
				generation: state.generation,
				targets: rankOriginTargets(
					artistPlayTotals(state.records),
					new Set(call.fresh),
				),
			} satisfies OriginTargetsAnswer;
		case "loadSnapshot": {
			state.snapshot = {
				id: call.id,
				records:
					call.bytes === null ? [] : decodePack(new Uint8Array(call.bytes)),
			};
			return { rowCount: state.snapshot.records.length };
		}
		case "merge": {
			const incoming = decodePack(new Uint8Array(call.incoming));
			const merged = mergeRecords(state.records, incoming, call.mode);
			state.pending = merged.records;
			return { ...encodeDataset(merged.records), added: merged.added };
		}
		case "adoptPending": {
			if (state.pending === null) throw new Error("Nothing pending");
			adopt(state.pending, call.generation);
			state.pending = null;
			return { rowCount: state.records.length };
		}
		case "dropPending":
			state.pending = null;
			return null;
		case "synth": {
			const t0 = now();
			const records = syntheticStreams(call.rows, call.seed);
			const genMs = now() - t0;
			state.pending = records;
			return { ...encodeDataset(records), genMs };
		}
		case "synthExport": {
			const entries = syntheticTakeoutEntries(
				call.start,
				call.count,
				call.seed,
			);
			let text = entries.map((e) => JSON.stringify(e)).join(",\n");
			if (call.start === 0) text = `[\n${text}`;
			return toArrayBuffer(encodeUtf8(text));
		}
		case "ingestBegin":
			ingestBegin();
			return null;
		case "ingestChunk": {
			const ingest = state.ingest;
			if (ingest === null) throw new Error("ingestBegin first");
			ingest.bytes += call.bytes.byteLength;
			ingest.stream.feedBytes(new Uint8Array(call.bytes));
			return { rows: ingest.rows.length };
		}
		case "ingestEnd": {
			const ingest = state.ingest;
			if (ingest === null) throw new Error("ingestBegin first");
			ingest.stream.end();
			const result = {
				rows: ingest.rows.length,
				elements: ingest.stream.count,
				bytes: ingest.bytes,
			};
			state.ingest = null;
			return result;
		}
		case "profile":
			return profileMusic(state.records, call.range);
		case "widgetPayloads": {
			const t0 = now();
			const payloads = buildWidgetPayloads(state.records, {
				now: call.now,
				year: call.year,
			});
			return { payloads, ms: now() - t0 };
		}
		case "libraryEncode": {
			const t0 = now();
			const bytes = encodeLibraryFile({
				pack: call.pack === null ? encodePack([]) : new Uint8Array(call.pack),
				meta: call.meta,
				likes: call.likes,
				origins: call.origins,
				createdAt: call.createdAt,
				app: call.app,
			});
			return { bytes: toArrayBuffer(bytes), ms: now() - t0 };
		}
		case "classify":
			return classifyBytes(call.input);
		case "probeBegin":
			state.probe = new ZipProbe(call.entry);
			return null;
		case "probeChunk": {
			if (state.probe === null) throw new Error("probeBegin first");
			return state.probe.push(new Uint8Array(call.bytes), call.final);
		}
		case "probeEnd": {
			if (state.probe === null) throw new Error("probeBegin first");
			const verdict = state.probe.verdict(call.name);
			state.probe = null;
			return verdict;
		}
		case "importBegin":
			state.run = new ImportRun();
			state.pending = null;
			return null;
		case "importFile":
			currentRun().beginFile(call.verdict, call.entry);
			return null;
		case "importChunk":
			return currentRun().chunk(new Uint8Array(call.bytes));
		case "importFileEnd": {
			const run = currentRun();
			const verdict = run.endFile();
			return { verdict, rows: run.rowCount };
		}
		case "importFinish": {
			const { records, ...answer } = currentRun().finish({
				mode: call.mode,
				existing: state.records,
				existingLikes: state.likes,
				before: call.before,
				now: call.now,
				encode: encodeDataset,
			});
			state.run = null;
			if (answer.ok && records) state.pending = records;
			return answer satisfies ImportFinish;
		}
		case "importAbort":
			state.run = null;
			state.probe = null;
			return null;
		case "stats":
			return {
				rowCount: state.records.length,
				likes: state.likes.length,
				generation: state.generation,
			};
	}
}
