import { deflateSync, zipSync } from "fflate";
import { describe, expect, it } from "vitest";

import type { ByteSource } from "../ports";
import { decodeUtf8, encodeUtf8 } from "../text/utf8";
import {
	createEntryDecoder,
	listZipEntries,
	readZipEntry,
	readZipEntryBytes,
	takeoutEntries,
	takeoutEntryRole,
	ZipError,
	zipEntryDataRange,
} from "./zip";

/** In-memory ByteSource that records how many bytes were read. */
function memorySource(bytes: Uint8Array) {
	const stats = { bytesRead: 0 };
	const source: ByteSource = {
		size: bytes.length,
		read: async (offset, length) => {
			const out = bytes.slice(offset, Math.min(bytes.length, offset + length));
			stats.bytesRead += out.length;
			return out;
		},
	};
	return { source, stats };
}

/**
 * Hand-built archive writer, so the Zip64 paths are exercised: `zip64` forces
 * saturated 32-bit fields plus Zip64 extras, a Zip64 EOCD record and locator.
 */
function buildZip(
	files: Array<{ name: string; data: Uint8Array; deflate?: boolean }>,
	zip64: boolean,
): Uint8Array {
	const parts: Uint8Array[] = [];
	const central: Uint8Array[] = [];
	let offset = 0;
	const push = (b: Uint8Array) => {
		parts.push(b);
		offset += b.length;
	};
	for (const f of files) {
		const name = encodeUtf8(f.name);
		const body = f.deflate ? deflateSync(f.data) : f.data;
		const method = f.deflate ? 8 : 0;
		const local = new Uint8Array(30 + name.length);
		const lv = new DataView(local.buffer);
		lv.setUint32(0, 0x04034b50, true);
		lv.setUint16(4, 45, true);
		lv.setUint16(6, 0x800, true);
		lv.setUint16(8, method, true);
		lv.setUint32(18, body.length, true);
		lv.setUint32(22, f.data.length, true);
		lv.setUint16(26, name.length, true);
		local.set(name, 30);
		const localOffset = offset;
		push(local);
		push(body);

		const extra = zip64 ? new Uint8Array(4 + 24) : new Uint8Array(0);
		if (zip64) {
			const ev = new DataView(extra.buffer);
			ev.setUint16(0, 0x0001, true);
			ev.setUint16(2, 24, true);
			ev.setBigUint64(4, BigInt(f.data.length), true);
			ev.setBigUint64(12, BigInt(body.length), true);
			ev.setBigUint64(20, BigInt(localOffset), true);
		}
		const cd = new Uint8Array(46 + name.length + extra.length);
		const cv = new DataView(cd.buffer);
		cv.setUint32(0, 0x02014b50, true);
		cv.setUint16(4, 45, true);
		cv.setUint16(6, 45, true);
		cv.setUint16(8, 0x800, true);
		cv.setUint16(10, method, true);
		cv.setUint32(20, zip64 ? 0xffffffff : body.length, true);
		cv.setUint32(24, zip64 ? 0xffffffff : f.data.length, true);
		cv.setUint16(28, name.length, true);
		cv.setUint16(30, extra.length, true);
		cv.setUint32(42, zip64 ? 0xffffffff : localOffset, true);
		cd.set(name, 46);
		cd.set(extra, 46 + name.length);
		central.push(cd);
	}
	const cdOffset = offset;
	for (const c of central) push(c);
	const cdSize = offset - cdOffset;
	if (zip64) {
		const rec = new Uint8Array(56);
		const rv = new DataView(rec.buffer);
		rv.setUint32(0, 0x06064b50, true);
		rv.setBigUint64(4, 44n, true);
		rv.setBigUint64(24, BigInt(files.length), true);
		rv.setBigUint64(32, BigInt(files.length), true);
		rv.setBigUint64(40, BigInt(cdSize), true);
		rv.setBigUint64(48, BigInt(cdOffset), true);
		const recOffset = offset;
		push(rec);
		const loc = new Uint8Array(20);
		const locv = new DataView(loc.buffer);
		locv.setUint32(0, 0x07064b50, true);
		locv.setBigUint64(8, BigInt(recOffset), true);
		locv.setUint32(16, 1, true);
		push(loc);
	}
	const eocd = new Uint8Array(22);
	const ev = new DataView(eocd.buffer);
	ev.setUint32(0, 0x06054b50, true);
	ev.setUint16(8, zip64 ? 0xffff : files.length, true);
	ev.setUint16(10, zip64 ? 0xffff : files.length, true);
	ev.setUint32(12, zip64 ? 0xffffffff : cdSize, true);
	ev.setUint32(16, zip64 ? 0xffffffff : cdOffset, true);
	push(eocd);
	const out = new Uint8Array(offset);
	let at = 0;
	for (const p of parts) {
		out.set(p, at);
		at += p.length;
	}
	return out;
}

const HISTORY = encodeUtf8(
	JSON.stringify([
		{ title: "Vous avez regardé X", time: "2024-01-01T00:00:00Z" },
	]),
);
const CSV = encodeUtf8("Video ID,Time Added\nabc,2024-01-01\n");

