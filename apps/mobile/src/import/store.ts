/**
 * Import state for the Library tab: the mobile port of the web `ImportView`
 * logic (staging, Add / Replace with a remembered choice, snapshot before
 * replace, progress, the post-import report).
 *
 * Platform work goes through `ImportDeps` (engine calls, file opening) and the
 * small `ImportEnv` (commit, snapshot, confirm, haptics), so Jest can drive
 * the whole flow with in-memory files.
 */

import type { FileVerdict } from "@musalytics/core/ingestion/detect";
import type { IngestProgress } from "@musalytics/core/ingestion/progressText";
import type {
	ArtistOrigin,
	DatasetMeta,
	LikedTrack,
} from "@musalytics/core/model/types";
import { create } from "zustand";

import { perfLog } from "@/engine/perf";
import type { EncodedPack } from "@/engine/worker/engineCore";
import type { ImportMode, ImportSummary } from "@/engine/worker/importRun";

import { runImport } from "./runImport";
import {
	classifySource,
	expandPicked,
	type ImportDeps,
	type ImportSource,
	type PickedFile,
	sourceSize,
} from "./sources";
import {
	collapseIdentical,
	collapseNotice,
	patchRow,
	pendingRow,
	relabel,
	replaceRow,
	type StagedRow,
} from "./staging";

export const IMPORT_MODE_KEY = "import-mode";

export interface ImportEnv {
	deps: ImportDeps;
	/** Committed dataset meta, null when the library is empty. */
	currentMeta(): DatasetMeta | null;
	/** Resolves with the artist-origin rows the commit added or refreshed. */
	commit(
		pack: EncodedPack,
		meta: DatasetMeta,
		likes: LikedTrack[] | null,
		origins: ArtistOrigin[] | null,
	): Promise<number>;
	/** Save the current dataset as a snapshot (before a replace). */
	snapshot(name: string): Promise<void>;
	/** Destructive confirm with the real numbers; true to go ahead. */
	confirmReplace(rowCount: number): Promise<boolean>;
	getPref(key: string): Promise<string | null>;
	setPref(key: string, value: string): void;
	feedback(kind: "success" | "warning"): void;
	now(): number;
}

export interface ImportResult {
	summary: ImportSummary;
	verdicts: FileVerdict[];
}

export interface ImportState {
	rows: StagedRow[];
	mode: ImportMode;
	importing: boolean;
	progress: IngestProgress | null;
	notice: string | null;
	error: string | null;
	result: ImportResult | null;
	/** Read the remembered mode. */
	init(): Promise<void>;
	stage(files: readonly PickedFile[]): Promise<void>;
	remove(key: string): void;
	clearStaged(): void;
	setMode(mode: ImportMode): void;
	/** Import the staged batch in the chosen mode. */
	importStaged(): Promise<void>;
	/** The bundled example: always a replace (snapshot and confirm first). */
	importExample(bytes: Uint8Array): Promise<void>;
}

function message(err: unknown): string {
	return err instanceof Error ? err.message : String(err);
}

