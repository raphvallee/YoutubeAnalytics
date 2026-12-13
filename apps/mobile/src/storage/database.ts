/**
 * Opens `yta.db` once per app run and brings it to the current schema
 * (docs/MOBILE.md §2.4). The handle is shared; nothing else opens the file.
 */

import { openDatabaseAsync, type SQLiteDatabase } from "expo-sqlite";

import { scrubRestoredLibrary } from "./backup";
import { restoreFromBackupIfNeeded } from "./backupNative";
import { migrate } from "./schema";
import type { SqlDb } from "./sql";

export const DATABASE_NAME = "yta.db";

/** expo-sqlite's database already has the `SqlDb` shape; this pins it. */
function asSqlDb(db: SQLiteDatabase): SqlDb {
	return {
		execAsync: (sql) => db.execAsync(sql),
		runAsync: (sql, params) => db.runAsync(sql, params),
		getFirstAsync: (sql, params) => db.getFirstAsync(sql, params),
		getAllAsync: (sql, params) => db.getAllAsync(sql, params),
		withExclusiveTransactionAsync: (task) =>
			db.withExclusiveTransactionAsync((tx) => task(asSqlDb(tx))),
	};
}

let opening: Promise<SqlDb> | null = null;

export function openLibraryDatabase(): Promise<SqlDb> {
	opening ??= (async () => {
		// A device restored from backup gets the library copy, not the packs.
		let restored = false;
		try {
			restored = restoreFromBackupIfNeeded(DATABASE_NAME);
		} catch (err) {
			console.warn("[storage] backup restore skipped:", err);
		}
		const db = asSqlDb(await openDatabaseAsync(DATABASE_NAME));
		await migrate(db);
		if (restored) await scrubRestoredLibrary(db);
		return db;
	})();
	// A failed open must not stick: the next caller tries again.
	opening.catch(() => {
		opening = null;
	});
	return opening;
}
