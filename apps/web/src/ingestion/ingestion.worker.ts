/// <reference lib="webworker" />
/**
 * Ingestion worker - docs/BLUEPRINT.md §1.2.
 * parse → normalize → dedupe → persist. Never touches the UI thread.
 * Dexie runs here too: IndexedDB is available in dedicated workers.
 *
 * Files are routed by content (see `@musalytics/core/ingestion/detect`), never by filename: a
 * Takeout folder holds `watch-history.json`, `search-history.json`,
 * `subscriptions.json` and `playlists/liked-music.csv` side by side, and users
 * rename the history parts themselves. Each file gets a verdict and the run
 * continues past the ones we cannot use, instead of aborting the whole drop on
 * the first bad file.
 */

import { decodePack } from "@musalytics/core/codec/datasetPack";
import {
	decodeLibraryFile,
	describeLibrary,
	hasZipMagic,
	isLibraryArchive,
	LibraryFileError,
	libraryProvenance,
	librarySignature,
	probeLibraryFile,
} from "@musalytics/core/codec/libraryFile";
import {
	classifyTakeoutText,
	type FileVerdict,
	signatureOf,
} from "@musalytics/core/ingestion/detect";
import { parseLikesFile } from "@musalytics/core/ingestion/likesParse";
import {
	type NormalizeStats,
	normalizeBatch,
	type RawTakeoutEntry,
} from "@musalytics/core/ingestion/normalize";
import type { IngestPhase } from "@musalytics/core/ingestion/progressText";
import {
	listZipEntries,
	readZipEntryBytes,
	takeoutEntries,
} from "@musalytics/core/ingestion/zip";
import type {
	ArtistOrigin,
	LikedTrack,
	StreamRecord,
} from "@musalytics/core/model/types";

import {
	type CommitOptions,
	commitDataset,
	type IngestStats,
	type IngestSummary,
} from "@/db/db";
import { exportLibrary, type LibraryExport } from "@/db/library";
import { blobByteSource, sha1Hex } from "@/lib/ports";

export type { IngestPhase };

export type IngestRequest =
	| { type: "ingest"; files: File[]; options: CommitOptions }
	| { type: "classify"; files: File[] }
	| { type: "expand"; files: File[] }
	| { type: "exportLibrary"; createdAt: number };

export type IngestResponse =
	| {
			type: "progress";
			phase: IngestPhase;
			/** 0-based, or null when the phase is not about a single file. */
			fileIndex: number | null;
			fileCount: number;
			rows?: number;
	  }
	| { type: "verdicts"; verdicts: FileVerdict[] }
	| { type: "expanded"; groups: ExpandedFile[] }
	| { type: "done"; summary: IngestSummary; verdicts: FileVerdict[] }
	| { type: "exported"; file: LibraryExport }
	| { type: "error"; message: string };

/**
 * What one picked file stages as. A Takeout `.zip` becomes the history and
 * playlist files inside it (`zip` names the archive); anything else, a
 * Musalytics library file included, stages as itself.
 */
export interface ExpandedFile {
	source: string;
	zip: boolean;
	files: File[];
}

/**
 * Open a Takeout archive and pull out the entries worth importing
 * (`takeoutEntries`: watch-history JSON and playlist CSVs). Each entry is
 * inflated here, off the UI thread, into a plain `File`, so the rest of the
 * pipeline (classify, ingest) treats it exactly like a dropped file.
 */
async function expandFile(file: File): Promise<ExpandedFile> {
	const source = blobByteSource(file);
	const asIs: ExpandedFile = { source: file.name, zip: false, files: [file] };
	if (file.size < 22 || !hasZipMagic(await source.read(0, 4))) return asIs;
	const entries = await listZipEntries(source);
	if (isLibraryArchive(entries)) return asIs;
	const files: File[] = [];
	for (const { entry, role } of takeoutEntries(entries)) {
		// A fresh `new Uint8Array(size)`, so its buffer is a plain ArrayBuffer.
		const bytes = (await readZipEntryBytes(
			source,
			entry,
		)) as Uint8Array<ArrayBuffer>;
		files.push(
			new File([bytes], entry.name.split("/").pop() ?? entry.name, {
				type: role === "playlist" ? "text/csv" : "application/json",
				lastModified: file.lastModified,
			}),
		);
	}
	return { source: file.name, zip: true, files };
}

