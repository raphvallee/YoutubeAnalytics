/**
 * What an import reads from, and how its bytes reach the worker
 * (docs/MOBILE.md §2.5).
 *
 * A source is a picked file (a `content://` or `file://` URI read through a
 * `FileHandle`), one entry of a Takeout `.zip`, or bytes in memory (the
 * bundled example). The RN runtime only reads: the zip central directory
 * (small, at the end of the archive), file heads and tails for the preflight,
 * and 4MB chunks for the import. Classification, inflating and parsing run on
 * the worker.
 *
 * Every platform call goes through `ImportDeps`, so Jest drives the same code
 * with in-memory files and the engine called directly.
 */

import {
	describeLibrary,
	isLibraryArchive,
	LIBRARY_MANIFEST,
	LibraryFileError,
	librarySignature,
	parseLibraryManifest,
} from "@musalytics/core/codec/libraryFile";
import type { FileVerdict } from "@musalytics/core/ingestion/detect";
import {
	CLASSIFY_HEAD_BYTES,
	SIGNATURE_EDGE_BYTES,
} from "@musalytics/core/ingestion/detect";
import {
	listZipEntries,
	readZipEntryBytes,
	takeoutEntries,
	type ZipEntry,
	zipEntryDataRange,
} from "@musalytics/core/ingestion/zip";
import type { ByteSource } from "@musalytics/core/ports";

import type { EngineCall } from "@/engine/worker/engineCore";

import { memoryByteSource, pumpRange, toTransferable } from "./pump";

export type ImportSource =
	| { kind: "file"; uri: string; name: string; size: number }
	| { kind: "memory"; name: string; bytes: Uint8Array }
	| {
			kind: "zipEntry";
			uri: string;
			archiveName: string;
			entry: ZipEntry;
			/** The entry's file name (its last path segment). */
			name: string;
	  };

export interface ClosableByteSource extends ByteSource {
	close(): void;
}

export interface ImportDeps {
	call<T>(call: EngineCall): Promise<T>;
	/** Open a picked file for random-access reads. */
	open(uri: string): ClosableByteSource;
}

/** A file handed to the app: by the picker, "Open with" or a share. */
export interface PickedFile {
	uri: string;
	name: string;
	size: number | null;
	lastModified?: number | null;
}

export function sourceSize(source: ImportSource): number {
	switch (source.kind) {
		case "file":
			return source.size;
		case "memory":
			return source.bytes.length;
		case "zipEntry":
			return source.entry.uncompressedSize;
	}
}

async function withSource<T>(
	deps: ImportDeps,
	source: ImportSource,
	task: (bytes: ByteSource) => Promise<T>,
): Promise<T> {
	if (source.kind === "memory") return task(memoryByteSource(source.bytes));
	const opened = deps.open(source.uri);
	try {
		return await task(opened);
	} finally {
		opened.close();
	}
}

/** Zip local-header or empty-archive magic, checked on content, not name. */
async function isZip(bytes: ByteSource): Promise<boolean> {
	if (bytes.size < 4) return false;
	const head = await bytes.read(0, 4);
	return (
		head[0] === 0x50 &&
		head[1] === 0x4b &&
		((head[2] === 0x03 && head[3] === 0x04) ||
			(head[2] === 0x05 && head[3] === 0x06))
	);
}

export type Expanded =
	| { kind: "file"; source: ImportSource }
	/**
	 * A Musalytics library file (§6.9): imported whole, its verdict comes
	 * from the manifest (no worker classification).
	 */
	| { kind: "library"; source: ImportSource; verdict: FileVerdict }
	/** A zip: its Takeout entries, possibly none. */
	| { kind: "zip"; entries: ImportSource[] };

