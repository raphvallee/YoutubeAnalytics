/**
 * Snapshots as pack copies (docs/MOBILE.md §2.4). Saving one copies the
 * committed `streams.pack` to `snap-<id>.pack` natively, so it costs no JS
 * work at any dataset size, then records it in the `snapshots` table. The
 * Library tab saves, renames and deletes them (M8); import uses
 * `saveSnapshot` to keep the web's "snapshot before replace" undo.
 */

import { readManifest } from "./commit";
import { type PackFiles, STREAMS, snapshotPack } from "./packFiles";
import type { SqlDb } from "./sql";

export interface SnapshotRow {
	id: string;
	name: string;
	created_at: number;
	row_count: number;
	sha1: string;
}

export interface SnapshotDeps {
	db: SqlDb;
	files: PackFiles;
	newId: () => string;
	now: () => number;
}

/**
 * Copy the current dataset into a new snapshot. Resolves with null when there
 * is no committed dataset to save.
 */
export async function saveSnapshot(
	deps: SnapshotDeps,
	name: string,
): Promise<SnapshotRow | null> {
	const [current] = await readManifest(deps.db);
	if (!current || !deps.files.exists(STREAMS)) return null;
	const id = deps.newId();
	const file = snapshotPack(id);
	await deps.files.copy(STREAMS, file);
	const row: SnapshotRow = {
		id,
		name,
		created_at: deps.now(),
		row_count: current.row_count,
		sha1: current.sha1,
	};
	try {
		await deps.db.runAsync(
			"INSERT INTO snapshots (id, name, created_at, row_count, sha1) VALUES (?, ?, ?, ?, ?)",
			[row.id, row.name, row.created_at, row.row_count, row.sha1],
		);
	} catch (err) {
		deps.files.delete(file);
		throw err;
	}
	return row;
}

export function listSnapshots(db: SqlDb): Promise<SnapshotRow[]> {
	return db.getAllAsync<SnapshotRow>(
		"SELECT id, name, created_at, row_count, sha1 FROM snapshots ORDER BY created_at DESC",
		[],
	);
}

export async function renameSnapshot(
	db: SqlDb,
	id: string,
	name: string,
): Promise<void> {
	await db.runAsync("UPDATE snapshots SET name = ? WHERE id = ?", [name, id]);
}

/** Remove the row first: a crash then leaves an orphan file, never a row
 * pointing at nothing. */
export async function deleteSnapshot(
	deps: Pick<SnapshotDeps, "db" | "files">,
	id: string,
): Promise<void> {
	await deps.db.runAsync("DELETE FROM snapshots WHERE id = ?", [id]);
	deps.files.delete(snapshotPack(id));
}
