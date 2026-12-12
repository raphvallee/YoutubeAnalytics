/**
 * Import on the worker runtime (docs/MOBILE.md §2.5): classification,
 * zip-entry probes and the streaming import run.
 *
 * The RN runtime only moves bytes: file heads and tails for the preflight,
 * then 4MB chunks of each file (raw, or the still-compressed data of a zip
 * entry). Everything that looks at the content runs here, with the same core
 * code the web ingestion worker uses: `classifyTakeoutText`, the content
 * signature, `normalizeEntry`, the `time::videoId` row id and `parseLikesFile`.
 * The splitter (`JsonArrayStream`) replaces the web's whole-file
 * `JSON.parse`, so peak memory is one chunk plus one batch.
 *
 * Results match the web worker row for row: same verdict reasons, same dedupe
 * (first row with an id wins across the whole batch), same zero-row guard and
 * the same meta arithmetic as the web `commitDataset`.
 *
 * Pure TypeScript over `@musalytics/core`, so Jest runs it directly.
 */

import { decodePack } from "@musalytics/core/codec/datasetPack";
import {
	decodeLibraryFile,
	libraryProvenance,
} from "@musalytics/core/codec/libraryFile";
import { sha1HexSync } from "@musalytics/core/hash/sha1";
import { JsonArrayStream } from "@musalytics/core/ingestion/arrayStream";
import {
	CLASSIFY_HEAD_BYTES,
	classifyTakeoutText,
	type FileVerdict,
	SIGNATURE_EDGE_BYTES,
	signatureText,
} from "@musalytics/core/ingestion/detect";
import { parseLikesFile } from "@musalytics/core/ingestion/likesParse";
import {
	type NormalizeStats,
	normalizeEntry,
	type RawTakeoutEntry,
} from "@musalytics/core/ingestion/normalize";
import {
	createEntryDecoder,
	type EntryDecoder,
	type ZipEntry,
} from "@musalytics/core/ingestion/zip";
import {
	type ArtistOrigin,
	DATASET_SCHEMA_VERSION,
	type DatasetMeta,
	type LikedTrack,
	type StreamRecord,
} from "@musalytics/core/model/types";
import {
	createUtf8Decoder,
	decodeUtf8,
	type Utf8StreamDecoder,
} from "@musalytics/core/text/utf8";

import { type MergeMode, mergeRecords } from "../merge";

export type ImportMode = MergeMode;

/** What the preflight sends for a plain file. */
export interface ClassifyInput {
	name: string;
	size: number;
	/** The first `min(size, 512KB)` bytes. */
	head: ArrayBuffer;
	/**
	 * The last 64KB, or null when the file is at most 128KB (then `head` holds
	 * the whole file and the signature covers all of it, as on web).
	 */
	tail: ArrayBuffer | null;
}

/**
 * Verdict for a file from its head and tail, identical to the web worker's
 * `classify` (`classifyTakeoutText` over the first 512KB plus `signatureOf`).
 */
export function classifyBytes(input: ClassifyInput): FileVerdict {
	const head = new Uint8Array(input.head);
	const signature =
		input.size <= SIGNATURE_EDGE_BYTES * 2
			? sha1HexSync(signatureText(input.size, decodeUtf8(head), ""))
			: sha1HexSync(
					signatureText(
						input.size,
						decodeUtf8(head.subarray(0, SIGNATURE_EDGE_BYTES)),
						input.tail === null ? "" : decodeUtf8(new Uint8Array(input.tail)),
					),
				);
	return classifyTakeoutText(
		decodeUtf8(head.subarray(0, CLASSIFY_HEAD_BYTES)),
		input.name,
		input.size,
		signature,
	);
}

/**
 * A zip entry cannot be read from the end without inflating all of it, so
 * its preflight inflates only the head. Entries of at most 128KB get the
 * exact web signature (the whole content); larger ones hash their first 64KB
 * with an empty tail, which never equals a loose file's signature (those
 * always carry a 64KB tail), so the collapse stays sound.
 */
export class ZipProbe {
	private readonly decoder: EntryDecoder;
	private readonly parts: Uint8Array[] = [];
	private have = 0;

	constructor(private readonly entry: ZipEntry) {
		this.decoder = createEntryDecoder(entry);
	}

	/** Feed compressed bytes; true once enough is inflated to classify. */
	push(bytes: Uint8Array, final: boolean): boolean {
		for (const piece of this.decoder.push(bytes, final)) {
			if (this.have >= CLASSIFY_HEAD_BYTES) break;
			const take = piece.subarray(0, CLASSIFY_HEAD_BYTES - this.have);
			this.parts.push(take.slice());
			this.have += take.length;
		}
		return this.have >= CLASSIFY_HEAD_BYTES;
	}