/** Decide whether a picked file is a zip and, if so, list what to import. */
export async function expandPicked(
	deps: ImportDeps,
	picked: PickedFile,
): Promise<Expanded> {
	const opened = deps.open(picked.uri);
	try {
		const size = opened.size;
		if (!(await isZip(opened))) {
			return {
				kind: "file",
				source: { kind: "file", uri: picked.uri, name: picked.name, size },
			};
		}
		const all = await listZipEntries(opened);
		if (isLibraryArchive(all)) {
			const source: ImportSource = {
				kind: "file",
				uri: picked.uri,
				name: picked.name,
				size,
			};
			return {
				kind: "library",
				source,
				verdict: await libraryVerdict(opened, all, picked.name),
			};
		}
		const entries = takeoutEntries(all);
		return {
			kind: "zip",
			entries: entries.map(({ entry }) => ({
				kind: "zipEntry",
				uri: picked.uri,
				archiveName: picked.name,
				entry,
				name: entry.name.split("/").pop() ?? entry.name,
			})),
		};
	} finally {
		opened.close();
	}
}

/** A library file's verdict from its manifest; unreadable ones are skipped. */
async function libraryVerdict(
	bytes: ByteSource,
	entries: readonly ZipEntry[],
	name: string,
): Promise<FileVerdict> {
	const entry = entries.find((e) => e.name === LIBRARY_MANIFEST) as ZipEntry;
	try {
		const manifest = parseLibraryManifest(
			await readZipEntryBytes(bytes, entry),
		);
		return {
			name,
			size: bytes.size,
			role: "library",
			reason: describeLibrary(manifest),
			signature: librarySignature(manifest),
		};
	} catch (err) {
		if (!(err instanceof LibraryFileError)) throw err;
		return {
			name,
			size: bytes.size,
			role: "unknown",
			reason: `${err.message} - skipped.`,
			signature: null,
		};
	}
}

/** Compressed bytes read per probe step of a zip entry. */
const PROBE_CHUNK = 256 * 1024;

/** The preflight verdict of one source (worker-side classification). */
export function classifySource(
	deps: ImportDeps,
	source: ImportSource,
): Promise<FileVerdict> {
	return withSource(deps, source, async (bytes) => {
		if (source.kind === "zipEntry") {
			const { start, end } = await zipEntryDataRange(bytes, source.entry);
			await deps.call({ op: "probeBegin", entry: source.entry });
			let enough = false;
			for (let at = start; at < end && !enough; at += PROBE_CHUNK) {
				const length = Math.min(PROBE_CHUNK, end - at);
				const piece = await bytes.read(at, length);
				enough = await deps.call<boolean>({
					op: "probeChunk",
					bytes: toTransferable(piece),
					final: at + length >= end,
				});
			}
			return deps.call<FileVerdict>({ op: "probeEnd", name: source.name });
		}
		const size = bytes.size;
		const edges = size > SIGNATURE_EDGE_BYTES * 2;
		const [head, tail] = await Promise.all([
			bytes.read(0, Math.min(size, CLASSIFY_HEAD_BYTES)),
			edges
				? bytes.read(size - SIGNATURE_EDGE_BYTES, SIGNATURE_EDGE_BYTES)
				: Promise.resolve(null),
		]);
		return deps.call<FileVerdict>({
			op: "classify",
			input: {
				name: source.name,
				size,
				head: toTransferable(head),
				tail: tail === null ? null : toTransferable(tail),
			},
		});
	});
}

/**
 * Stream a source's bytes to `onChunk` in 4MB chunks: the whole file, or the
 * still-compressed data of a zip entry (the worker inflates it).
 */
export function streamSource(
	deps: ImportDeps,
	source: ImportSource,
	onChunk: (bytes: Uint8Array) => Promise<boolean>,
	chunkBytes?: number,
): Promise<void> {
	return withSource(deps, source, async (bytes) => {
		const range =
			source.kind === "zipEntry"
				? await zipEntryDataRange(bytes, source.entry)
				: { start: 0, end: bytes.size };
		await pumpRange(bytes, range.start, range.end, onChunk, chunkBytes);
	});
}
