/**
 * Commit protocol for the dataset (docs/MOBILE.md §2.4), the mobile
 * replacement for the web's single Dexie read-write transaction.
 *
 * Commit:
 *   1. the worker has merged and encoded the new pack (with its SHA-1);
 *   2. write it to `streams.pack.tmp`;
 *   3. ONE SQLite transaction: new `pack_manifest` row (generation + 1, sha1),
 *      dataset meta, and likes when the run carries them;
 *   4. rotate files: `streams.pack` -> `streams.prev.pack`,
 *      `streams.pack.tmp` -> `streams.pack`.
 *
 * Startup validation reconciles a crash at any point. The manifest is the
 * source of truth for "what was committed"; the files are checked by hash:
 *   - newest manifest row matches `streams.pack`: nothing to do;
 *   - it matches `streams.pack.tmp`: the crash hit between 3 and 4, finish
 *     the rotation;
 *   - otherwise the newest generation is unusable: fall back to the previous
 *     generation (whichever file still holds its hash) and drop the newer
 *     manifest rows;
 *   - no manifest row matches any file: the library is empty (or lost), and
 *     the caller shows the empty state rather than wrong rows.
 * A crash before 3 leaves only a stray tmp file, which validation deletes.
 */

import type {
	ArtistOrigin,
	DatasetMeta,
	LikedTrack,
} from "@musalytics/core/model/types";

import { insertLikes } from "./likes";
import { putOriginsIfNewer } from "./origins";
import {
	type PackFiles,
	STREAMS,
	STREAMS_PREV,
	STREAMS_TMP,
} from "./packFiles";
import type { SqlDb } from "./sql";

export interface ManifestRow {
	generation: number;
	sha1: string;
	row_count: number;
	byte_length: number;
	committed_at: number;
	/** DatasetMeta JSON of this generation, so a fallback restores it too. */
	meta: string;
}

export interface PackToCommit {
	bytes: Uint8Array;
	sha1: string;
	rowCount: number;
}

export interface CommitDeps {
	db: SqlDb;
	files: PackFiles;
	now: () => number;
}

export interface CommitInput {
	pack: PackToCommit;
	meta: DatasetMeta;
	/** Replaces the likes table when given; null leaves likes alone. */
	likes: LikedTrack[] | null;
	/** Artist origins from a library file, upserted when newer. */
	origins?: readonly ArtistOrigin[] | null;
}

const DATASET_META_KEY = "dataset";

export async function readManifest(db: SqlDb): Promise<ManifestRow[]> {
	return db.getAllAsync<ManifestRow>(
		"SELECT generation, sha1, row_count, byte_length, committed_at, meta FROM pack_manifest ORDER BY generation DESC",
		[],
	);
}

export async function readDatasetMeta(db: SqlDb): Promise<DatasetMeta | null> {
	const row = await db.getFirstAsync<{ value: string }>(
		"SELECT value FROM meta WHERE key = ?",
		[DATASET_META_KEY],
	);
	return row ? (JSON.parse(row.value) as DatasetMeta) : null;
}

async function writeDatasetMeta(db: SqlDb, meta: string | null) {
	if (meta === null) {
		await db.runAsync("DELETE FROM meta WHERE key = ?", [DATASET_META_KEY]);
		return;
	}
	await db.runAsync(
		"INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
		[DATASET_META_KEY, meta],
	);
}

/** Run the commit protocol. Resolves with the new generation. */
export async function commitDataset(
	deps: CommitDeps,
	input: CommitInput,
): Promise<number> {
	const { db, files } = deps;
	await files.write(STREAMS_TMP, input.pack.bytes);
	let generation = 0;
	const meta = JSON.stringify(input.meta);
	await db.withExclusiveTransactionAsync(async (tx) => {
		const top = await tx.getFirstAsync<{ g: number | null }>(
			"SELECT MAX(generation) AS g FROM pack_manifest",
			[],
		);
		generation = (top?.g ?? 0) + 1;
		await tx.runAsync(
			"INSERT INTO pack_manifest (generation, sha1, row_count, byte_length, committed_at, meta) VALUES (?, ?, ?, ?, ?, ?)",
			[
				generation,
				input.pack.sha1,
				input.pack.rowCount,
				input.pack.bytes.byteLength,
				deps.now(),
				meta,
			],
		);
		// Two generations are kept: the current one and its fallback.
		await tx.runAsync("DELETE FROM pack_manifest WHERE generation < ?", [
			generation - 1,
		]);
		await writeDatasetMeta(tx, meta);
		if (input.likes !== null) await insertLikes(tx, input.likes);
		if (input.origins) await putOriginsIfNewer(tx, input.origins);
	});
	rotate(files);
	return generation;
}

