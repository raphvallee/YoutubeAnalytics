/**
 * Liked-playlist upload (web `LikesUpload`, BLUEPRINT §2.6): every picked
 * file must yield rows, or the whole upload is refused with the web's message
 * and the stored likes stay as they were. Playlist exports are tiny next to
 * histories, so they are parsed here rather than on the worker, as on web.
 */

import { parseLikesFile } from "@musalytics/core/ingestion/likesParse";
import type { LikedTrack } from "@musalytics/core/model/types";

export interface LikesFileText {
	name: string;
	text: string;
}

export function parseLikesUploads(
	files: readonly LikesFileText[],
): LikedTrack[] {
	const all: LikedTrack[] = [];
	for (const file of files) {
		const parsed = parseLikesFile(file.text, file.name);
		if (parsed.length === 0) {
			throw new Error(
				`${file.name}: no recognizable playlist rows (expected a Takeout playlist CSV or a JSON array).`,
			);
		}
		all.push(...parsed);
	}
	return all;
}

/** Default snapshot name, as on web. */
export function defaultSnapshotName(
	formatDateTime: (ms: number) => string,
	now: number,
): string {
	return `Snapshot ${formatDateTime(now)}`;
}
