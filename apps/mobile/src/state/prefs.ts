/**
 * The app's `Prefs` (core port) over the SQLite `settings` table, loaded once
 * per run. Keys match the web's localStorage keys where both platforms have
 * the setting (`import-mode`).
 */

import { openLibraryDatabase } from "@/storage/database";
import { loadSqlitePrefs, type SqlitePrefs } from "@/storage/prefs";

let loading: Promise<SqlitePrefs> | null = null;

export function getPrefs(): Promise<SqlitePrefs> {
	loading ??= openLibraryDatabase().then((db) => loadSqlitePrefs(db));
	loading.catch(() => {
		loading = null;
	});
	return loading;
}
