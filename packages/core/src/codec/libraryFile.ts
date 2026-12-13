/**
 * Library export file (docs/MOBILE.md §6.9): one file that moves a whole
 * library between the website and the phones, in either direction.
 *
 * Container: a plain zip (fflate), so "Open with" on Android reaches the app
 * through the `application/zip` filter it already has, and the browser and
 * the Files apps treat it as an ordinary archive. Entries, version 1:
 *
 *   musalytics-library.json   manifest (always first): format marker, file
 *                             format version, creation time, producing app,
 *                             dataset meta, counts, and the size and SHA-1
 *                             of every other entry
 *   streams.pack              the stream rows, dataset pack codec (datasetPack.ts)
 *   likes.json                LikedTrack[]
 *   origins.json              ArtistOrigin[] (the origin cache)
 *
 * Decoding checks the marker, refuses a newer format version with a clear
 * message, and verifies every entry's size and SHA-1 before anything is
 * parsed (fflate does not check the zip CRC). Row ids are identical on every
 * platform (§2.2), so an import in Add mode merges by id.
 *
 * This is a data format: any change an older build would misread bumps
 * LIBRARY_FILE_VERSION, and the mobile release that ships it raises `minimum`
 * in version.json (§6.10). New optional manifest fields or extra entries that
 * older builds can ignore do not need a bump.
 */

import { sha1 } from "@noble/hashes/legacy.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import { unzipSync, zipSync } from "fflate";

import {
	listZipEntries,
	readZipEntryBytes,
	type ZipEntry,
} from "../ingestion/zip";
import type { ArtistOrigin, DatasetMeta, LikedTrack } from "../model/types";
import type { ByteSource } from "../ports";
import { decodeUtf8, encodeUtf8 } from "../text/utf8";
import { PACK_VERSION, packVersion } from "./datasetPack";

export const LIBRARY_FORMAT = "musalytics-library";
export const LIBRARY_FILE_VERSION = 1;
export const LIBRARY_MANIFEST = "musalytics-library.json";
export const LIBRARY_PACK = "streams.pack";
export const LIBRARY_LIKES = "likes.json";
export const LIBRARY_ORIGINS = "origins.json";
export const LIBRARY_MIME = "application/zip";

/** Manifest files never get near this; a bigger one is not ours. */
const MAX_MANIFEST_BYTES = 1 << 20;

export class LibraryFileError extends Error {
	override name = "LibraryFileError";
}

export type LibraryPlatform = "web" | "android" | "ios";

export interface LibraryFileEntry {
	name: string;
	bytes: number;
	/** Lowercase hex SHA-1 of the entry's uncompressed bytes. */
	sha1: string;
}

export interface LibraryManifest {
	format: typeof LIBRARY_FORMAT;
	version: number;
	/** Epoch ms when the file was written. */
	createdAt: number;
	app: { platform: LibraryPlatform; version: string };
	/** Dataset meta at export time; null when the library had no rows. */
	meta: DatasetMeta | null;
	counts: { streams: number; likes: number; origins: number };
	/** Codec version of `streams.pack`. */
	packVersion: number;
	files: LibraryFileEntry[];
}

export interface LibraryContents {
	manifest: LibraryManifest;
	/** `streams.pack` bytes, still encoded (decode with `decodePack`). */
	pack: Uint8Array;
	likes: LikedTrack[];
	origins: ArtistOrigin[];
}

export interface EncodeLibraryInput {
	/** An encoded dataset pack (`encodePack`). */
	pack: Uint8Array;
	meta: DatasetMeta | null;
	likes: readonly LikedTrack[];
	origins: readonly ArtistOrigin[];
	createdAt: number;
	app: { platform: LibraryPlatform; version: string };
}

const sha1Of = (bytes: Uint8Array): string => bytesToHex(sha1(bytes));

/** Rows in an encoded pack, read from its header. */
function packRowCount(pack: Uint8Array): number {
	if (pack.length < 12) return 0;
	return new DataView(pack.buffer, pack.byteOffset, pack.byteLength).getUint32(
		8,
		true,
	);
}

/** "musalytics-library-2026-12-11.zip" (UTC date of `createdAt`). */
export function libraryFileName(createdAt: number): string {
	return `musalytics-library-${new Date(createdAt).toISOString().slice(0, 10)}.zip`;
}

