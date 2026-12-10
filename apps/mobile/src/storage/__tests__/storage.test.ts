import {
	DATASET_SCHEMA_VERSION,
	type DatasetMeta,
} from "@musalytics/core/model/types";
import { sha1 } from "@noble/hashes/legacy.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import { memoryDb, memoryFiles } from "@/test/memoryDb";
import {
	commitDataset,
	type ManifestRow,
	planRecovery,
	readDatasetMeta,
	readManifest,
	validateOnStartup,
} from "../commit";
import { STREAMS, STREAMS_PREV, STREAMS_TMP, snapshotPack } from "../packFiles";
import { loadSqlitePrefs } from "../prefs";
import {
	MIGRATIONS,
	migrate,
	SCHEMA_VERSION,
	SchemaTooNewError,
} from "../schema";
import { listSnapshots, saveSnapshot } from "../snapshots";

function meta(rowCount: number): DatasetMeta {
	return {
		key: "dataset",
		schemaVersion: DATASET_SCHEMA_VERSION,
		importedAt: 1,
		fileCount: 1,
		rowCount,
		musicCount: rowCount,
		youtubeCount: 0,
		droppedCount: 0,
		duplicateCount: 0,
		unattributedMusic: 0,
		minTs: 0,
		maxTs: 0,
		prefixesSeen: [],
	};
}

function pack(fill: number, rowCount = fill) {
	const bytes = new Uint8Array(64).fill(fill);
	return { bytes, sha1: bytesToHex(sha1(bytes)), rowCount };
}

async function setup() {
	const db = memoryDb();
	await migrate(db);
	const files = memoryFiles();
	return { db, files, deps: { db, files, now: () => 1000 } };
}

describe("schema", () => {
	it("migrates an empty database to the current version, once", async () => {
		const db = memoryDb();
		expect(await migrate(db)).toBe(0);
		expect(await migrate(db)).toBe(SCHEMA_VERSION);
		const v = await db.getFirstAsync<{ user_version: number }>(
			"PRAGMA user_version",
			[],
		);
		expect(v?.user_version).toBe(MIGRATIONS.length);
		const tables = await db.getAllAsync<{ name: string }>(
			"SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name",
			[],
		);
		expect(tables.map((t) => t.name)).toEqual([
			"artist_origins",
			"likes",
			"meta",
			"pack_manifest",
			"settings",
			"snapshots",
		]);
	});

	it("refuses a database from a newer build", async () => {
		const db = memoryDb();
		await db.execAsync(`PRAGMA user_version = ${SCHEMA_VERSION + 1}`);
		await expect(migrate(db)).rejects.toBeInstanceOf(SchemaTooNewError);
	});
});

describe("prefs on the settings table", () => {
	it("reads, writes, deletes and survives a reload", async () => {
		const { db } = await setup();
		const prefs = await loadSqlitePrefs(db);
		expect(prefs.get("importMode")).toBeNull();
		prefs.set("importMode", "add");
		prefs.set("originLookup", "off");
		prefs.set("importMode", "replace");
		expect(prefs.get("importMode")).toBe("replace");
		prefs.set("originLookup", null);
		await prefs.flush();
		const again = await loadSqlitePrefs(db);
		expect(again.get("importMode")).toBe("replace");
		expect(again.get("originLookup")).toBeNull();
	});
});