	verdict(name: string): FileVerdict {
		const head = new Uint8Array(this.have);
		let at = 0;
		for (const p of this.parts) {
			head.set(p, at);
			at += p.length;
		}
		const size = this.entry.uncompressedSize;
		const signature =
			size <= SIGNATURE_EDGE_BYTES * 2
				? sha1HexSync(signatureText(size, decodeUtf8(head), ""))
				: sha1HexSync(
						signatureText(
							size,
							decodeUtf8(head.subarray(0, SIGNATURE_EDGE_BYTES)),
							"",
						),
					);
		return classifyTakeoutText(decodeUtf8(head), name, size, signature);
	}
}

interface FileState {
	verdict: FileVerdict;
	decoder: EntryDecoder | null;
	/** History files: rows of this file, merged into the run when it ends. */
	stream: JsonArrayStream | null;
	ids: Set<string>;
	rows: StreamRecord[];
	stats: NormalizeStats;
	/** Playlist files: the text, decoded as it streams. */
	text: string[];
	/** Library files: the raw bytes, decoded whole when the file ends. */
	bin: Uint8Array[] | null;
	utf8: Utf8StreamDecoder;
	error: string | null;
}

/** Answer to one chunk: rows kept so far from this file. */
export interface ChunkAnswer {
	rows: number;
	/** The file failed to parse: stop sending its chunks. */
	failed: boolean;
}

/** What an import did, for the post-import report (web `IngestSummary`). */
export interface ImportSummary extends DatasetMeta {
	overlapCount: number;
	insertedCount: number;
	replaced: boolean;
	likesWritten: number;
	likesTotal: number;
	/** Artist origins added or refreshed (filled in by the commit). */
	originsWritten: number;
}

export type FinishAnswer<P> =
	| {
			ok: true;
			pack: P;
			meta: DatasetMeta;
			summary: ImportSummary;
			/** Likes to commit (existing upserted with new ones), null if none. */
			likes: LikedTrack[] | null;
			/** Artist origins from library files, merged at commit; null if none. */
			origins: ArtistOrigin[] | null;
			verdicts: FileVerdict[];
	  }
	| { ok: false; message: string; verdicts: FileVerdict[] };

const emptyStats = (): NormalizeStats => ({
	prefixesSeen: [],
	droppedCount: 0,
	droppedSearch: 0,
	droppedBadTime: 0,
});

function unionPrefixes(
	a: readonly string[] | undefined,
	b: readonly string[],
): string[] {
	const out = [...(a ?? [])];
	for (const p of b) if (!out.includes(p)) out.push(p);
	return out;
}

/** The meta counters over a dataset, as the web `aggregate` computes them. */
export function aggregateMeta(records: readonly StreamRecord[]): DatasetMeta {
	let music = 0;
	let unattributed = 0;
	let minTs = Number.POSITIVE_INFINITY;
	let maxTs = Number.NEGATIVE_INFINITY;
	for (const r of records) {
		if (r.kind === "music") {
			music += 1;
			if (!r.artist) unattributed += 1;
		}
		if (r.ts < minTs) minTs = r.ts;
		if (r.ts > maxTs) maxTs = r.ts;
	}
	const n = records.length;
	return {
		key: "dataset",
		schemaVersion: DATASET_SCHEMA_VERSION,
		importedAt: 0,
		fileCount: 0,
		rowCount: n,
		musicCount: music,
		youtubeCount: n - music,
		unattributedMusic: unattributed,
		minTs: n ? minTs : 0,
		maxTs: n ? maxTs : 0,
		droppedCount: 0,
		duplicateCount: 0,
		prefixesSeen: [],
	};
}

/** Upsert `incoming` likes into `existing` by id (the web `bulkPut`). */
export function upsertLikes(
	existing: readonly LikedTrack[],
	incoming: readonly LikedTrack[],
): LikedTrack[] {
	const byId = new Map<string, LikedTrack>();
	for (const l of existing) byId.set(l.id, l);
	for (const l of incoming) byId.set(l.id, l);
	return [...byId.values()];
}

/**
 * One import run: files are fed one after another (`beginFile`, `chunk`*,
 * `endFile`), then `finish` merges with the current dataset.
 */
