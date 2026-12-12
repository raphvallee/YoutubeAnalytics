/**
 * Device backup (docs/MOBILE.md §2.4, §6.6), the SQL half. Pure enough for
 * Jest: the file moves are in `backupNative.ts`.
 *
 * Android Auto Backup has a 25MB quota per app and pack files can be far
 * bigger, so the backup rules (plugins/withBackupRules.ts) include ONE path:
 * `files/backup/`. With "Include in device backup" on, the app keeps a copy
 * of `yta.db` there (settings, likes, artist origins, the snapshot index),
 * refreshed when it goes to the background. Off deletes the copy, so the next
 * backup carries nothing. Stream rows (packs) never go to the backup; the
 * library export file (§6.9) moves them between devices.
 *
 * On a restored device the copy comes back without its packs, so the library
 * opens from it once, minus everything that pointed at a pack.
 */

import type { SqlDb } from "./sql";

export const BACKUP_DIR_NAME = "backup";
export const BACKUP_FILE_NAME = "library.db";
export const DEVICE_BACKUP_KEY = "device-backup";

/** SQLite string literal for a file path. */
function quote(path: string): string {
	return `'${path.replaceAll("'", "''")}'`;
}

/** Write a consistent copy of the open database to `path` (must not exist). */
export async function writeBackupCopy(db: SqlDb, path: string): Promise<void> {
	await db.execAsync(`VACUUM INTO ${quote(path)}`);
}

/**
 * A database restored from backup has no pack files next to it: drop the
 * manifest, the dataset meta and the snapshot index, keep likes, origins and
 * settings.
 */
export async function scrubRestoredLibrary(db: SqlDb): Promise<void> {
	await db.withExclusiveTransactionAsync(async (tx) => {
		await tx.runAsync("DELETE FROM pack_manifest", []);
		await tx.runAsync("DELETE FROM snapshots", []);
		await tx.runAsync("DELETE FROM meta WHERE key = ?", ["dataset"]);
	});
}
