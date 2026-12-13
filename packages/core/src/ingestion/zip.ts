/**
 * Minimal zip reader for Google Takeout archives (docs/MOBILE.md §2.2).
 *
 * Takeout zips run to several GB, and only two kinds of entries matter: the
 * watch history JSON and the playlist CSVs. So this reader never walks the
 * archive front to back. It reads the central directory from the end of the
 * file (random access through a `ByteSource`), picks the entries it needs and
 * inflates each one as a stream of chunks, so neither the archive nor a large
 * entry is ever held in memory whole.
 *
 * Supported: stored (0) and deflate (8) entries, Zip64 sizes and offsets,
 * UTF-8 names. Not supported (rejected with a clear error): encryption,
 * other compression methods, multi-disk archives.
 */

import { Inflate } from "fflate";

import type { ByteSource } from "../ports";
import { decodeUtf8 } from "../text/utf8";

export class ZipError extends Error {
	override name = "ZipError";
}

export interface ZipEntry {
	/** Full path inside the archive, `/`-separated. */
	name: string;
	/** 0 = stored, 8 = deflate. */
	method: number;
	compressedSize: number;
	uncompressedSize: number;
	/** Offset of the entry's local file header. */
	localHeaderOffset: number;
	isDirectory: boolean;
	encrypted: boolean;
}

const SIG_EOCD = 0x06054b50;
const SIG_ZIP64_LOCATOR = 0x07064b50;
const SIG_ZIP64_EOCD = 0x06064b50;
const SIG_CENTRAL = 0x02014b50;
const SIG_LOCAL = 0x04034b50;
const EOCD_MIN = 22;
const MAX_COMMENT = 0xffff;
const U32_MAX = 0xffffffff;
const U16_MAX = 0xffff;

/** Read a little-endian u64 that must fit a JS safe integer. */
function u64(view: DataView, at: number): number {
	const lo = view.getUint32(at, true);
	const hi = view.getUint32(at + 4, true);
	const value = hi * 2 ** 32 + lo;
	if (!Number.isSafeInteger(value))
		throw new ZipError("Zip64 value too large.");
	return value;
}

async function readExact(
	source: ByteSource,
	offset: number,
	length: number,
): Promise<Uint8Array> {
	const bytes = await source.read(offset, length);
	if (bytes.length !== length) {
		throw new ZipError("Unexpected end of archive.");
	}
	return bytes;
}

function viewOf(bytes: Uint8Array): DataView {
	return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
}

interface Directory {
	offset: number;
	size: number;
	count: number;
}

async function findDirectory(source: ByteSource): Promise<Directory> {
	if (source.size < EOCD_MIN) throw new ZipError("Not a zip archive.");
	const tailLength = Math.min(source.size, EOCD_MIN + MAX_COMMENT);
	const tailStart = source.size - tailLength;
	const tail = await readExact(source, tailStart, tailLength);
	const view = viewOf(tail);
	let at = -1;
	for (let i = tail.length - EOCD_MIN; i >= 0; i--) {
		if (view.getUint32(i, true) === SIG_EOCD) {
			at = i;
			break;
		}
	}
	if (at < 0) throw new ZipError("Not a zip archive.");

	const disk = view.getUint16(at + 4, true);
	const cdDisk = view.getUint16(at + 6, true);
	let count = view.getUint16(at + 10, true);
	let size = view.getUint32(at + 12, true);
	let offset = view.getUint32(at + 16, true);

	const needs64 = count === U16_MAX || size === U32_MAX || offset === U32_MAX;
	const locatorAt = tailStart + at - 20;
	if (locatorAt >= 0) {
		const locator = await readExact(source, locatorAt, 20);
		const lv = viewOf(locator);
		if (lv.getUint32(0, true) === SIG_ZIP64_LOCATOR) {
			const recordOffset = u64(lv, 8);
			const record = await readExact(source, recordOffset, 56);
			const rv = viewOf(record);
			if (rv.getUint32(0, true) !== SIG_ZIP64_EOCD) {
				throw new ZipError("Corrupt Zip64 end of central directory.");
			}
			if (rv.getUint32(16, true) !== 0 || rv.getUint32(20, true) !== 0) {
				throw new ZipError("Multi-disk archives are not supported.");
			}
			count = u64(rv, 32);
			size = u64(rv, 40);
			offset = u64(rv, 48);
		} else if (needs64) {
			throw new ZipError("Zip64 archive without a Zip64 locator.");
		}
	} else if (needs64) {
		throw new ZipError("Zip64 archive without a Zip64 locator.");
	}
	if (
		(disk !== 0 && disk !== U16_MAX) ||
		(cdDisk !== 0 && cdDisk !== U16_MAX)
	) {
		throw new ZipError("Multi-disk archives are not supported.");
	}
	if (offset + size > source.size) {
		throw new ZipError("Central directory is out of bounds.");
	}
	return { offset, size, count };
}

