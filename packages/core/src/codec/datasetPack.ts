/**
 * Dataset pack: a versioned binary encoding of `StreamRecord[]`
 * (docs/MOBILE.md §2.2, §2.4).
 *
 * Mobile keeps stream rows in pack files instead of a SQLite table: a pack
 * loads with one native read, one `ArrayBuffer` copy into the worker and a
 * decode there, with no per-row objects on the JS thread. The library export
 * file (§6.9) carries the same pack, so web and mobile share this codec.
 *
 * Layout, version 1 (all integers little-endian):
 *
 *   0   "MUSP" magic
 *   4   u16 version (1)
 *   6   u16 reserved (0)
 *   8   u32 rowCount
 *   12  u32 stringCount
 *   16  u32 stringUnits (total UTF-16 code units of the string table)
 *   20  u8  idMode (0 = string-table index, 1 = 20 raw bytes of SHA-1)
 *   21  3 bytes padding
 *   24  string offsets: (stringCount + 1) x u32, in UTF-16 units
 *       string data: stringUnits x u16 (UTF-16, so any JS string round-trips)
 *       pad to 4
 *       ids: rowCount x 20 bytes (idMode 1) or rowCount x u32 (idMode 0)
 *       pad to 8
 *       ts: rowCount x f64
 *       flags: rowCount x u8 (bit 0 kind music, bits 1-2 confidence, bit 3 adDriven)
 *       pad to 4
 *       7 string columns, rowCount x u32 each, in this order: videoId, title,
 *       rawTitle, artist, artistKey, channel, channelId. 0 means null,
 *       otherwise 1 + the string's index.
 *
 * Any change an older build would misread bumps PACK_VERSION, and the release
 * that ships it raises `minimum` in version.json (§6.10).
 */

import type {
	ArtistConfidence,
	StreamKind,
	StreamRecord,
} from "../model/types";

export const PACK_MAGIC = "MUSP";
export const PACK_VERSION = 1;
const HEADER_BYTES = 24;
const SHA1_BYTES = 20;

export class PackError extends Error {
	override name = "PackError";
}

const CONFIDENCES: readonly ArtistConfidence[] = ["topic", "parsed", "unknown"];

const STRING_COLUMNS = [
	"videoId",
	"title",
	"rawTitle",
	"artist",
	"artistKey",
	"channel",
	"channelId",
] as const;
type StringColumn = (typeof STRING_COLUMNS)[number];

const HEX_ID = /^[0-9a-f]{40}$/;

const align = (n: number, to: number) => Math.ceil(n / to) * to;

class StringTable {
	readonly index = new Map<string, number>();
	readonly values: string[] = [];
	units = 0;

	/** 0 for null, else 1 + index. */
	ref(value: string | null): number {
		if (value === null) return 0;
		let i = this.index.get(value);
		if (i === undefined) {
			i = this.values.length;
			this.index.set(value, i);
			this.values.push(value);
			this.units += value.length;
		}
		return i + 1;
	}
}

/** Encode records to a pack. Row order is preserved. */
export function encodePack(records: readonly StreamRecord[]): Uint8Array {
	const rows = records.length;
	const table = new StringTable();
	const idMode = records.every((r) => HEX_ID.test(r.id)) ? 1 : 0;

	const columns: Record<StringColumn, Uint32Array> = {
		videoId: new Uint32Array(rows),
		title: new Uint32Array(rows),
		rawTitle: new Uint32Array(rows),
		artist: new Uint32Array(rows),
		artistKey: new Uint32Array(rows),
		channel: new Uint32Array(rows),
		channelId: new Uint32Array(rows),
	};
	const idRefs = idMode === 0 ? new Uint32Array(rows) : null;
	for (let i = 0; i < rows; i++) {
		const r = records[i] as StreamRecord;
		if (idRefs) idRefs[i] = table.ref(r.id);
		for (const col of STRING_COLUMNS) columns[col][i] = table.ref(r[col]);
	}

	const stringCount = table.values.length;
	const offsetsAt = HEADER_BYTES;
	const unitsAt = offsetsAt + (stringCount + 1) * 4;
	const idsAt = align(unitsAt + table.units * 2, 4);
	const idsBytes = idMode === 1 ? rows * SHA1_BYTES : rows * 4;
	const tsAt = align(idsAt + idsBytes, 8);
	const flagsAt = tsAt + rows * 8;
	const columnsAt = align(flagsAt + rows, 4);
	const total = columnsAt + STRING_COLUMNS.length * rows * 4;

	const out = new Uint8Array(total);
	const view = new DataView(out.buffer);
	for (let i = 0; i < 4; i++) out[i] = PACK_MAGIC.charCodeAt(i);
	view.setUint16(4, PACK_VERSION, true);
	view.setUint16(6, 0, true);
	view.setUint32(8, rows, true);
	view.setUint32(12, stringCount, true);
	view.setUint32(16, table.units, true);
	out[20] = idMode;

	let unit = 0;
	for (let s = 0; s < stringCount; s++) {
		view.setUint32(offsetsAt + s * 4, unit, true);
		const value = table.values[s] as string;
		for (let k = 0; k < value.length; k++) {
			view.setUint16(unitsAt + (unit + k) * 2, value.charCodeAt(k), true);
		}
		unit += value.length;
	}
	view.setUint32(offsetsAt + stringCount * 4, unit, true);

	for (let i = 0; i < rows; i++) {
		const r = records[i] as StreamRecord;
		if (idMode === 1) {
			const at = idsAt + i * SHA1_BYTES;
			for (let b = 0; b < SHA1_BYTES; b++) {
				out[at + b] = Number.parseInt(r.id.slice(b * 2, b * 2 + 2), 16);
			}
		} else {
			view.setUint32(idsAt + i * 4, (idRefs as Uint32Array)[i] as number, true);
		}
		view.setFloat64(tsAt + i * 8, r.ts, true);
		const confidence = CONFIDENCES.indexOf(r.artistConfidence);
		if (confidence < 0) {
			throw new PackError(`Unknown artistConfidence "${r.artistConfidence}".`);
		}
		out[flagsAt + i] =
			(r.kind === "music" ? 1 : 0) | (confidence << 1) | (r.adDriven ? 8 : 0);
	}
	STRING_COLUMNS.forEach((col, c) => {
		const base = columnsAt + c * rows * 4;
		const refs = columns[col];
		for (let i = 0; i < rows; i++) {
			view.setUint32(base + i * 4, refs[i] as number, true);
		}
	});
	return out;
}

