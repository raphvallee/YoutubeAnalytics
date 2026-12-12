/**
 * `yta.db` schema and migrations (docs/MOBILE.md §2.4).
 *
 * Stream rows are not here: they live in pack files (`packs/streams.pack`),
 * and `pack_manifest` records which pack generation is current and its SHA-1.
 * Everything else the web keeps in IndexedDB has a table: dataset meta,
 * likes, the snapshot index, artist origins and settings (the `Prefs` port).
 *
 * `PRAGMA user_version` is the schema version. Each migration runs in its own
 * exclusive transaction together with the version bump, so a crash leaves the
 * database at a whole version. Any change an older build would misread raises
 * `minimum` in version.json in the same release (§6.10).
 */

import type { SqlDb } from "./sql";

/** MIGRATIONS[i] takes the schema from version i to i + 1. */
export const MIGRATIONS: readonly string[] = [
	// v1
	`CREATE TABLE meta (
		key TEXT PRIMARY KEY NOT NULL,
		value TEXT NOT NULL
	);
	CREATE TABLE likes (
		id TEXT PRIMARY KEY NOT NULL,
		video_id TEXT,
		title TEXT NOT NULL,
		channel TEXT,
		added_at TEXT,
		source_file TEXT NOT NULL
	);
	CREATE TABLE snapshots (
		id TEXT PRIMARY KEY NOT NULL,
		name TEXT NOT NULL,
		created_at INTEGER NOT NULL,
		row_count INTEGER NOT NULL,
		sha1 TEXT NOT NULL
	);
	CREATE TABLE artist_origins (
		artist_key TEXT PRIMARY KEY NOT NULL,
		value TEXT NOT NULL,
		resolved_at INTEGER NOT NULL
	);
	CREATE TABLE settings (
		key TEXT PRIMARY KEY NOT NULL,
		value TEXT NOT NULL
	);
	CREATE TABLE pack_manifest (
		generation INTEGER PRIMARY KEY NOT NULL,
		sha1 TEXT NOT NULL,
		row_count INTEGER NOT NULL,
		byte_length INTEGER NOT NULL,
		committed_at INTEGER NOT NULL,
		meta TEXT NOT NULL
	);`,
];

export const SCHEMA_VERSION = MIGRATIONS.length;

/** Pragmas applied on every open (not versioned). */
export const OPEN_PRAGMAS =
	"PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;";

export class SchemaTooNewError extends Error {
	override name = "SchemaTooNewError";
}

/**
 * Bring `db` to {@link SCHEMA_VERSION}. Returns the version it started from.
 * A database written by a newer build is refused rather than guessed at.
 */
export async function migrate(db: SqlDb): Promise<number> {
	await db.execAsync(OPEN_PRAGMAS);
	const row = await db.getFirstAsync<{ user_version: number }>(
		"PRAGMA user_version",
		[],
	);
	const from = row?.user_version ?? 0;
	if (from > SCHEMA_VERSION) {
		throw new SchemaTooNewError(
			`Library database is version ${from}, this build reads up to ${SCHEMA_VERSION}. Update the app.`,
		);
	}
	for (let v = from; v < SCHEMA_VERSION; v++) {
		const sql = MIGRATIONS[v] as string;
		await db.withExclusiveTransactionAsync(async (tx) => {
			await tx.execAsync(sql);
			// PRAGMA takes no bound parameters; v + 1 is an integer we own.
			await tx.execAsync(`PRAGMA user_version = ${v + 1}`);
		});
	}
	return from;
}
