/**
 * Dataset merge for the commit protocol (docs/MOBILE.md §2.4).
 *
 * `add` upserts by id with last writer wins, which is what the web's Dexie
 * `bulkPut` does; `replace` starts from nothing. The result is sorted by time
 * ascending, the order every analytics pass and the web `loadAllStreams`
 * assume. Pure, so it runs on the worker runtime and in Jest alike.
 */

import type { StreamRecord } from "@musalytics/core/model/types";

export type MergeMode = "add" | "replace";

export interface MergeResult {
	records: StreamRecord[];
	/** Rows whose id was not in the dataset before. */
	added: number;
}

export function mergeRecords(
	existing: readonly StreamRecord[],
	incoming: readonly StreamRecord[],
	mode: MergeMode,
): MergeResult {
	const byId = new Map<string, StreamRecord>();
	if (mode === "add") {
		for (const r of existing) byId.set(r.id, r);
	}
	const before = byId.size;
	for (const r of incoming) byId.set(r.id, r);
	const records = [...byId.values()].sort((a, b) => a.ts - b.ts);
	return { records, added: byId.size - before };
}