/**
 * "Clear data" (web `clearDataset`): drop the stream rows and the dataset
 * meta. Likes, snapshots, origins and settings stay, as on web. The manifest
 * goes first, so a crash halfway leaves files no manifest row points at, which
 * startup validation already reads as an empty library.
 */
export async function clearDataset(
	deps: Pick<CommitDeps, "db" | "files">,
): Promise<void> {
	await deps.db.withExclusiveTransactionAsync(async (tx) => {
		await tx.runAsync("DELETE FROM pack_manifest", []);
		await writeDatasetMeta(tx, null);
	});
	for (const name of [STREAMS, STREAMS_TMP, STREAMS_PREV]) {
		deps.files.delete(name);
	}
}

function rotate(files: PackFiles): void {
	if (files.exists(STREAMS)) files.move(STREAMS, STREAMS_PREV);
	files.move(STREAMS_TMP, STREAMS);
}

export type RecoveryPlan =
	/** `streams.pack` holds generation `generation`. */
	| { kind: "ok"; generation: number; drop: number[]; deleteTmp: boolean }
	/** Crash between transaction and rotation: rotate now. */
	| { kind: "finishRotation"; generation: number; drop: number[] }
	/** Newest generation unusable; `from` holds the previous one. */
	| {
			kind: "fallback";
			generation: number;
			from: typeof STREAMS | typeof STREAMS_PREV;
			drop: number[];
	  }
	/** Nothing committed, or nothing on disk matches what was. */
	| { kind: "empty"; drop: number[]; lost: boolean };

export interface FileHashes {
	current: string | null;
	tmp: string | null;
	prev: string | null;
}

/**
 * Pure decision of what startup validation must do, from the manifest
 * (newest first) and the hashes of the three stream files.
 */
export function planRecovery(
	manifest: readonly ManifestRow[],
	hashes: FileHashes,
): RecoveryPlan {
	const newer = (g: number) =>
		manifest.filter((r) => r.generation > g).map((r) => r.generation);
	const newest = manifest[0];
	if (!newest) {
		return { kind: "empty", drop: [], lost: false };
	}
	if (hashes.current === newest.sha1) {
		return {
			kind: "ok",
			generation: newest.generation,
			drop: [],
			deleteTmp: hashes.tmp !== null,
		};
	}
	if (hashes.tmp === newest.sha1) {
		return { kind: "finishRotation", generation: newest.generation, drop: [] };
	}
	for (const row of manifest.slice(1)) {
		if (hashes.current === row.sha1) {
			return {
				kind: "fallback",
				generation: row.generation,
				from: STREAMS,
				drop: newer(row.generation),
			};
		}
		if (hashes.prev === row.sha1) {
			return {
				kind: "fallback",
				generation: row.generation,
				from: STREAMS_PREV,
				drop: newer(row.generation),
			};
		}
	}
	return {
		kind: "empty",
		drop: manifest.map((r) => r.generation),
		lost: true,
	};
}

export interface ValidatedDataset {
	plan: RecoveryPlan;
	/** The generation `streams.pack` now holds, null when empty. */
	generation: number | null;
	manifest: ManifestRow | null;
}

/** Startup validator: hash the files, apply the plan, report the result. */
export async function validateOnStartup(
	deps: Pick<CommitDeps, "db" | "files">,
): Promise<ValidatedDataset> {
	const { db, files } = deps;
	const manifest = await readManifest(db);
	const [current, tmp, prev] = await Promise.all([
		files.sha1(STREAMS),
		files.sha1(STREAMS_TMP),
		files.sha1(STREAMS_PREV),
	]);
	const plan = planRecovery(manifest, { current, tmp, prev });

	const generation = plan.kind === "empty" ? null : plan.generation;
	const kept = manifest.find((r) => r.generation === generation) ?? null;
	if (plan.drop.length > 0) {
		// The dataset meta follows the generation that survived.
		await db.withExclusiveTransactionAsync(async (tx) => {
			for (const g of plan.drop) {
				await tx.runAsync("DELETE FROM pack_manifest WHERE generation = ?", [
					g,
				]);
			}
			await writeDatasetMeta(tx, kept?.meta ?? null);
		});
	}
	switch (plan.kind) {
		case "ok":
			if (plan.deleteTmp) files.delete(STREAMS_TMP);
			break;
		case "finishRotation":
			rotate(files);
			break;
		case "fallback":
			if (plan.from === STREAMS_PREV) files.move(STREAMS_PREV, STREAMS);
			files.delete(STREAMS_TMP);
			break;
		case "empty":
			files.delete(STREAMS_TMP);
			break;
	}
	return { plan, generation, manifest: kept };
}