/** List every entry from the central directory, without reading entry data. */
export async function listZipEntries(source: ByteSource): Promise<ZipEntry[]> {
	const dir = await findDirectory(source);
	const bytes = await readExact(source, dir.offset, dir.size);
	const view = viewOf(bytes);
	const entries: ZipEntry[] = [];
	let p = 0;
	for (let i = 0; i < dir.count; i++) {
		if (p + 46 > bytes.length || view.getUint32(p, true) !== SIG_CENTRAL) {
			throw new ZipError("Corrupt central directory.");
		}
		const flags = view.getUint16(p + 8, true);
		const method = view.getUint16(p + 10, true);
		let compressedSize = view.getUint32(p + 20, true);
		let uncompressedSize = view.getUint32(p + 24, true);
		const nameLength = view.getUint16(p + 28, true);
		const extraLength = view.getUint16(p + 30, true);
		const commentLength = view.getUint16(p + 32, true);
		let localHeaderOffset = view.getUint32(p + 42, true);
		const nameStart = p + 46;
		const name = decodeUtf8(bytes.subarray(nameStart, nameStart + nameLength));

		// Zip64 extended information: only the fields saturated above are present,
		// in this fixed order.
		let e = nameStart + nameLength;
		const extraEnd = e + extraLength;
		while (e + 4 <= extraEnd) {
			const id = view.getUint16(e, true);
			const len = view.getUint16(e + 2, true);
			if (id === 0x0001) {
				let f = e + 4;
				if (uncompressedSize === U32_MAX) {
					uncompressedSize = u64(view, f);
					f += 8;
				}
				if (compressedSize === U32_MAX) {
					compressedSize = u64(view, f);
					f += 8;
				}
				if (localHeaderOffset === U32_MAX) {
					localHeaderOffset = u64(view, f);
				}
			}
			e += 4 + len;
		}

		entries.push({
			name,
			method,
			compressedSize,
			uncompressedSize,
			localHeaderOffset,
			isDirectory: name.endsWith("/"),
			encrypted: (flags & 0x1) !== 0,
		});
		p = extraEnd + commentLength;
	}
	return entries;
}

export type TakeoutEntryRole = "watch-history" | "playlist";

/**
 * Which entries of a Takeout archive to extract: `watch-history*.json` under
 * `Takeout/` (normally `Takeout/<YouTube folder>/history/`) and playlist CSVs
 * in a `playlists/` folder. Folder names are localized by Google, so only the
 * file name and the `playlists` folder are matched; content classification
 * (`detect.ts`) still decides what each file really is.
 */
export function takeoutEntryRole(name: string): TakeoutEntryRole | null {
	if (name.endsWith("/")) return null;
	const parts = name.split("/");
	if (parts[0] !== "Takeout" || parts.length < 2) return null;
	const base = parts[parts.length - 1] ?? "";
	const parent = parts[parts.length - 2] ?? "";
	if (/^watch-history.*\.json$/i.test(base)) return "watch-history";
	if (parent.toLowerCase() === "playlists" && /\.csv$/i.test(base)) {
		return "playlist";
	}
	return null;
}

/** The entries of a Takeout archive worth importing, in archive order. */
export function takeoutEntries(
	entries: ZipEntry[],
): Array<{ entry: ZipEntry; role: TakeoutEntryRole }> {
	const out: Array<{ entry: ZipEntry; role: TakeoutEntryRole }> = [];
	for (const entry of entries) {
		const role = takeoutEntryRole(entry.name);
		if (role) out.push({ entry, role });
	}
	return out;
}