export class ImportRun {
	private readonly ids = new Set<string>();
	private readonly rows: StreamRecord[] = [];
	private readonly stats = emptyStats();
	private readonly likes: LikedTrack[] = [];
	private readonly origins: ArtistOrigin[] = [];
	private readonly verdicts: FileVerdict[] = [];
	private totalEntries = 0;
	/** Provenance library files bring on top of their rows. */
	private readonly library = { files: 0, dropped: 0, duplicates: 0 };
	private file: FileState | null = null;

	/** Start a file. `entry` is set when the bytes are a zip entry's data. */
	beginFile(verdict: FileVerdict, entry: ZipEntry | null): void {
		const file: FileState = {
			verdict,
			decoder: entry === null ? null : createEntryDecoder(entry),
			stream: null,
			ids: new Set(),
			rows: [],
			stats: emptyStats(),
			text: [],
			bin: verdict.role === "library" ? [] : null,
			utf8: createUtf8Decoder(),
			error: null,
		};
		if (verdict.role === "watch-history") {
			file.stream = new JsonArrayStream({
				batchSize: 2000,
				onBatch: (items) => this.normalize(file, items),
			});
		}
		this.file = file;
	}

	private normalize(file: FileState, items: unknown[]): void {
		for (const item of items) {
			const entry = item as RawTakeoutEntry;
			const result = normalizeEntry(entry);
			if ("drop" in result) {
				file.stats.droppedCount += 1;
				continue;
			}
			if (!file.stats.prefixesSeen.includes(result.prefixSeen)) {
				file.stats.prefixesSeen.push(result.prefixSeen);
			}
			const base = result.record;
			const id = sha1HexSync(`${entry.time}::${base.videoId ?? base.rawTitle}`);
			// First writer wins across the whole batch, as on web.
			if (this.ids.has(id) || file.ids.has(id)) continue;
			file.ids.add(id);
			file.rows.push({ ...base, id });
		}
	}

	private feed(file: FileState, piece: Uint8Array, final: boolean): void {
		if (file.bin) {
			if (piece.length > 0) file.bin.push(piece);
		} else if (file.stream) {
			file.stream.feedBytes(piece);
			if (final) file.stream.end();
		} else {
			file.text.push(file.utf8.decode(piece, final));
		}
	}

	/** Feed the next chunk of the current file. */
	chunk(bytes: Uint8Array): ChunkAnswer {
		const file = this.file;
		if (file === null) throw new Error("beginFile first");
		if (file.error === null && file.verdict.role !== "unknown") {
			try {
				const pieces = file.decoder ? file.decoder.push(bytes, false) : [bytes];
				for (const piece of pieces) this.feed(file, piece, false);
			} catch (err) {
				file.error = err instanceof Error ? err.message : String(err);
			}
		}
		return { rows: file.rows.length, failed: file.error !== null };
	}

	/** Finish the current file and return its final verdict. */
	endFile(): FileVerdict {
		const file = this.file;
		if (file === null) throw new Error("beginFile first");
		this.file = null;
		let verdict = file.verdict;
		if (verdict.role !== "unknown" && file.error === null) {
			try {
				const tail = file.decoder
					? file.decoder.push(new Uint8Array(0), true)
					: [];
				for (const piece of tail) this.feed(file, piece, false);
				this.feed(file, new Uint8Array(0), true);
			} catch (err) {
				file.error = err instanceof Error ? err.message : String(err);
			}
		}

		if (verdict.role === "watch-history") {
			if (file.error !== null) {
				verdict = {
					...verdict,
					role: "unknown",
					reason: `Could not be parsed (${file.error}) - skipped.`,
				};
			} else {
				const entries = file.stream?.count ?? 0;
				this.totalEntries += entries;
				for (const id of file.ids) this.ids.add(id);
				for (const r of file.rows) this.rows.push(r);
				this.stats.droppedCount += file.stats.droppedCount;
				for (const p of file.stats.prefixesSeen) {
					if (!this.stats.prefixesSeen.includes(p)) {
						this.stats.prefixesSeen.push(p);
					}
				}
				verdict = {
					...verdict,
					reason: `Watch history - ${file.rows.length.toLocaleString()} of ${entries.toLocaleString()} rows kept.`,
				};
			}
		} else if (verdict.role === "library") {
			const reason = file.error ?? this.addLibrary(file);
			if (reason !== null) {
				verdict = {
					...verdict,
					role: "unknown",
					reason: `${reason} - skipped.`,
				};
			}
		} else if (verdict.role === "playlist") {
			const parsed =
				file.error === null
					? parseLikesFile(file.text.join(""), verdict.name)
					: [];
			if (parsed.length === 0) {
				verdict = {
					...verdict,
					role: "unknown",
					reason: "No recognizable playlist rows - skipped.",
				};
			} else {
				for (const l of parsed) this.likes.push(l);
				verdict = {
					...verdict,
					reason: `Playlist - ${parsed.length.toLocaleString()} liked tracks found.`,
				};
			}
		}
		this.verdicts.push(verdict);
		return verdict;
	}

