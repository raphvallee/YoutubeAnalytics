/**
 * `Prefs` port adapter over the SQLite `settings` table (docs/MOBILE.md §2.2).
 *
 * The port is synchronous (the web reads localStorage), so the table is read
 * once at startup into memory; `get` answers from memory and `set` updates
 * memory at once and persists in the background, one write after another so
 * the last `set` of a key is the one on disk.
 */

import type { Prefs } from "@musalytics/core/ports";

import type { SqlDb } from "./sql";

export interface SqlitePrefs extends Prefs {
	/** Resolves when every `set` so far is on disk. */
	flush(): Promise<void>;
}

export async function loadSqlitePrefs(
	db: SqlDb,
	onError: (err: unknown) => void = () => {},
): Promise<SqlitePrefs> {
	const rows = await db.getAllAsync<{ key: string; value: string }>(
		"SELECT key, value FROM settings",
		[],
	);
	const values = new Map(rows.map((r) => [r.key, r.value]));
	let queue: Promise<void> = Promise.resolve();

	return {
		get: (key) => values.get(key) ?? null,
		set: (key, value) => {
			if (value === null) values.delete(key);
			else values.set(key, value);
			queue = queue
				.then(() =>
					value === null
						? db.runAsync("DELETE FROM settings WHERE key = ?", [key])
						: db.runAsync(
								"INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
								[key, value],
							),
				)
				.then(
					() => {},
					(err: unknown) => onError(err),
				);
		},
		flush: () => queue,
	};
}
