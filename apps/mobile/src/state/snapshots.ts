/**
 * Snapshot compare selection for the Music tab (web Phase 6,
 * `apps/web/src/state/snapshots.ts`).
 *
 * As on web, this store knows WHICH snapshot is selected, never its rows.
 * Selecting one reads its pack file natively and hands the bytes to the
 * engine (`loadSnapshot`); the compare request is then answered on the worker.
 * The engine drops the loaded snapshot whenever the dataset is replaced, so
 * `loadedGeneration` records which analytics generation the engine's copy
 * belongs to, and the page asks for compare only when it matches.
 */

import { create } from "zustand";
import { analytics } from "@/engine/client";
import { callEngine } from "@/engine/runtime";
import { openLibraryDatabase } from "@/storage/database";
import { snapshotPack } from "@/storage/packFiles";
import { nativePackFiles } from "@/storage/packFilesNative";
import { listSnapshots, type SnapshotRow } from "@/storage/snapshots";

interface SnapshotsState {
	list: SnapshotRow[];
	/** Snapshot selected for compare, null = compare off. */
	active: SnapshotRow | null;
	/** Analytics generation the engine's snapshot rows were loaded under. */
	loadedGeneration: number | null;
	reload(): Promise<void>;
	select(id: string | null): Promise<void>;
}

const files = nativePackFiles();
let seq = 0;

async function loadIntoEngine(row: SnapshotRow): Promise<number> {
	const name = snapshotPack(row.id);
	const bytes = files.exists(name) ? await files.read(name) : null;
	const generation = analytics.analyticsGeneration();
	await callEngine({
		op: "loadSnapshot",
		id: row.id,
		bytes: bytes === null ? null : (bytes.buffer as ArrayBuffer),
	});
	return generation;
}

export const useSnapshotsStore = create<SnapshotsState>((set, get) => ({
	list: [],
	active: null,
	loadedGeneration: null,

	async reload() {
		const my = ++seq;
		const db = await openLibraryDatabase();
		const list = await listSnapshots(db);
		if (my !== seq) return;
		const current = get().active;
		const active =
			current && list.some((s) => s.id === current.id) ? current : null;
		set({ list, active, ...(active ? {} : { loadedGeneration: null }) });
	},

	async select(id) {
		const my = ++seq;
		if (id === null) {
			set({ active: null, loadedGeneration: null });
			return;
		}
		const row = get().list.find((s) => s.id === id);
		if (!row) return;
		set({ active: row, loadedGeneration: null });
		const generation = await loadIntoEngine(row);
		if (my !== seq) return;
		set({ loadedGeneration: generation });
	},
}));

// A dataset swap clears the engine's snapshot; load it again for the new
// generation so compare keeps working after an import.
analytics.subscribeAnalyticsGeneration(() => {
	const { active } = useSnapshotsStore.getState();
	if (active === null) return;
	useSnapshotsStore.setState({ loadedGeneration: null });
	void useSnapshotsStore.getState().select(active.id);
});
