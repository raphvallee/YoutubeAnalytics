/**
 * The analytics request dispatch table, shared by the web analytics worker and
 * the mobile engine (docs/MOBILE.md §2.3). Every branch is a `dashboard.ts`
 * call, so the only logic here is the name lookup; the return type is
 * `unknown` because the request union and the result map meet in this one
 * place, and callers pair them through `ResultFor`.
 */

import type { LikedTrack, StreamRecord } from "../model/types";
import {
	artistDashboard,
	compareBundle,
	likesDashboard,
	musicDashboard,
	originPlays,
	videoDashboard,
} from "./dashboard";
import type { AnalyticsRequest } from "./protocol";

export interface AnalyticsDataset {
	records: StreamRecord[];
	likes: LikedTrack[];
}

export function answerAnalytics(
	data: AnalyticsDataset,
	request: AnalyticsRequest,
	/** Rows of the snapshot `compare` asks for, null otherwise. */
	snapshot: StreamRecord[] | null,
): unknown {
	const { records, likes } = data;
	switch (request.name) {
		case "musicDashboard":
			return musicDashboard(records, request.range);
		case "artistDashboard":
			return artistDashboard(
				records,
				request.range,
				request.artistKey,
				request.bucket,
			);
		case "videoDashboard":
			return videoDashboard(records, request.range, request.bucket);
		case "likesDashboard":
			return likesDashboard(records, likes);
		case "originPlays":
			return originPlays(records);
		case "compare":
			return compareBundle(
				records,
				snapshot,
				request.range,
				request.bucket,
				request.artists,
			);
	}
}
