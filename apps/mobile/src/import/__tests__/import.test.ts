/**
 * The import pipeline end to end, without a device: the store, the sources
 * and the pump on the RN side, the real engine on the "worker" (called
 * directly), in-memory files. Fixtures are the small ones the Playwright
 * import specs use, so the numbers match the web smoke test.
 */

import { mergeOrigins } from "@musalytics/core/codec/libraryFile";
import { sha1HexNoble } from "@musalytics/core/hash/sha1";
import { signatureOf } from "@musalytics/core/ingestion/detect";
import { normalizeBatch } from "@musalytics/core/ingestion/normalize";
import type {
	ArtistOrigin,
	DatasetMeta,
	LikedTrack,
} from "@musalytics/core/model/types";
import { encodeUtf8 } from "@musalytics/core/text/utf8";
import { zipSync } from "fflate";

import type { EncodedPack } from "@/engine/worker/engineCore";
import { engineCall } from "@/engine/worker/engineCore";

import { memoryByteSource, pumpRange } from "../pump";
import { classifySource, type ImportDeps, type PickedFile } from "../sources";
import { createImportStore, IMPORT_MODE_KEY, type ImportEnv } from "../store";

// Node built-ins, typed here: the app's tsconfig has no Node types.
declare const require: (id: string) => unknown;
declare const __dirname: string;
const { readFileSync } = require("node:fs") as {
	readFileSync(path: string): Uint8Array;
};
const { join } = require("node:path") as {
	join(...parts: string[]): string;
};

const FIXTURES = join(
	__dirname,
	"../../../../../packages/core/src/test/fixtures",
);
const read = (name: string) =>
	new Uint8Array(readFileSync(join(FIXTURES, name)));

const FIXTURE = read("takeout-fixture.json");
const SECOND = read("takeout-fixture-second-export.json");
const SEARCH = read("search-history-fixture.json");
const LIKED = read("liked-music-fixture.csv");

/** In-memory "device": files by URI, and the engine called synchronously. */
function harness(options: { confirm?: boolean } = {}) {
	const files = new Map<string, Uint8Array>();
	const prefs = new Map<string, string>();
	const log = { snapshots: [] as string[], feedback: [] as string[] };
	let meta: DatasetMeta | null = null;
	let pack: ArrayBuffer | null = null;
	let likesNow: LikedTrack[] = [];
	let origins: ArtistOrigin[] = [];
	let generation = 0;
	engineCall({ op: "loadRows", rows: [], generation: 0 });
	engineCall({ op: "setLikes", likes: [], generation: 0 });

	const deps: ImportDeps = {
		call: async <T>(c: Parameters<typeof engineCall>[0]) =>
			// Round-trip through structuredClone, like a runtime hop.
			structuredClone(engineCall(c)) as T,
		open: (uri) => {
			const bytes = files.get(uri);
			if (!bytes) throw new Error(`no file ${uri}`);
			return { ...memoryByteSource(bytes), close: () => {} };
		},
	};
	const env: ImportEnv = {
		deps,
		currentMeta: () => meta,
		commit: async (
			p: EncodedPack,
			m,
			likes: LikedTrack[] | null,
			incoming: ArtistOrigin[] | null,
		) => {
			generation += 1;
			engineCall({ op: "adoptPending", generation });
			if (likes) {
				engineCall({ op: "setLikes", likes, generation });
				likesNow = likes;
			}
			meta = m;
			pack = p.bytes;
			const before = origins;
			origins = mergeOrigins(origins, incoming ?? []);
			return origins.filter((o) => !before.includes(o)).length;
		},
		snapshot: async (name) => {
			log.snapshots.push(name);
		},
		confirmReplace: async () => options.confirm ?? true,
		getPref: async (k) => prefs.get(k) ?? null,
		setPref: (k, v) => prefs.set(k, v),
		feedback: (kind) => log.feedback.push(kind),
		now: () => 1_700_000_000_000,
	};
	const store = createImportStore(env);
	let n = 0;
	const put = (name: string, bytes: Uint8Array): PickedFile => {
		n += 1;
		const uri = `content://test/${n}/${name}`;
		files.set(uri, bytes);
		return { uri, name, size: bytes.length, lastModified: n };
	};
	return {
		store,
		put,
		prefs,
		log,
		meta: () => meta,
		origins: () => origins,
		setOrigins: (rows: ArtistOrigin[]) => {
			origins = rows;
		},
		/** The library export file of what is committed (Library > Export). */
		exportLibrary: () =>
			new Uint8Array(
				(
					engineCall({
						op: "libraryEncode",
						pack,
						meta,
						likes: likesNow,
						origins,
						createdAt: Date.UTC(2026, 11, 11),
						app: { platform: "android", version: "0.1.0" },
					}) as { bytes: ArrayBuffer }
				).bytes,
			),
		stats: () =>
			engineCall({ op: "stats" }) as { rowCount: number; likes: number },
	};
}