	/**
	 * Decode a whole library file into the run: rows (first row with an id
	 * wins, as for any file), likes, origins and its provenance. Returns the
	 * error message, or null when it was added.
	 */
	private addLibrary(file: FileState): string | null {
		const parts = file.bin ?? [];
		let size = 0;
		for (const p of parts) size += p.length;
		const bytes = new Uint8Array(size);
		let at = 0;
		for (const p of parts) {
			bytes.set(p, at);
			at += p.length;
		}
		file.bin = null;
		let rows: StreamRecord[];
		try {
			const contents = decodeLibraryFile(bytes);
			rows = decodePack(contents.pack);
			for (const l of contents.likes) this.likes.push(l);
			for (const o of contents.origins) this.origins.push(o);
			const provenance = libraryProvenance(contents.manifest);
			this.library.files += provenance.fileCount;
			this.library.dropped += provenance.droppedCount;
			this.library.duplicates += provenance.duplicateCount;
			this.stats.prefixesSeen = unionPrefixes(
				this.stats.prefixesSeen,
				provenance.prefixesSeen,
			);
		} catch (err) {
			return err instanceof Error ? err.message : String(err);
		}
		this.totalEntries += rows.length;
		for (const r of rows) {
			if (this.ids.has(r.id)) continue;
			this.ids.add(r.id);
			this.rows.push(r);
		}
		return null;
	}

	/** Rows kept so far across finished files. */
	get rowCount(): number {
		return this.rows.length;
	}

	/**
	 * Merge with the current dataset and build meta and the report. The
	 * zero-row guard refuses before anything is written, exactly like web.
	 */
	finish<P>(args: {
		mode: ImportMode;
		existing: readonly StreamRecord[];
		existingLikes: readonly LikedTrack[];
		/** The committed meta, read only in add mode. */
		before: DatasetMeta | null;
		now: number;
		encode: (records: StreamRecord[]) => P;
	}): FinishAnswer<P> & { records?: StreamRecord[] } {
		const { mode } = args;
		const verdicts = [...this.verdicts];
		if (
			this.rows.length === 0 &&
			(mode === "replace" || this.likes.length === 0)
		) {
			const skipped = verdicts
				.filter((v) => v.role === "unknown")
				.map((v) => `${v.name}: ${v.reason}`);
			return {
				ok: false,
				message:
					skipped.length > 0
						? `No watch-history rows found. Nothing was imported.\n${skipped.join("\n")}`
						: "No watch-history rows found. Nothing was imported.",
				verdicts,
			};
		}
		const before = mode === "add" ? args.before : null;
		const merged = mergeRecords(args.existing, this.rows, mode);
		const overlapCount = mode === "add" ? this.rows.length - merged.added : 0;
		// A library file counts the files its library was built from.
		const usedCount =
			verdicts.filter(
				(v) => v.role === "watch-history" || v.role === "playlist",
			).length + this.library.files;
		const meta = aggregateMeta(merged.records);
		meta.importedAt = args.now;
		meta.fileCount = before ? before.fileCount + usedCount : usedCount;
		meta.droppedCount =
			this.stats.droppedCount +
			this.library.dropped +
			(before?.droppedCount ?? 0);
		meta.duplicateCount =
			this.totalEntries -
			this.rows.length -
			this.stats.droppedCount +
			this.library.duplicates +
			(before?.duplicateCount ?? 0);
		meta.prefixesSeen = unionPrefixes(
			before?.prefixesSeen,
			this.stats.prefixesSeen,
		);
		const likes =
			this.likes.length > 0
				? upsertLikes(args.existingLikes, this.likes)
				: null;
		return {
			ok: true,
			pack: args.encode(merged.records),
			meta,
			summary: {
				...meta,
				overlapCount,
				insertedCount: this.rows.length - overlapCount,
				replaced: mode === "replace",
				likesWritten: this.likes.length,
				likesTotal: likes?.length ?? args.existingLikes.length,
				originsWritten: 0,
			},
			likes,
			origins: this.origins.length > 0 ? this.origins : null,
			verdicts,
			records: merged.records,
		};
	}
}