describe("commit protocol", () => {
	it("commits pack, manifest, meta and likes together, then rotates", async () => {
		const { db, files, deps } = await setup();
		const g1 = await commitDataset(deps, {
			pack: pack(1),
			meta: meta(1),
			likes: [
				{
					id: "v1",
					videoId: "v1",
					title: "t",
					channel: null,
					addedAt: null,
					sourceFile: "Liked.csv",
				},
			],
		});
		const g2 = await commitDataset(deps, {
			pack: pack(2),
			meta: meta(2),
			likes: null,
		});
		expect([g1, g2]).toEqual([1, 2]);
		expect(files.store.get(STREAMS)?.[0]).toBe(2);
		expect(files.store.get(STREAMS_PREV)?.[0]).toBe(1);
		expect(files.exists(STREAMS_TMP)).toBe(false);
		expect((await readManifest(db)).map((r) => r.generation)).toEqual([2, 1]);
		expect((await readDatasetMeta(db))?.rowCount).toBe(2);
		const likes = await db.getAllAsync("SELECT id FROM likes", []);
		expect(likes).toHaveLength(1);
		const v = await validateOnStartup(deps);
		expect(v.plan.kind).toBe("ok");
		expect(v.generation).toBe(2);
	});

	it("keeps only the current and previous manifest rows", async () => {
		const { db, deps } = await setup();
		for (let i = 1; i <= 4; i++) {
			await commitDataset(deps, { pack: pack(i), meta: meta(i), likes: null });
		}
		expect((await readManifest(db)).map((r) => r.generation)).toEqual([4, 3]);
	});

	it("a failed transaction leaves the previous library untouched", async () => {
		const { db, files, deps } = await setup();
		await commitDataset(deps, { pack: pack(1), meta: meta(1), likes: null });
		db.failNextCommit();
		await expect(
			commitDataset(deps, { pack: pack(2), meta: meta(2), likes: null }),
		).rejects.toThrow(/simulated crash/);
		// Only a stray tmp file; validation removes it and keeps generation 1.
		expect(files.exists(STREAMS_TMP)).toBe(true);
		const v = await validateOnStartup(deps);
		expect(v.plan.kind).toBe("ok");
		expect(v.generation).toBe(1);
		expect(files.exists(STREAMS_TMP)).toBe(false);
		expect((await readDatasetMeta(db))?.rowCount).toBe(1);
	});

	it("finishes the rotation after a crash between commit and rename", async () => {
		const { files, deps } = await setup();
		await commitDataset(deps, { pack: pack(1), meta: meta(1), likes: null });
		// Simulate: generation 2 committed in SQLite, files never rotated.
		const realMove = files.move;
		files.move = () => {
			throw new Error("killed");
		};
		await expect(
			commitDataset(deps, { pack: pack(2), meta: meta(2), likes: null }),
		).rejects.toThrow("killed");
		files.move = realMove;
		const v = await validateOnStartup(deps);
		expect(v.plan.kind).toBe("finishRotation");
		expect(v.generation).toBe(2);
		expect(files.store.get(STREAMS)?.[0]).toBe(2);
		expect(files.store.get(STREAMS_PREV)?.[0]).toBe(1);
	});

	it("falls back to the previous generation when the current pack is corrupt", async () => {
		const { db, files, deps } = await setup();
		await commitDataset(deps, { pack: pack(1), meta: meta(1), likes: null });
		await commitDataset(deps, { pack: pack(2), meta: meta(2), likes: null });
		files.store.set(STREAMS, new Uint8Array([9, 9, 9]));
		const v = await validateOnStartup(deps);
		expect(v.plan).toMatchObject({
			kind: "fallback",
			generation: 1,
			drop: [2],
		});
		expect(files.store.get(STREAMS)?.[0]).toBe(1);
		expect((await readManifest(db)).map((r) => r.generation)).toEqual([1]);
		// The dataset meta follows the generation that survived.
		expect((await readDatasetMeta(db))?.rowCount).toBe(1);
	});

	it("reports an empty library when nothing on disk matches", async () => {
		const { db, files, deps } = await setup();
		await commitDataset(deps, { pack: pack(1), meta: meta(1), likes: null });
		files.store.clear();
		const v = await validateOnStartup(deps);
		expect(v.plan).toMatchObject({ kind: "empty", lost: true });
		expect(v.generation).toBeNull();
		expect(await readManifest(db)).toEqual([]);
		expect(await readDatasetMeta(db)).toBeNull();
	});
});

describe("planRecovery", () => {
	const row = (generation: number, sha: string): ManifestRow => ({
		generation,
		sha1: sha,
		row_count: 0,
		byte_length: 0,
		committed_at: 0,
		meta: "{}",
	});
	const m = [row(3, "c"), row(2, "b")];

	it.each([
		[
			{ current: "c", tmp: null, prev: "b" },
			{ kind: "ok", generation: 3 },
		],
		[
			{ current: "c", tmp: "x", prev: "b" },
			{ kind: "ok", deleteTmp: true },
		],
		[
			{ current: "b", tmp: "c", prev: "a" },
			{ kind: "finishRotation", generation: 3 },
		],
		[
			{ current: null, tmp: "c", prev: "b" },
			{ kind: "finishRotation", generation: 3 },
		],
		[
			{ current: "b", tmp: null, prev: "a" },
			{ kind: "fallback", from: STREAMS, generation: 2, drop: [3] },
		],
		[
			{ current: "zz", tmp: null, prev: "b" },
			{ kind: "fallback", from: STREAMS_PREV, generation: 2, drop: [3] },
		],
		[
			{ current: "zz", tmp: null, prev: null },
			{ kind: "empty", lost: true, drop: [3, 2] },
		],
	])("%j -> %j", (hashes, expected) => {
		expect(planRecovery(m, hashes)).toMatchObject(expected);
	});

	it("empty manifest is an empty library, not a loss", () => {
		expect(planRecovery([], { current: "x", tmp: null, prev: null })).toEqual({
			kind: "empty",
			drop: [],
			lost: false,
		});
	});
});

describe("snapshots", () => {
	it("copies the committed pack and records it", async () => {
		const { db, files, deps } = await setup();
		const snapDeps = { db, files, newId: () => "s1", now: () => 5 };
		expect(await saveSnapshot(snapDeps, "empty")).toBeNull();
		const p = pack(7, 64);
		await commitDataset(deps, { pack: p, meta: meta(64), likes: null });
		const row = await saveSnapshot(snapDeps, "Before replace");
		expect(row).toEqual({
			id: "s1",
			name: "Before replace",
			created_at: 5,
			row_count: 64,
			sha1: p.sha1,
		});
		expect(await files.sha1(snapshotPack("s1"))).toBe(p.sha1);
		expect(await listSnapshots(db)).toEqual([row]);
	});
});
