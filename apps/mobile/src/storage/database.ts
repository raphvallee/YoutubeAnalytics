/**
 * Opens `yta.db` once per app run and brings it to the current schema
 * (docs/MOBILE.md §2.4). The handle is shared; nothing else opens the file.
 */

import { openDatabaseAsync, type SQLiteDatabase } from "expo-sqlite";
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
		const db = asSqlDb(await openDatabaseAsync(DATABASE_NAME));
		await migrate(db);
		return db;
	})();
	// A failed open must not stick: the next caller tries again.
	opening.catch(() => {
		opening = null;
	});
	return opening;
}
