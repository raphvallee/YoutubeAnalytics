/**
 * The likes table (web `replaceLikes` / `clearLikes`). Likes are independent
 * of watch history: an upload replaces them all, "Clear likes" empties them,
 * and neither touches the dataset pack.
 */

import type { LikedTrack } from "@musalytics/core/model/types";

import type { SqlDb } from "./sql";

export async function readLikes(db: SqlDb): Promise<LikedTrack[]> {
	const rows = await db.getAllAsync<{
		id: string;
		video_id: string | null;
		title: string;
		channel: string | null;
		added_at: string | null;
		source_file: string;
	}>(
		"SELECT id, video_id, title, channel, added_at, source_file FROM likes",
		[],
	);
	return rows.map((r) => ({
		id: r.id,
		videoId: r.video_id,
		title: r.title,
		channel: r.channel,
		addedAt: r.added_at,
		sourceFile: r.source_file,
	}));
}

/** Insert likes inside an open transaction (also used by the commit). */
export async function insertLikes(
	tx: SqlDb,
	likes: readonly LikedTrack[],
): Promise<void> {
	await tx.runAsync("DELETE FROM likes", []);
	for (const like of likes) {
		await tx.runAsync(
			"INSERT OR REPLACE INTO likes (id, video_id, title, channel, added_at, source_file) VALUES (?, ?, ?, ?, ?, ?)",
			[
				like.id,
				like.videoId,
				like.title,
				like.channel,
				like.addedAt,
				like.sourceFile,
			],
		);
	}
}

export async function replaceLikes(
	db: SqlDb,
	likes: readonly LikedTrack[],
): Promise<void> {
	await db.withExclusiveTransactionAsync((tx) => insertLikes(tx, likes));
}

export async function clearLikes(db: SqlDb): Promise<void> {
	await db.runAsync("DELETE FROM likes", []);
}