/** How many bytes of a file we read to decide what it is. */
const HEAD_BYTES = 512 * 1024;

function post(msg: IngestResponse) {
	self.postMessage(msg);
}

const headOf = (file: File): Promise<string> =>
	file.size <= HEAD_BYTES ? file.text() : file.slice(0, HEAD_BYTES).text();

/** Read the head of a file and classify it. */
async function classify(
	file: File,
	index: number,
	count: number,
): Promise<FileVerdict> {
	post({ type: "progress", phase: "read", fileIndex: index, fileCount: count });
	// A Musalytics library file is a zip with a manifest: recognized from its
	// central directory before any text sniffing.
	try {
		const manifest = await probeLibraryFile(blobByteSource(file));
		if (manifest) {
			return {
				name: file.name,
				size: file.size,
				role: "library",
				reason: describeLibrary(manifest),
				signature: librarySignature(manifest),
			};
		}
	} catch (err) {
		if (err instanceof LibraryFileError) {
			return {
				name: file.name,
				size: file.size,
				role: "unknown",
				reason: `${err.message} - skipped.`,
				signature: null,
			};
		}
		throw err;
	}
	const [head, signature] = await Promise.all([
		headOf(file),
		signatureOf(blobByteSource(file), sha1Hex),
	]);
	return classifyTakeoutText(head, file.name, file.size, signature);
}

/** Only read the whole file once we know it is one of ours. */
function readWhole(file: File): Promise<string> {
	return file.text();
}