describe("pumpRange", () => {
	it("reads the range in order, never more than one chunk ahead", async () => {
		const bytes = encodeUtf8("abcdefghij".repeat(100));
		let inFlight = 0;
		let maxInFlight = 0;
		const source = {
			size: bytes.length,
			read: async (offset: number, length: number) => {
				inFlight += 1;
				maxInFlight = Math.max(maxInFlight, inFlight);
				await Promise.resolve();
				inFlight -= 1;
				return bytes.slice(offset, offset + length);
			},
		};
		const out: number[] = [];
		let finals = 0;
		await pumpRange(
			source,
			10,
			1000,
			async (chunk, final) => {
				out.push(...chunk);
				if (final) finals += 1;
				return true;
			},
			64,
		);
		expect(Uint8Array.from(out)).toEqual(bytes.slice(10, 1000));
		expect(finals).toBe(1);
		expect(maxInFlight).toBe(1);
	});

	it("stops when the consumer says so", async () => {
		const source = memoryByteSource(new Uint8Array(1000));
		let calls = 0;
		await pumpRange(
			source,
			0,
			1000,
			async () => {
				calls += 1;
				return calls < 2;
			},
			100,
		);
		expect(calls).toBe(2);
	});
});

describe("preflight classification on the worker", () => {
	it("gives the web verdict and the web content signature", async () => {
		const h = harness();
		const big = encodeUtf8(
			`[${Array.from({ length: 3000 }, (_, i) => JSON.stringify({ header: "YouTube", title: `Vous avez regardé video ${i}`, titleUrl: `https://www.youtube.com/watch?v=v${i}`, time: "2024-01-01T00:00:00.000Z" })).join(",")}]`,
		);
		for (const bytes of [FIXTURE, big]) {
			const file = h.put("watch-history.json", bytes);
			const verdict = await classifySource(
				{
					call: async (c) => engineCall(c) as never,
					open: () => ({ ...memoryByteSource(bytes), close: () => {} }),
				},
				{ kind: "file", uri: file.uri, name: file.name, size: bytes.length },
			);
			expect(verdict.role).toBe("watch-history");
			expect(verdict.signature).toBe(
				await signatureOf(memoryByteSource(bytes), sha1HexNoble),
			);
		}
	});
});