async function dataOffset(
	source: ByteSource,
	entry: ZipEntry,
): Promise<number> {
	const header = await readExact(source, entry.localHeaderOffset, 30);
	const view = viewOf(header);
	if (view.getUint32(0, true) !== SIG_LOCAL) {
		throw new ZipError(`Corrupt local header for ${entry.name}.`);
	}
	const nameLength = view.getUint16(26, true);
	const extraLength = view.getUint16(28, true);
	return entry.localHeaderOffset + 30 + nameLength + extraLength;
}

/**
 * Byte range `[start, end)` of an entry's (compressed) data in the archive.
 * Lets a caller read the raw data itself and inflate somewhere else (the
 * mobile app reads on its JS thread and inflates on the worker).
 */
export async function zipEntryDataRange(
	source: ByteSource,
	entry: ZipEntry,
): Promise<{ start: number; end: number }> {
	const start = await dataOffset(source, entry);
	const end = start + entry.compressedSize;
	if (end > source.size) {
		throw new ZipError(`${entry.name} is truncated.`);
	}
	return { start, end };
}

/** Push-style decoder for one entry's data, fed in order. */
export interface EntryDecoder {
	/** Decode the next piece; `final` on the last one. Returns output pieces. */
	push(bytes: Uint8Array, final: boolean): Uint8Array[];
}

/** A decoder for an entry's compression method (stored or deflate). */
export function createEntryDecoder(entry: ZipEntry): EntryDecoder {
	if (entry.encrypted) {
		throw new ZipError(`${entry.name} is encrypted.`);
	}
	if (entry.method === 0) {
		return { push: (bytes) => (bytes.length > 0 ? [bytes] : []) };
	}
	if (entry.method !== 8) {
		throw new ZipError(
			`${entry.name} uses an unsupported compression method (${entry.method}).`,
		);
	}
	let pending: Uint8Array[] = [];
	const inflate = new Inflate((data) => {
		if (data.length > 0) pending.push(data);
	});
	return {
		push(bytes, final) {
			inflate.push(bytes, final);
			const out = pending;
			pending = [];
			return out;
		},
	};
}

export interface ReadEntryOptions {
	/** Compressed bytes read per step. Default 1 MiB. */
	chunkSize?: number;
}

/**
 * Stream an entry's uncompressed bytes to `onChunk`, in order. Awaits the
 * callback before reading further, so a slow consumer applies back-pressure.
 */
export async function readZipEntry(
	source: ByteSource,
	entry: ZipEntry,
	onChunk: (bytes: Uint8Array) => void | Promise<void>,
	options: ReadEntryOptions = {},
): Promise<void> {
	if (entry.encrypted) {
		throw new ZipError(`${entry.name} is encrypted.`);
	}
	if (entry.method !== 0 && entry.method !== 8) {
		throw new ZipError(
			`${entry.name} uses an unsupported compression method (${entry.method}).`,
		);
	}
	const chunkSize = Math.max(1024, options.chunkSize ?? 1 << 20);
	const start = await dataOffset(source, entry);
	const end = start + entry.compressedSize;
	if (end > source.size) {
		throw new ZipError(`${entry.name} is truncated.`);
	}

	let produced = 0;
	if (entry.method === 0) {
		for (let at = start; at < end; at += chunkSize) {
			const bytes = await readExact(source, at, Math.min(chunkSize, end - at));
			produced += bytes.length;
			await onChunk(bytes);
		}
	} else {
		let pending: Uint8Array[] = [];
		const inflate = new Inflate((data) => {
			if (data.length > 0) pending.push(data);
		});
		let at = start;
		do {
			const length = Math.min(chunkSize, end - at);
			const bytes = await readExact(source, at, length);
			at += length;
			inflate.push(bytes, at >= end);
			const out = pending;
			pending = [];
			for (const piece of out) {
				produced += piece.length;
				await onChunk(piece);
			}
		} while (at < end);
	}
	if (produced !== entry.uncompressedSize) {
		throw new ZipError(
			`${entry.name}: expected ${entry.uncompressedSize} bytes, got ${produced}.`,
		);
	}
}

/** Read a whole (small) entry into memory. */
export async function readZipEntryBytes(
	source: ByteSource,
	entry: ZipEntry,
): Promise<Uint8Array> {
	const out = new Uint8Array(entry.uncompressedSize);
	let n = 0;
	await readZipEntry(source, entry, (bytes) => {
		out.set(bytes, n);
		n += bytes.length;
	});
	return out;
}
