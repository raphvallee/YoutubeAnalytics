/**
 * The file side of device backup (see `backup.ts`): where the copy lives,
 * restoring it before the database opens, and the app data size.
 */

import { Directory, File, Paths } from "expo-file-system";
import { defaultDatabaseDirectory } from "expo-sqlite";

import { BACKUP_DIR_NAME, BACKUP_FILE_NAME, writeBackupCopy } from "./backup";
import type { SqlDb } from "./sql";

const backupDir = () => new Directory(Paths.document, BACKUP_DIR_NAME);
const backupFile = () => new File(backupDir(), BACKUP_FILE_NAME);
const sqliteDir = () =>
	new Directory(toUri(defaultDatabaseDirectory as string));

function toUri(path: string): string {
	return path.startsWith("file://") ? path : `file://${path}`;
}

function toPath(uri: string): string {
	return decodeURIComponent(uri.replace(/^file:\/\//, ""));
}

/** Refresh the copy the backup rules include. */
export async function refreshBackupCopy(db: SqlDb): Promise<void> {
	const dir = backupDir();
	if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
	const tmp = new File(dir, `${BACKUP_FILE_NAME}.tmp`);
	if (tmp.exists) tmp.delete();
	await writeBackupCopy(db, toPath(tmp.uri));
	const target = backupFile();
	if (target.exists) target.delete();
	tmp.moveSync(target);
}

/** Switch off: nothing is left for the next backup to carry. */
export function deleteBackupCopy(): void {
	const dir = backupDir();
	if (dir.exists) dir.delete();
}

/**
 * Before the first open: a fresh install that came back from a device
 * backup has the copy but no database. Put the copy in place and report it,
 * so the caller can scrub what pointed at packs.
 */
export function restoreFromBackupIfNeeded(databaseName: string): boolean {
	const db = new File(sqliteDir(), databaseName);
	const copy = backupFile();
	if (db.exists || !copy.exists) return false;
	const dir = sqliteDir();
	if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
	copy.copySync(db);
	return true;
}

function directoryBytes(dir: Directory): number {
	if (!dir.exists) return 0;
	let total = 0;
	for (const entry of dir.list()) {
		total += entry instanceof File ? entry.size : directoryBytes(entry);
	}
	return total;
}

/** Everything the app stores: packs, the database (with WAL) and the copy. */
export function appDataBytes(): number {
	return (
		directoryBytes(new Directory(Paths.document, "packs")) +
		directoryBytes(sqliteDir()) +
		directoryBytes(backupDir())
	);
}
