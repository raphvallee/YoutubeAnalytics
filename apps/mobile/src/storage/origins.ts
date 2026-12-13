/**
 * The artist-origin cache in `yta.db` (docs/MOBILE.md §2.4, §2.6): one row per
 * artistKey, the `ArtistOrigin` as JSON plus its `resolved_at` for the TTL.
 * The web keeps the same rows in Dexie; the shape is identical so a library
 * export (§6.9) carries them across unchanged.
 */

import type { ArtistOrigin } from "@musalytics/core/model/types";

import type { SqlDb } from "./sql";

export async function readOrigins(db: SqlDb): Promise<ArtistOrigin[]> {
	const rows = await db.getAllAsync<{ value: string }>(
		"SELECT value FROM artist_origins",
		[],
	);
	const out: ArtistOrigin[] = [];
	for (const r of rows) {
		try {
			out.push(JSON.parse(r.value) as ArtistOrigin);
		} catch {
			// A row that does not parse is a miss we can redo, not a crash.
		}
	}
	return out;
}

/** Upsert one resolved row (a TTL refresh overwrites in place). */
export async function putOrigin(db: SqlDb, row: ArtistOrigin): Promise<void> {
	await db.runAsync(
		"INSERT INTO artist_origins (artist_key, value, resolved_at) VALUES (?, ?, ?) ON CONFLICT(artist_key) DO UPDATE SET value = excluded.value, resolved_at = excluded.resolved_at",
		[row.artistKey, JSON.stringify(row), row.resolvedAt],
	);
}

/**
 * Rows of `incoming` that would change the cache: new artists, or a more
 * recent lookup than the cached one (core `mergeOrigins` rule).
 */
export function newerOrigins(
	existing: readonly ArtistOrigin[],
	incoming: readonly ArtistOrigin[],
): ArtistOrigin[] {
	const have = new Map(existing.map((o) => [o.artistKey, o.resolvedAt]));
	const byKey = new Map<string, ArtistOrigin>();
	for (const o of incoming) {
		const cached = have.get(o.artistKey);
		const seen = byKey.get(o.artistKey);
		if (cached !== undefined && o.resolvedAt <= cached) continue;
		if (seen && o.resolvedAt <= seen.resolvedAt) continue;
		byKey.set(o.artistKey, o);
	}
	return [...byKey.values()];
}

/**
 * Upsert rows from a library file. The SQL keeps a row the lookup resolved
 * more recently, even if it landed after `newerOrigins` ran.
 */
export async function putOriginsIfNewer(
	db: SqlDb,
	rows: readonly ArtistOrigin[],
): Promise<void> {
	for (const row of rows) {
		await db.runAsync(
			"INSERT INTO artist_origins (artist_key, value, resolved_at) VALUES (?, ?, ?) ON CONFLICT(artist_key) DO UPDATE SET value = excluded.value, resolved_at = excluded.resolved_at WHERE excluded.resolved_at > artist_origins.resolved_at",
			[row.artistKey, JSON.stringify(row), row.resolvedAt],
		);
	}
}

export async function clearOrigins(db: SqlDb): Promise<void> {
	await db.runAsync("DELETE FROM artist_origins", []);
}