/** Build a library file. Deterministic for the same input. */
export function encodeLibraryFile(input: EncodeLibraryInput): Uint8Array {
	const version = packVersion(input.pack);
	if (version === null) {
		throw new LibraryFileError("The streams are not a dataset pack.");
	}
	const likes = encodeUtf8(JSON.stringify(input.likes));
	const origins = encodeUtf8(JSON.stringify(input.origins));
	const entries: Array<[string, Uint8Array]> = [
		[LIBRARY_PACK, input.pack],
		[LIBRARY_LIKES, likes],
		[LIBRARY_ORIGINS, origins],
	];
	const manifest: LibraryManifest = {
		format: LIBRARY_FORMAT,
		version: LIBRARY_FILE_VERSION,
		createdAt: input.createdAt,
		app: input.app,
		meta: input.meta,
		counts: {
			streams: packRowCount(input.pack),
			likes: input.likes.length,
			origins: input.origins.length,
		},
		packVersion: version,
		files: entries.map(([name, bytes]) => ({
			name,
			bytes: bytes.length,
			sha1: sha1Of(bytes),
		})),
	};
	// The zip's own timestamps carry no information; pinning them keeps the
	// output a pure function of the input.
	const mtime = new Date(Date.UTC(2020, 0, 1));
	return zipSync(
		{
			[LIBRARY_MANIFEST]: encodeUtf8(JSON.stringify(manifest, null, 2)),
			...Object.fromEntries(entries),
		},
		{ level: 6, mtime },
	);
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Validate a manifest's JSON. Throws `LibraryFileError` with a message meant
 * for the user (a newer format names the fix: update the app).
 */
export function parseLibraryManifest(bytes: Uint8Array): LibraryManifest {
	let value: unknown;
	try {
		value = JSON.parse(decodeUtf8(bytes));
	} catch {
		throw new LibraryFileError("The library manifest is not valid JSON.");
	}
	if (!isRecord(value) || value.format !== LIBRARY_FORMAT) {
		throw new LibraryFileError("Not a Musalytics library file.");
	}
	const version = value.version;
	if (typeof version !== "number" || !Number.isInteger(version)) {
		throw new LibraryFileError("The library file has no format version.");
	}
	if (version > LIBRARY_FILE_VERSION) {
		throw new LibraryFileError(
			`This library file was made by a newer version of Musalytics (format ${version}, this version reads up to ${LIBRARY_FILE_VERSION}). Update Musalytics to import it.`,
		);
	}
	if (
		!Array.isArray(value.files) ||
		!isRecord(value.counts) ||
		typeof value.createdAt !== "number"
	) {
		throw new LibraryFileError("The library manifest is incomplete.");
	}
	for (const f of value.files) {
		if (
			!isRecord(f) ||
			typeof f.name !== "string" ||
			typeof f.bytes !== "number" ||
			typeof f.sha1 !== "string"
		) {
			throw new LibraryFileError("The library manifest is incomplete.");
		}
	}
	return value as unknown as LibraryManifest;
}

function parseArray<T>(
	bytes: Uint8Array,
	name: string,
	check: (item: unknown) => boolean,
): T[] {
	let value: unknown;
	try {
		value = JSON.parse(decodeUtf8(bytes));
	} catch {
		throw new LibraryFileError(`${name} is not valid JSON.`);
	}
	if (!Array.isArray(value) || !value.every(check)) {
		throw new LibraryFileError(`${name} does not hold the expected rows.`);
	}
	return value as T[];
}

const isLike = (v: unknown) =>
	isRecord(v) && typeof v.id === "string" && typeof v.title === "string";
const isOrigin = (v: unknown) =>
	isRecord(v) &&
	typeof v.artistKey === "string" &&
	typeof v.precision === "string" &&
	typeof v.resolvedAt === "number";

/** Zip local-header or empty-archive magic. */
export function hasZipMagic(head: Uint8Array): boolean {
	return (
		head.length >= 4 &&
		head[0] === 0x50 &&
		head[1] === 0x4b &&
		((head[2] === 0x03 && head[3] === 0x04) ||
			(head[2] === 0x05 && head[3] === 0x06))
	);
}

/** Decode a whole library file held in memory, checking every checksum. */
export function decodeLibraryFile(bytes: Uint8Array): LibraryContents {
	if (!hasZipMagic(bytes)) {
		throw new LibraryFileError("Not a Musalytics library file.");
	}
	let files: Record<string, Uint8Array>;
	try {
		files = unzipSync(bytes);
	} catch (err) {
		throw new LibraryFileError(
			`The library file is damaged (${err instanceof Error ? err.message : String(err)}).`,
		);
	}
	const manifestBytes = files[LIBRARY_MANIFEST];
	if (!manifestBytes) {
		throw new LibraryFileError("Not a Musalytics library file.");
	}
	const manifest = parseLibraryManifest(manifestBytes);
	for (const name of [LIBRARY_PACK, LIBRARY_LIKES, LIBRARY_ORIGINS]) {
		const listed = manifest.files.find((f) => f.name === name);
		const data = files[name];
		if (!listed || !data) {
			throw new LibraryFileError(`The library file is missing ${name}.`);
		}
		if (data.length !== listed.bytes || sha1Of(data) !== listed.sha1) {
			throw new LibraryFileError(
				`The library file is damaged: ${name} does not match its checksum.`,
			);
		}
	}
	const pack = files[LIBRARY_PACK] as Uint8Array;
	const version = packVersion(pack);
	if (version !== PACK_VERSION) {
		throw new LibraryFileError(
			version === null
				? "The library's streams are not a dataset pack."
				: `The library's streams use pack version ${version}; this version of Musalytics reads ${PACK_VERSION}. Update Musalytics to import it.`,
		);
	}
	return {
		manifest,
		pack,
		likes: parseArray<LikedTrack>(
			files[LIBRARY_LIKES] as Uint8Array,
			LIBRARY_LIKES,
			isLike,
		),
		origins: parseArray<ArtistOrigin>(
			files[LIBRARY_ORIGINS] as Uint8Array,
			LIBRARY_ORIGINS,
			isOrigin,
		),
	};
}

/** True when a zip's entries are a library file's (its manifest is there). */
export function isLibraryArchive(entries: readonly ZipEntry[]): boolean {
	return entries.some((e) => e.name === LIBRARY_MANIFEST);
}

/**
 * Preflight: the manifest of a library file, or null when `source` is not
 * one (not a zip, or a zip without the manifest). Reads only the zip's
 * central directory and the manifest entry, so it is cheap on any size.
 * Throws `LibraryFileError` for a library file this build cannot read.
 */
export async function probeLibraryFile(
	source: ByteSource,
): Promise<LibraryManifest | null> {
	if (source.size < 22) return null;
	if (!hasZipMagic(await source.read(0, 4))) return null;
	let entries: ZipEntry[];
	try {
		entries = await listZipEntries(source);
	} catch {
		return null;
	}
	const entry = entries.find((e) => e.name === LIBRARY_MANIFEST);
	if (!entry) return null;
	if (entry.uncompressedSize > MAX_MANIFEST_BYTES) {
		throw new LibraryFileError("The library manifest is too large.");
	}
	return parseLibraryManifest(await readZipEntryBytes(source, entry));
}

const PLATFORM_LABEL: Record<LibraryPlatform, string> = {
	web: "the website",
	android: "Android",
	ios: "iOS",
};

/** The staging-list line for a library file. */
export function describeLibrary(manifest: LibraryManifest): string {
	const { streams, likes, origins } = manifest.counts;
	const date = new Date(manifest.createdAt).toISOString().slice(0, 10);
	const from = PLATFORM_LABEL[manifest.app.platform] ?? manifest.app.platform;
	return `Musalytics library - ${streams.toLocaleString()} streams, ${likes.toLocaleString()} liked tracks, ${origins.toLocaleString()} artist origins (exported ${date} from ${from}).`;
}

/** Content signature of a library file, for the staging-list collapse. */
export function librarySignature(manifest: LibraryManifest): string {
	const pack = manifest.files.find((f) => f.name === LIBRARY_PACK);
	return `library:${pack?.sha1 ?? manifest.createdAt}`;
}

/**
 * Merge origin caches: per artistKey the most recently resolved row wins,
 * so importing an older library never undoes a fresher lookup.
 */
export function mergeOrigins(
	existing: readonly ArtistOrigin[],
	incoming: readonly ArtistOrigin[],
): ArtistOrigin[] {
	const byKey = new Map<string, ArtistOrigin>();
	for (const o of existing) byKey.set(o.artistKey, o);
	for (const o of incoming) {
		const have = byKey.get(o.artistKey);
		if (!have || o.resolvedAt > have.resolvedAt) byKey.set(o.artistKey, o);
	}
	return [...byKey.values()];
}

/**
 * Provenance a library brings into an import run, so a Replace from a
 * library file reproduces the exporting library's meta card: its file count,
 * dropped and duplicate counters and the locale prefixes it saw.
 */
export function libraryProvenance(manifest: LibraryManifest): {
	fileCount: number;
	droppedCount: number;
	duplicateCount: number;
	prefixesSeen: string[];
} {
	const meta = manifest.meta;
	return {
		fileCount: Math.max(1, meta?.fileCount ?? 1),
		droppedCount: meta?.droppedCount ?? 0,
		duplicateCount: meta?.duplicateCount ?? 0,
		prefixesSeen: meta?.prefixesSeen ?? [],
	};
}