describe("zip reader", () => {
	it("lists and extracts entries of an fflate-written archive", async () => {
		const bytes = zipSync({
			"Takeout/YouTube and YouTube Music/history/watch-history.json": HISTORY,
			"Takeout/YouTube and YouTube Music/history/search-history.json": CSV,
			"Takeout/YouTube and YouTube Music/playlists/Liked music.csv": [
				CSV,
				{ level: 0 },
			],
		});
		const { source } = memorySource(bytes);
		const entries = await listZipEntries(source);
		expect(entries.map((e) => e.name).sort()).toEqual([
			"Takeout/YouTube and YouTube Music/history/search-history.json",
			"Takeout/YouTube and YouTube Music/history/watch-history.json",
			"Takeout/YouTube and YouTube Music/playlists/Liked music.csv",
		]);
		const picked = takeoutEntries(entries);
		expect(picked.map((p) => p.role).sort()).toEqual([
			"playlist",
			"watch-history",
		]);
		for (const { entry, role } of picked) {
			const data = await readZipEntryBytes(source, entry);
			expect(data).toEqual(role === "playlist" ? CSV : HISTORY);
		}
	});

	it("reads Zip64 archives (stored and deflated entries)", async () => {
		const big = encodeUtf8("x".repeat(70_000));
		const bytes = buildZip(
			[
				{
					name: "Takeout/a/history/watch-history.json",
					data: HISTORY,
					deflate: true,
				},
				{ name: "Takeout/a/history/watch-history-2.json", data: big },
				{ name: "Takeout/a/playlists/", data: new Uint8Array(0) },
			],
			true,
		);
		const { source } = memorySource(bytes);
		const entries = await listZipEntries(source);
		expect(entries).toHaveLength(3);
		expect(entries[2]?.isDirectory).toBe(true);
		expect(await readZipEntryBytes(source, entries[0] as never)).toEqual(
			HISTORY,
		);
		expect(await readZipEntryBytes(source, entries[1] as never)).toEqual(big);
	});

	it("streams a large deflated entry in chunks without reading the rest", async () => {
		const rows = Array.from({ length: 40_000 }, (_, i) => ({
			title: `Vous avez regardé Track ${i} 夜曲`,
			time: new Date(Date.UTC(2024, 0, 1) + i * 60_000).toISOString(),
		}));
		const json = encodeUtf8(JSON.stringify(rows));
		const noise = Uint8Array.from(
			{ length: 300_000 },
			(_, i) => (i * 7919) % 251,
		);
		const bytes = zipSync({
			"Takeout/Other/noise.bin": [noise, { level: 0 }],
			"Takeout/YouTube/history/watch-history.json": json,
		});
		const { source, stats } = memorySource(bytes);
		const entries = await listZipEntries(source);
		const entry = takeoutEntries(entries)[0]?.entry;
		if (!entry) throw new Error("history entry not found");
		stats.bytesRead = 0;
		const pieces: Uint8Array[] = [];
		await readZipEntry(
			source,
			entry,
			async (b) => {
				pieces.push(b.slice());
			},
			{ chunkSize: 4096 },
		);
		expect(pieces.length).toBeGreaterThan(5);
		const total = pieces.reduce((n, p) => n + p.length, 0);
		const joined = new Uint8Array(total);
		let at = 0;
		for (const p of pieces) {
			joined.set(p, at);
			at += p.length;
		}
		expect(decodeUtf8(joined)).toBe(decodeUtf8(json));
		// Only the entry's compressed bytes plus its header were read.
		expect(stats.bytesRead).toBeLessThan(entry.compressedSize + 200);
	});

	it("matches Takeout entry names", () => {
		expect(
			takeoutEntryRole(
				"Takeout/YouTube et YouTube Music/historique/watch-history.json",
			),
		).toBe("watch-history");
		expect(
			takeoutEntryRole("Takeout/YouTube/history/watch-history(1).json"),
		).toBe("watch-history");
		expect(takeoutEntryRole("Takeout/YouTube/playlists/Liked music.csv")).toBe(
			"playlist",
		);
		expect(
			takeoutEntryRole("Takeout/YouTube/history/search-history.json"),
		).toBeNull();
		expect(takeoutEntryRole("watch-history.json")).toBeNull();
		expect(
			takeoutEntryRole("Takeout/YouTube/subscriptions/subscriptions.csv"),
		).toBeNull();
	});

	it("decodes an entry fed in pieces from its data range", async () => {
		const big = encodeUtf8("watch ".repeat(40_000));
		const bytes = zipSync({
			"Takeout/a/watch-history.json": big,
			"Takeout/a/stored.json": [HISTORY, { level: 0 }],
		});
		const { source } = memorySource(bytes);
		for (const entry of await listZipEntries(source)) {
			const { start, end } = await zipEntryDataRange(source, entry);
			expect(end - start).toBe(entry.compressedSize);
			const decoder = createEntryDecoder(entry);
			const out: Uint8Array[] = [];
			for (let at = start; at < end; at += 1000) {
				const piece = await source.read(at, Math.min(1000, end - at));
				out.push(...decoder.push(piece, at + 1000 >= end));
			}
			const joined = new Uint8Array(out.reduce((n, p) => n + p.length, 0));
			let n = 0;
			for (const p of out) {
				joined.set(p, n);
				n += p.length;
			}
			expect(joined).toEqual(entry.method === 0 ? HISTORY : big);
		}
	});

	it("rejects files that are not zips", async () => {
		const { source } = memorySource(encodeUtf8("[1, 2, 3] not a zip at all"));
		await expect(listZipEntries(source)).rejects.toBeInstanceOf(ZipError);
	});
});