describe("import store", () => {
	it("stages, imports and reports like the web (9 kept of 12)", async () => {
		const h = harness();
		await h.store.getState().stage([h.put("takeout-fixture.json", FIXTURE)]);
		const [row] = h.store.getState().rows;
		expect(row?.verdict?.role).toBe("watch-history");
		await h.store.getState().importStaged();
		const { result, error, rows } = h.store.getState();
		expect(error).toBeNull();
		expect(rows).toEqual([]);
		expect(result?.summary).toMatchObject({
			rowCount: 9,
			insertedCount: 9,
			overlapCount: 0,
			replaced: false,
			fileCount: 1,
		});
		expect(result?.verdicts[0]?.reason).toBe(
			"Watch history - 9 of 12 rows kept.",
		);
		expect(h.stats().rowCount).toBe(9);
		expect(h.log.feedback).toEqual(["success"]);

		// Same ids as the web path (core normalizeBatch over crypto-equal SHA-1).
		const webRows = await normalizeBatch(
			JSON.parse(new TextDecoder().decode(FIXTURE)),
			new Set(),
			{
				prefixesSeen: [],
				droppedCount: 0,
				droppedSearch: 0,
				droppedBadTime: 0,
			},
			sha1HexNoble,
		);
		expect(h.meta()?.rowCount).toBe(webRows.length);
		expect(h.meta()?.duplicateCount).toBe(1);
		expect(h.meta()?.droppedCount).toBe(2);
	});

	it("add keeps the earlier export, re-import changes nothing, replace discards", async () => {
		const h = harness();
		await h.store.getState().stage([h.put("takeout-fixture.json", FIXTURE)]);
		await h.store.getState().importStaged();
		await h.store.getState().stage([h.put("second.json", SECOND)]);
		await h.store.getState().importStaged();
		expect(h.meta()?.rowCount).toBe(11);

		// Re-importing the same export in add mode changes nothing.
		const before = h.meta();
		await h.store.getState().stage([h.put("again.json", FIXTURE)]);
		await h.store.getState().importStaged();
		expect(h.store.getState().result?.summary).toMatchObject({
			insertedCount: 0,
			overlapCount: 9,
			rowCount: 11,
		});
		expect(h.meta()?.musicCount).toBe(before?.musicCount);

		// Replace: remembered, snapshot first, then confirm.
		h.store.getState().setMode("replace");
		expect(h.prefs.get(IMPORT_MODE_KEY)).toBe("replace");
		await h.store.getState().stage([h.put("second-again.json", SECOND)]);
		await h.store.getState().importStaged();
		expect(h.log.snapshots).toHaveLength(1);
		expect(h.meta()?.rowCount).toBe(2);
		expect(h.store.getState().result?.summary.replaced).toBe(true);
	});

	it("backing out of the replace confirm writes nothing", async () => {
		const h = harness({ confirm: false });
		await h.store.getState().stage([h.put("a.json", FIXTURE)]);
		await h.store.getState().importStaged();
		h.store.getState().setMode("replace");
		await h.store.getState().stage([h.put("b.json", SECOND)]);
		await h.store.getState().importStaged();
		expect(h.meta()?.rowCount).toBe(9);
		// The batch stays staged, so the user can switch back to Add.
		expect(h.store.getState().rows).toHaveLength(1);
	});

	it("remembers the mode across stores", async () => {
		const h = harness();
		h.prefs.set(IMPORT_MODE_KEY, "replace");
		await h.store.getState().init();
		expect(h.store.getState().mode).toBe("replace");
	});

	it("collapses identical bytes and numbers same-named exports", async () => {
		const h = harness();
		await h.store
			.getState()
			.stage([
				h.put("watch-history.json", FIXTURE),
				h.put("watch-history.json", FIXTURE),
			]);
		expect(h.store.getState().rows.map((r) => r.label)).toEqual([
			"watch-history.json",
		]);
		expect(h.store.getState().notice).toBe(
			"Ignored 1 identical file already in this batch: watch-history.json.",
		);
		await h.store
			.getState()
			.stage([
				h.put("watch-history.json", SECOND),
				h.put("watch-history.json", SEARCH),
			]);
		const { rows } = h.store.getState();
		expect(rows.map((r) => r.label)).toEqual([
			"watch-history.json",
			"watch-history-2.json",
			"watch-history-3.json",
		]);
		expect(rows[2]?.verdict?.role).toBe("unknown");
		// Removing the first renumbers the rest.
		h.store.getState().remove(rows[0]?.key ?? "");
		expect(h.store.getState().rows.map((r) => r.label)).toEqual([
			"watch-history.json",
			"watch-history-2.json",
		]);
	});

	it("a picked file cannot be staged twice, until it is removed", async () => {
		const h = harness();
		const file = h.put("takeout-fixture.json", FIXTURE);
		await h.store.getState().stage([file]);
		await h.store.getState().stage([file]);
		expect(h.store.getState().notice).toBe(
			"Those files are already in this batch.",
		);
		h.store.getState().remove(h.store.getState().rows[0]?.key ?? "");
		await h.store.getState().stage([file]);
		expect(h.store.getState().rows).toHaveLength(1);
	});

	it("skips search history and routes a playlist CSV to likes", async () => {
		const h = harness();
		await h.store
			.getState()
			.stage([
				h.put("takeout-fixture.json", FIXTURE),
				h.put("search-history-fixture.json", SEARCH),
				h.put("liked-music-fixture.csv", LIKED),
			]);
		expect(h.store.getState().rows.map((r) => r.verdict?.role)).toEqual([
			"watch-history",
			"unknown",
			"playlist",
		]);
		await h.store.getState().importStaged();
		const { result } = h.store.getState();
		expect(result?.summary).toMatchObject({
			rowCount: 9,
			likesWritten: 2,
			fileCount: 2,
		});
		expect(result?.verdicts.map((v) => v.reason)).toContain(
			"Playlist - 2 liked tracks found.",
		);
		expect(h.stats().likes).toBe(2);
	});

	it("refuses a batch with no history rows (zero-row guard)", async () => {
		const h = harness();
		await h.store.getState().stage([h.put("search.json", SEARCH)]);
		await h.store.getState().importStaged();
		expect(h.store.getState().error).toMatch(
			/^No watch-history rows found\. Nothing was imported\.\nsearch\.json: /,
		);
		expect(h.meta()).toBeNull();
		expect(h.log.feedback).toEqual(["warning"]);
	});

	it("imports a Takeout zip in one step, likes included", async () => {
		const h = harness();
		const zip = zipSync({
			"Takeout/YouTube and YouTube Music/history/watch-history.json": FIXTURE,
			"Takeout/YouTube and YouTube Music/history/search-history.json": SEARCH,
			"Takeout/YouTube and YouTube Music/playlists/Liked music.csv": [
				LIKED,
				{ level: 0 },
			],
			"Takeout/archive_browser.html": encodeUtf8("<html></html>"),
		});
		await h.store.getState().stage([h.put("takeout-001.zip", zip)]);
		const rows = h.store.getState().rows;
		expect(rows.map((r) => [r.label, r.archiveName, r.verdict?.role])).toEqual([
			["watch-history.json", "takeout-001.zip", "watch-history"],
			["Liked music.csv", "takeout-001.zip", "playlist"],
		]);
		// A small entry has the same signature as the loose file.
		expect(rows[0]?.signature).toBe(
			await signatureOf(memoryByteSource(FIXTURE), sha1HexNoble),
		);
		await h.store.getState().importStaged();
		expect(h.store.getState().result?.summary).toMatchObject({
			rowCount: 9,
			likesWritten: 2,
		});
	});

	it("streams a large deflated zip entry through the worker", async () => {
		const h = harness();
		const entries = Array.from({ length: 6000 }, (_, i) =>
			JSON.stringify({
				header: i % 2 ? "YouTube Music" : "YouTube",
				title: `Vous avez regardé Artist ${i % 40} - Song ${i}`,
				titleUrl: `https://music.youtube.com/watch?v=id${i}`,
				subtitles: [{ name: `Artist ${i % 40} - Topic`, url: "u" }],
				time: new Date(1_600_000_000_000 + i * 60_000).toISOString(),
			}),
		);
		const json = encodeUtf8(`[${entries.join(",\n")}]`);
		const zip = zipSync({ "Takeout/YouTube/history/watch-history.json": json });
		await h.store.getState().stage([h.put("big.zip", zip)]);
		await h.store.getState().importStaged();
		expect(h.store.getState().error).toBeNull();
		expect(h.meta()?.rowCount).toBe(6000);
	});

	it("a zip with nothing to import is one skipped row", async () => {
		const h = harness();
		const zip = zipSync({ "Takeout/notes.txt": encodeUtf8("hi") });
		await h.store.getState().stage([h.put("other.zip", zip)]);
		const [row] = h.store.getState().rows;
		expect(row?.verdict?.role).toBe("unknown");
		expect(row?.label).toBe("other.zip");
	});

	it("loads the example as a replace", async () => {
		const h = harness();
		await h.store.getState().stage([h.put("a.json", FIXTURE)]);
		await h.store.getState().importStaged();
		await h.store.getState().importExample(SECOND);
		expect(h.log.snapshots).toHaveLength(1);
		expect(h.meta()?.rowCount).toBe(2);
	});

	it("reports progress with the web phases", async () => {
		const h = harness();
		const seen: string[] = [];
		const unsub = h.store.subscribe((s) => {
			if (s.progress) seen.push(s.progress.phase);
		});
		await h.store.getState().stage([h.put("a.json", FIXTURE)]);
		await h.store.getState().importStaged();
		unsub();
		expect(seen[0]).toBe("read");
		expect(seen).toContain("normalize");
		expect(seen.at(-1)).toBe("persist");
	});

	it("moves a library through its export file: replace reproduces it, add changes nothing", async () => {
		const a = harness();
		await a.store
			.getState()
			.stage([a.put("a.json", FIXTURE), a.put("liked.csv", LIKED)]);
		await a.store.getState().importStaged();
		a.setOrigins([origin("future", 10, "Atlanta")]);
		const file = a.exportLibrary();

		// Another phone, already holding the second export: Replace.
		const b = harness();
		await b.store.getState().stage([b.put("second.json", SECOND)]);
		await b.store.getState().importStaged();
		b.setOrigins([origin("future", 99, "Fresher")]);
		b.store.getState().setMode("replace");
		await b.store
			.getState()
			.stage([b.put("musalytics-library-2026-12-11.zip", file)]);
		const [row] = b.store.getState().rows;
		expect(row?.verdict?.role).toBe("library");
		expect(row?.verdict?.reason).toBe(
			"Musalytics library - 9 streams, 2 liked tracks, 1 artist origins (exported 2026-12-11 from Android).",
		);
		await b.store.getState().importStaged();
		expect(b.store.getState().error).toBeNull();
		expect(b.log.snapshots).toHaveLength(1);
		const { importedAt: _a, ...want } = a.meta() as DatasetMeta;
		const { importedAt: _b, ...got } = b.meta() as DatasetMeta;
		expect(got).toEqual(want);
		expect(b.stats()).toMatchObject({ rowCount: 9, likes: 2 });
		// The phone's own fresher lookup is kept.
		expect(b.origins()[0]?.placeName).toBe("Fresher");
		expect(b.store.getState().result?.summary).toMatchObject({
			replaced: true,
			rowCount: 9,
			originsWritten: 0,
		});

		// Add mode: the same library again changes nothing.
		b.store.getState().setMode("add");
		await b.store.getState().stage([b.put("again.zip", file)]);
		await b.store.getState().importStaged();
		expect(b.store.getState().result?.summary).toMatchObject({
			insertedCount: 0,
			overlapCount: 9,
			rowCount: 9,
		});

		// A fresh phone gets the origins too.
		const c = harness();
		await c.store.getState().stage([c.put("lib.zip", file)]);
		await c.store.getState().importStaged();
		expect(c.origins().map((o) => o.placeName)).toEqual(["Atlanta"]);
		expect(c.store.getState().result?.summary.originsWritten).toBe(1);
	});

	it("a damaged library file is a skipped row", async () => {
		const h = harness();
		await h.store.getState().stage([h.put("a.json", FIXTURE)]);
		await h.store.getState().importStaged();
		const file = h.exportLibrary().slice();
		file[200] = (file[200] as number) ^ 0xff;
		const fresh = harness();
		await fresh.store.getState().stage([fresh.put("bad.zip", file)]);
		await fresh.store.getState().importStaged();
		expect(fresh.store.getState().error).toMatch(/No watch-history rows/);
		expect(fresh.meta()).toBeNull();
	});
});

function origin(key: string, resolvedAt: number, place: string): ArtistOrigin {
	return {
		artistKey: key,
		artistName: key,
		mbid: null,
		resolvedName: key,
		precision: "city",
		placeName: place,
		subdivisionName: null,
		countryName: "United States",
		countryCode: "US",
		lat: 33.7,
		lng: -84.4,
		resolvedAt,
	};
}