/** Version of a pack without decoding it, or null when it is not a pack. */
export function packVersion(bytes: Uint8Array): number | null {
	if (bytes.length < HEADER_BYTES) return null;
	for (let i = 0; i < 4; i++) {
		if (bytes[i] !== PACK_MAGIC.charCodeAt(i)) return null;
	}
	return new DataView(
		bytes.buffer,
		bytes.byteOffset,
		bytes.byteLength,
	).getUint16(4, true);
}

const HEX = Array.from({ length: 256 }, (_, b) =>
	b.toString(16).padStart(2, "0"),
);

/** Decode a pack back to records, in the order they were encoded. */
export function decodePack(bytes: Uint8Array): StreamRecord[] {
	const version = packVersion(bytes);
	if (version === null) throw new PackError("Not a dataset pack.");
	if (version !== PACK_VERSION) {
		throw new PackError(
			`Dataset pack version ${version} is not supported by this build (expects ${PACK_VERSION}).`,
		);
	}
	const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	const rows = view.getUint32(8, true);
	const stringCount = view.getUint32(12, true);
	const units = view.getUint32(16, true);
	const idMode = bytes[20];
	if (idMode !== 0 && idMode !== 1) throw new PackError("Corrupt pack header.");

	const offsetsAt = HEADER_BYTES;
	const unitsAt = offsetsAt + (stringCount + 1) * 4;
	const idsAt = align(unitsAt + units * 2, 4);
	const idsBytes = idMode === 1 ? rows * SHA1_BYTES : rows * 4;
	const tsAt = align(idsAt + idsBytes, 8);
	const flagsAt = tsAt + rows * 8;
	const columnsAt = align(flagsAt + rows, 4);
	const total = columnsAt + STRING_COLUMNS.length * rows * 4;
	if (bytes.length !== total) {
		throw new PackError(
			`Corrupt pack: expected ${total} bytes, found ${bytes.length}.`,
		);
	}

	// Decode the whole string table once, then slice.
	const parts: string[] = [];
	const step = 8192;
	for (let u = 0; u < units; u += step) {
		const n = Math.min(step, units - u);
		const codes = new Array<number>(n);
		for (let k = 0; k < n; k++) {
			codes[k] = view.getUint16(unitsAt + (u + k) * 2, true);
		}
		parts.push(String.fromCharCode(...codes));
	}
	const all = parts.join("");
	const strings = new Array<string>(stringCount);
	let prev = view.getUint32(offsetsAt, true);
	for (let s = 0; s < stringCount; s++) {
		const next = view.getUint32(offsetsAt + (s + 1) * 4, true);
		if (next < prev || next > units)
			throw new PackError("Corrupt string table.");
		strings[s] = all.slice(prev, next);
		prev = next;
	}
	const str = (ref: number): string | null => {
		if (ref === 0) return null;
		const value = strings[ref - 1];
		if (value === undefined) throw new PackError("Corrupt string reference.");
		return value;
	};
	const column = (c: number, i: number) =>
		str(view.getUint32(columnsAt + c * rows * 4 + i * 4, true));

	const records = new Array<StreamRecord>(rows);
	for (let i = 0; i < rows; i++) {
		let id: string;
		if (idMode === 1) {
			const at = idsAt + i * SHA1_BYTES;
			let hex = "";
			for (let b = 0; b < SHA1_BYTES; b++) hex += HEX[bytes[at + b] as number];
			id = hex;
		} else {
			id = str(view.getUint32(idsAt + i * 4, true)) ?? "";
		}
		const flags = bytes[flagsAt + i] as number;
		const confidence = CONFIDENCES[(flags >> 1) & 3];
		if (!confidence) throw new PackError("Corrupt row flags.");
		records[i] = {
			id,
			ts: view.getFloat64(tsAt + i * 8, true),
			kind: (flags & 1 ? "music" : "youtube") as StreamKind,
			videoId: column(0, i),
			title: column(1, i) ?? "",
			rawTitle: column(2, i) ?? "",
			artist: column(3, i),
			artistKey: column(4, i) ?? "",
			artistConfidence: confidence,
			channel: column(5, i),
			channelId: column(6, i),
			adDriven: (flags & 8) !== 0,
		};
	}
	return records;
}