export function createImportStore(env: ImportEnv) {
	/** Keys staged so far, including zips whose rows are their entries. */
	const stagedKeys = new Set<string>();

	return create<ImportState>((set, get) => {
		const commitRows = (rows: StagedRow[]) => set({ rows: relabel(rows) });

		/** Classify one row; failures mark just that row. */
		const classifyRow = async (key: string, source: ImportSource) => {
			let verdict: FileVerdict;
			try {
				verdict = await classifySource(env.deps, source);
			} catch (err) {
				verdict = {
					name: source.name,
					size: sourceSize(source),
					role: "unknown",
					reason: `Could not be read: ${message(err)}`,
					signature: null,
				};
			}
			commitRows(
				patchRow(get().rows, key, {
					verdict,
					signature: verdict.signature,
				}),
			);
		};

		/**
		 * Read a picked file: a zip becomes its Takeout entries, anything else
		 * one row; then each row gets its verdict. Sequential on purpose: the
		 * worker runs one call at a time anyway, and rows fill in one by one.
		 */
		const readPicked = async (file: PickedFile, key: string) => {
			let expanded: Awaited<ReturnType<typeof expandPicked>>;
			try {
				expanded = await expandPicked(env.deps, file);
			} catch (err) {
				commitRows(
					patchRow(get().rows, key, {
						verdict: {
							name: file.name,
							size: file.size ?? 0,
							role: "unknown",
							reason: `Could not be read: ${message(err)}`,
							signature: null,
						},
					}),
				);
				return;
			}
			if (expanded.kind === "library") {
				commitRows(
					patchRow(get().rows, key, {
						source: expanded.source,
						verdict: expanded.verdict,
						signature: expanded.verdict.signature,
					}),
				);
				return;
			}
			if (expanded.kind === "file") {
				commitRows(patchRow(get().rows, key, { source: expanded.source }));
				await classifyRow(key, expanded.source);
				return;
			}
			if (expanded.entries.length === 0) {
				commitRows(
					patchRow(get().rows, key, {
						verdict: {
							name: file.name,
							size: file.size ?? 0,
							role: "unknown",
							reason:
								"Zip archive without a Takeout watch history or playlist - skipped.",
							signature: null,
						},
					}),
				);
				return;
			}
			const entryRows: StagedRow[] = expanded.entries.map((source) => ({
				key: `${key}!${source.kind === "zipEntry" ? source.entry.name : source.name}`,
				parentKey: key,
				name: source.name,
				archiveName: file.name,
				source,
				verdict: null,
				signature: null,
				label: source.name,
			}));
			commitRows(replaceRow(get().rows, key, entryRows));
			for (const row of entryRows) {
				if (row.source) await classifyRow(row.key, row.source);
			}
		};

		const runAndCommit = async (
			items: Array<{ source: ImportSource; verdict: FileVerdict | null }>,
			mode: ImportMode,
		) => {
			set({
				importing: true,
				error: null,
				notice: null,
				result: null,
				progress: {
					phase: "read",
					fileIndex: 0,
					fileCount: items.length,
				},
			});
			const t0 = performance.now();
			let parsedAt = t0;
			try {
				const finish = await runImport(env.deps, items, {
					mode,
					before: env.currentMeta(),
					now: env.now(),
					onProgress: (progress) => {
						if (progress.phase === "persist") parsedAt = performance.now();
						set({ progress });
					},
				});
				if (!finish.ok) throw new Error(finish.message);
				const finishedAt = performance.now();
				const originsWritten = await env.commit(
					finish.pack,
					finish.meta,
					finish.likes,
					finish.origins,
				);
				const ms = (n: number) => `${Math.round(n)}ms`;
				perfLog(
					`import ${items.length} file(s), ${finish.meta.rowCount} rows: read+parse ${ms(parsedAt - t0)}, merge+encode ${ms(finishedAt - parsedAt)}, commit ${ms(performance.now() - finishedAt)}, total ${ms(performance.now() - t0)}`,
				);
				set({
					result: {
						summary: { ...finish.summary, originsWritten },
						verdicts: finish.verdicts,
					},
				});
				env.feedback("success");
			} catch (err) {
				await env.deps.call({ op: "dropPending" }).catch(() => {});
				set({ error: message(err) });
				env.feedback("warning");
			} finally {
				stagedKeys.clear();
				set({ importing: false, progress: null, rows: [] });
			}
		};

		/**
		 * Destructive path: snapshot first, then confirm with the real numbers.
		 * A snapshot turns "replace" from a one-way door into an undo. Returns
		 * false when the user backs out.
		 */
		const guardReplace = async (): Promise<boolean> => {
			const rowCount = env.currentMeta()?.rowCount ?? 0;
			if (rowCount === 0) return true;
			await env.snapshot(
				`Before replace - ${new Date(env.now()).toLocaleString()}`,
			);
			return env.confirmReplace(rowCount);
		};

		return {
			rows: [],
			mode: "add",
			importing: false,
			progress: null,
			notice: null,
			error: null,
			result: null,

			async init() {
				try {
					const saved = await env.getPref(IMPORT_MODE_KEY);
					set({ mode: saved === "replace" ? "replace" : "add" });
				} catch {
					// Unreadable prefs: the choice is just not remembered.
				}
			},

			async stage(files) {
				// Cheap pre-filter on name + size + mtime: stops one file being
				// staged twice before its head has been read.
				const fresh = files.filter((f) => !stagedKeys.has(pendingRow(f).key));
				if (fresh.length === 0) {
					if (files.length > 0) {
						set({
							error: null,
							notice: "Those files are already in this batch.",
						});
					}
					return;
				}
				set({ error: null, notice: null, result: null });
				const pending = fresh.map((f) => {
					const row = pendingRow(f);
					stagedKeys.add(row.key);
					return row;
				});
				commitRows([...get().rows, ...pending]);
				for (const [i, file] of fresh.entries()) {
					const row = pending[i];
					if (row) await readPicked(file, row.key);
				}
				// Signatures are known now: same bytes is the same export.
				const { rows, dropped } = collapseIdentical(get().rows);
				for (const key of new Set(
					get()
						.rows.filter((r) => !rows.includes(r))
						.map((r) => r.parentKey),
				)) {
					if (!rows.some((r) => r.parentKey === key)) stagedKeys.delete(key);
				}
				commitRows(rows);
				const notice = collapseNotice(dropped);
				if (notice) set({ notice });
			},

			remove(key) {
				const rows = get().rows.filter((r) => r.key !== key);
				const parent = get().rows.find((r) => r.key === key)?.parentKey;
				if (parent && !rows.some((r) => r.parentKey === parent)) {
					stagedKeys.delete(parent);
				}
				// The notice names specific rows; it stops being true once one goes.
				set({ notice: null });
				commitRows(rows);
			},

			clearStaged() {
				stagedKeys.clear();
				set({ rows: [], notice: null });
			},

			setMode(mode) {
				set({ mode });
				try {
					env.setPref(IMPORT_MODE_KEY, mode);
				} catch {
					// Not remembered; the import still uses it.
				}
			},

			async importStaged() {
				const { rows, mode, importing } = get();
				if (importing || rows.length === 0) return;
				const items = rows.flatMap((r) =>
					r.source ? [{ source: r.source, verdict: r.verdict }] : [],
				);
				if (mode === "replace" && !(await guardReplace())) return;
				await runAndCommit(items, mode);
			},

			async importExample(bytes) {
				if (get().importing) return;
				// Demo data is always a replace: mixing it into a real dataset
				// would poison the numbers.
				if (!(await guardReplace())) return;
				await runAndCommit(
					[
						{
							source: {
								kind: "memory",
								name: "example-watch-history.json",
								bytes,
							},
							verdict: null,
						},
					],
					"replace",
				);
			},
		};
	});
}