self.onmessage = async (event: MessageEvent<IngestRequest>) => {
	const req = event.data;

	if (req.type === "exportLibrary") {
		try {
			const file = await exportLibrary(req.createdAt);
			self.postMessage({ type: "exported", file } satisfies IngestResponse, [
				file.bytes.buffer,
			]);
		} catch (err) {
			post({
				type: "error",
				message: err instanceof Error ? err.message : String(err),
			});
		}
		return;
	}

	if (req.type === "expand") {
		try {
			const groups: ExpandedFile[] = [];
			for (const file of req.files) groups.push(await expandFile(file));
			post({ type: "expanded", groups });
		} catch (err) {
			post({
				type: "error",
				message: err instanceof Error ? err.message : String(err),
			});
		}
		return;
	}

	if (req.type === "classify") {
		const files = req.files;
		try {
			const verdicts: FileVerdict[] = [];
			for (const [i, file] of files.entries()) {
				verdicts.push(await classify(file, i, files.length));
			}
			post({ type: "verdicts", verdicts });
		} catch (err) {
			post({
				type: "error",
				message: err instanceof Error ? err.message : String(err),
			});
		}
		return;
	}

	if (req.type !== "ingest") return;
	const { files, options } = req;
	if (files.length === 0) return;

	const existingIds = new Set<string>();
	const stats: NormalizeStats = {
		prefixesSeen: [],
		droppedCount: 0,
		droppedSearch: 0,
		droppedBadTime: 0,
	};
	const verdicts: FileVerdict[] = [];
	const likes: LikedTrack[] = [];
	const origins: ArtistOrigin[] = [];
	let allRecords: StreamRecord[] = [];
	let totalEntries = 0;
	// What library files bring on top of the rows: their own provenance.
	const library = { files: 0, dropped: 0, duplicates: 0 };

	try {
		for (const [fileIndex, file] of files.entries()) {
			const verdict = await classify(file, fileIndex, files.length);

			if (verdict.role === "unknown") {
				verdicts.push(verdict);
				continue;
			}

			if (verdict.role === "library") {
				post({
					type: "progress",
					phase: "normalize",
					fileIndex,
					fileCount: files.length,
				});
				let rows: StreamRecord[];
				try {
					const contents = decodeLibraryFile(
						new Uint8Array(await file.arrayBuffer()),
					);
					rows = decodePack(contents.pack);
					likes.push(...contents.likes);
					origins.push(...contents.origins);
					const provenance = libraryProvenance(contents.manifest);
					library.files += provenance.fileCount;
					library.dropped += provenance.droppedCount;
					library.duplicates += provenance.duplicateCount;
					for (const p of provenance.prefixesSeen) {
						if (!stats.prefixesSeen.includes(p)) stats.prefixesSeen.push(p);
					}
				} catch (err) {
					verdicts.push({
						...verdict,
						role: "unknown",
						reason: `${err instanceof Error ? err.message : String(err)} - skipped.`,
					});
					continue;
				}
				// Library rows are already normalized and carry their ids: dedupe
				// against the batch like any other file (first row wins).
				totalEntries += rows.length;
				const kept = rows.filter((r) => {
					if (existingIds.has(r.id)) return false;
					existingIds.add(r.id);
					return true;
				});
				allRecords = allRecords.concat(kept);
				verdicts.push(verdict);
				post({
					type: "progress",
					phase: "normalize",
					fileIndex,
					fileCount: files.length,
					rows: kept.length,
				});
				continue;
			}

			if (verdict.role === "playlist") {
				const parsed = parseLikesFile(await readWhole(file), file.name);
				if (parsed.length === 0) {
					verdicts.push({
						...verdict,
						role: "unknown",
						reason: "No recognizable playlist rows - skipped.",
					});
					continue;
				}
				likes.push(...parsed);
				verdicts.push({
					...verdict,
					reason: `Playlist - ${parsed.length.toLocaleString()} liked tracks found.`,
				});
				continue;
			}

			post({
				type: "progress",
				phase: "normalize",
				fileIndex,
				fileCount: files.length,
			});
			let entries: RawTakeoutEntry[];
			try {
				const parsed: unknown = JSON.parse(await readWhole(file));
				if (!Array.isArray(parsed)) {
					throw new Error("expected a JSON array of entries");
				}
				entries = parsed as RawTakeoutEntry[];
			} catch (err) {
				verdicts.push({
					...verdict,
					role: "unknown",
					reason: `Could not be parsed (${err instanceof Error ? err.message : String(err)}) - skipped.`,
				});
				continue;
			}

			totalEntries += entries.length;
			const kept = await normalizeBatch(entries, existingIds, stats, sha1Hex);
			allRecords = allRecords.concat(kept);
			verdicts.push({
				...verdict,
				reason: `Watch history - ${kept.length.toLocaleString()} of ${entries.length.toLocaleString()} rows kept.`,
			});
			post({
				type: "progress",
				phase: "normalize",
				fileIndex,
				fileCount: files.length,
				rows: kept.length,
			});
		}

		// Refuse before touching the database: an empty result is always a
		// mistake (wrong file, or a history whose rows all failed validation),
		// and under "replace" it would silently wipe the dataset.
		if (
			allRecords.length === 0 &&
			(options.mode === "replace" || likes.length === 0)
		) {
			const skipped = verdicts
				.filter((v) => v.role === "unknown")
				.map((v) => `${v.name}: ${v.reason}`);
			throw new Error(
				skipped.length > 0
					? `No watch-history rows found. Nothing was imported.\n${skipped.join("\n")}`
					: "No watch-history rows found. Nothing was imported.",
			);
		}

		const ingestStats: IngestStats = {
			duplicateCount:
				totalEntries -
				allRecords.length -
				stats.droppedCount +
				library.duplicates,
			droppedCount: stats.droppedCount + library.dropped,
			prefixesSeen: stats.prefixesSeen,
		};
		// Provenance counts what we actually read, not what was dropped on the
		// zone: "3 files imported" must not include the search history we skipped.
		// A library file counts the files its library was built from.
		const usedCount =
			verdicts.filter(
				(v) => v.role === "watch-history" || v.role === "playlist",
			).length + library.files;

		// No file is in flight any more - the whole batch is written as one
		// transaction - so the index is null rather than one past the last file,
		// and `rows` carries the only number that means anything here.
		post({
			type: "progress",
			phase: "persist",
			fileIndex: null,
			fileCount: files.length,
			rows: allRecords.length,
		});
		const summary = await commitDataset(allRecords, usedCount, ingestStats, {
			...options,
			likes,
			origins,
		});
		post({ type: "done", summary, verdicts });
	} catch (err) {
		post({
			type: "error",
			message: err instanceof Error ? err.message : String(err),
		});
	}
};
