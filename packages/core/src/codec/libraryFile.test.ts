import { strToU8, unzipSync, zipSync } from "fflate";
import { describe, expect, it } from "vitest";

import { syntheticStreams } from "../fixtures/synthetic";
import type { ArtistOrigin, DatasetMeta, LikedTrack } from "../model/types";
import type { ByteSource } from "../ports";
import { decodeUtf8 } from "../text/utf8";
import { decodePack, encodePack } from "./datasetPack";
import {
	decodeLibraryFile,
	describeLibrary,
	encodeLibraryFile,
	LIBRARY_FILE_VERSION,
	LIBRARY_MANIFEST,
	LIBRARY_PACK,
	LibraryFileError,
	libraryFileName,
	libraryProvenance,
	librarySignature,
	mergeOrigins,
	probeLibraryFile,
} from "./libraryFile";

function source(bytes: Uint8Array): ByteSource {
	return {
		size: bytes.length,
		read: async (offset, length) => bytes.slice(offset, offset + length),
	};
}

const META: DatasetMeta = {
	key: "dataset",
	schemaVersion: 1,
	importedAt: 1_765_000_000_000,
	fileCount: 2,
	rowCount: 500,
	musicCount: 320,
	youtubeCount: 180,
	droppedCount: 7,
	duplicateCount: 3,
	unattributedMusic: 9,
	minTs: 1,
	maxTs: 2,
	prefixesSeen: ["Vous avez regardé ", "Watched "],
};

const LIKES: LikedTrack[] = [
	{
		id: "abc",
		videoId: "abc",
		title: "Texas Sun",
		channel: "Khruangbin - Topic",
		addedAt: "2024-01-02",
		sourceFile: "Liked music.csv",
	},
	{
		id: "f00",
		videoId: null,
		title: "夜曲 🎵",
		channel: null,
		addedAt: null,
		sourceFile: "x.json",
	},
];

function origin(
	key: string,
	resolvedAt: number,
	place = "Houston",
): ArtistOrigin {
	return {
		artistKey: key,
		artistName: key,
		mbid: null,
		resolvedName: key,
		precision: "city",
		placeName: place,
		subdivisionName: "Texas",
		countryName: "United States",
		countryCode: "US",
		lat: 29.76,
		lng: -95.36,
		resolvedAt,
	};
}

const ORIGINS = [origin("khruangbin", 10), origin("björk", 20, "Reykjavík")];
const APP = { platform: "web" as const, version: "0.1.0" };

function build(records = syntheticStreams(500, 7)) {
	const pack = encodePack(records);
	const bytes = encodeLibraryFile({
		pack,
		meta: META,
		likes: LIKES,
		origins: ORIGINS,
		createdAt: Date.UTC(2026, 11, 11, 9),
		app: APP,
	});
	return { records, pack, bytes };
}

describe("library file", () => {
	it("round-trips streams, likes, origins and meta", () => {
		const { records, bytes } = build();
		const out = decodeLibraryFile(bytes);
		expect(decodePack(out.pack)).toEqual(records);
		expect(out.likes).toEqual(LIKES);
		expect(out.origins).toEqual(ORIGINS);
		expect(out.manifest.meta).toEqual(META);
		expect(out.manifest.version).toBe(LIBRARY_FILE_VERSION);
		expect(out.manifest.counts).toEqual({
			streams: 500,
			likes: 2,
			origins: 2,
		});
		expect(out.manifest.app).toEqual(APP);
	});

	it("round-trips an empty library", () => {
		const bytes = encodeLibraryFile({
			pack: encodePack([]),
			meta: null,
			likes: [],
			origins: [],
			createdAt: 0,
			app: { platform: "android", version: "0.1.0" },
		});
		const out = decodeLibraryFile(bytes);
		expect(decodePack(out.pack)).toEqual([]);
		expect(out.manifest.meta).toBeNull();
		expect(out.manifest.counts.streams).toBe(0);
	});

	it("is deterministic and compresses the pack", () => {
		const a = build();
		const b = build(a.records);
		expect(b.bytes).toEqual(a.bytes);
		expect(a.bytes.length).toBeLessThan(a.pack.length);
	});

	it("is a plain zip with the manifest first", () => {
		const { bytes } = build();
		const names = Object.keys(unzipSync(bytes));
		expect(names[0]).toBe(LIBRARY_MANIFEST);
		expect(names).toContain(LIBRARY_PACK);
	});

	it("rejects a tampered entry by checksum", () => {
		const { bytes } = build();
		const files = unzipSync(bytes);
		const pack = (files[LIBRARY_PACK] as Uint8Array).slice();
		pack[pack.length - 1] = (pack[pack.length - 1] as number) ^ 1;
		const tampered = zipSync({ ...files, [LIBRARY_PACK]: pack });
		expect(() => decodeLibraryFile(tampered)).toThrow(/checksum/);
	});

	it("refuses a newer format with an update message", () => {
		const { bytes } = build();
		const files = unzipSync(bytes);
		const manifest = JSON.parse(
			decodeUtf8(files[LIBRARY_MANIFEST] as Uint8Array),
		);
		manifest.version = LIBRARY_FILE_VERSION + 1;
		const newer = zipSync({
			...files,
			[LIBRARY_MANIFEST]: strToU8(JSON.stringify(manifest)),
		});
		expect(() => decodeLibraryFile(newer)).toThrow(/Update Musalytics/);
	});

	it("rejects files that are not library files", () => {
		expect(() => decodeLibraryFile(strToU8("[]"))).toThrow(LibraryFileError);
		const takeout = zipSync({ "Takeout/a.json": strToU8("[]") });
		expect(() => decodeLibraryFile(takeout)).toThrow(/Not a Musalytics/);
	});

	it("probes the manifest from the central directory only", async () => {
		const { bytes } = build();
		const manifest = await probeLibraryFile(source(bytes));
		if (!manifest) throw new Error("expected a manifest");
		expect(manifest.counts.streams).toBe(500);
		expect(describeLibrary(manifest)).toBe(
			"Musalytics library - 500 streams, 2 liked tracks, 2 artist origins (exported 2026-12-11 from the website).",
		);
		expect(librarySignature(manifest)).toMatch(/^library:[0-9a-f]{40}$/);
		expect(await probeLibraryFile(source(strToU8("[{}]")))).toBeNull();
		expect(
			await probeLibraryFile(
				source(zipSync({ "Takeout/watch-history.json": strToU8("[]") })),
			),
		).toBeNull();
	});

	it("carries the exporting library's provenance", () => {
		const { bytes } = build();
		const { manifest } = decodeLibraryFile(bytes);
		expect(libraryProvenance(manifest)).toEqual({
			fileCount: 2,
			droppedCount: 7,
			duplicateCount: 3,
			prefixesSeen: ["Vous avez regardé ", "Watched "],
		});
	});

	it("names the file by its UTC date", () => {
		expect(libraryFileName(Date.UTC(2026, 0, 5, 23, 59))).toBe(
			"musalytics-library-2026-01-05.zip",
		);
	});
});

describe("mergeOrigins", () => {
	it("keeps the most recently resolved row per artist", () => {
		const merged = mergeOrigins(
			[origin("a", 10, "old"), origin("b", 50, "keep")],
			[origin("a", 20, "new"), origin("b", 40, "stale"), origin("c", 1)],
		);
		const byKey = Object.fromEntries(merged.map((o) => [o.artistKey, o]));
		expect(byKey.a?.placeName).toBe("new");
		expect(byKey.b?.placeName).toBe("keep");
		expect(byKey.c).toBeDefined();
		expect(merged).toHaveLength(3);
	});
});
