/**
 * One import run, RN side (docs/MOBILE.md §2.5 step 3): stream every usable
 * source through the worker, then ask it to merge. Progress events carry the
 * web `IngestProgress` shape, so the copy comes from the same `progressText`.
 *
 * The run leaves the merged dataset pending on the worker; the caller commits
 * it (`useDatasetStore.commitPending`) or drops it. A failure anywhere aborts
 * the worker-side run, and nothing is written.
 */

import type { FileVerdict } from "@musalytics/core/ingestion/detect";
import type { IngestProgress } from "@musalytics/core/ingestion/progressText";
import type { DatasetMeta } from "@musalytics/core/model/types";

import type { ImportFinish } from "@/engine/worker/engineCore";
import type { ChunkAnswer, ImportMode } from "@/engine/worker/importRun";

import { toTransferable } from "./pump";
import {
	classifySource,
	type ImportDeps,
	type ImportSource,
	streamSource,
} from "./sources";

export interface RunItem {
	source: ImportSource;
	/** The preflight verdict; null classifies during the run (the example). */
	verdict: FileVerdict | null;
}

export interface RunOptions {
	mode: ImportMode;
	/** The committed meta (add mode folds the new run into it). */
	before: DatasetMeta | null;
	now: number;
	onProgress?: (progress: IngestProgress) => void;
	chunkBytes?: number;
}

export async function runImport(
	deps: ImportDeps,
	items: readonly RunItem[],
	options: RunOptions,
): Promise<ImportFinish> {
	const fileCount = items.length;
	const progress = options.onProgress ?? (() => {});
	await deps.call({ op: "importBegin" });
	let rows = 0;
	try {
		for (const [fileIndex, item] of items.entries()) {
			progress({ phase: "read", fileIndex, fileCount });
			const verdict = item.verdict ?? (await classifySource(deps, item.source));
			await deps.call({
				op: "importFile",
				verdict,
				entry: item.source.kind === "zipEntry" ? item.source.entry : null,
			});
			if (verdict.role !== "unknown") {
				if (verdict.role === "watch-history" || verdict.role === "library") {
					progress({ phase: "normalize", fileIndex, fileCount });
				}
				await streamSource(
					deps,
					item.source,
					async (bytes) => {
						const answer = await deps.call<ChunkAnswer>({
							op: "importChunk",
							bytes: toTransferable(bytes),
						});
						if (verdict.role === "watch-history") {
							progress({
								phase: "normalize",
								fileIndex,
								fileCount,
								rows: answer.rows,
							});
						}
						return !answer.failed;
					},
					options.chunkBytes,
				);
			}
			const ended = await deps.call<{ verdict: FileVerdict; rows: number }>({
				op: "importFileEnd",
			});
			rows = ended.rows;
		}
		// The whole batch is written at once, so no file is in flight: the
		// index is null and `rows` is the batch, as on web.
		progress({ phase: "persist", fileIndex: null, fileCount, rows });
		return await deps.call<ImportFinish>({
			op: "importFinish",
			mode: options.mode,
			before: options.before,
			now: options.now,
		});
	} catch (err) {
		await deps.call({ op: "importAbort" }).catch(() => {});
		throw err;
	}
}
