/**
 * "Include in device backup" (Settings › Storage), OFF by default: the data
 * is personal and local-first, so it only goes to the user's cloud backup
 * when they ask. What it covers is in `storage/backup.ts`.
 */

import { Directory, Paths } from "expo-file-system";
import { defaultDatabaseDirectory } from "expo-sqlite";
import { AppState, Platform } from "react-native";
import { create } from "zustand";

import { DEVICE_BACKUP_KEY } from "@/storage/backup";
import { deleteBackupCopy, refreshBackupCopy } from "@/storage/backupNative";
import { openLibraryDatabase } from "@/storage/database";

import { BackupExclusionNative } from "../../modules/backup-exclusion";
import { getPrefs } from "./prefs";

interface BackupState {
	enabled: boolean;
	error: string | null;
	init(): Promise<void>;
	setEnabled(on: boolean): Promise<void>;
	/** Re-copy the library (on background, while on). */
	refresh(): Promise<void>;
}

/** iOS: keep packs and the live database out; only `backup/` may go in. */
function applyIosExclusions(): void {
	if (Platform.OS !== "ios" || !BackupExclusionNative) return;
	for (const dir of [
		new Directory(Paths.document, "packs"),
		new Directory(`file://${defaultDatabaseDirectory as string}`),
	]) {
		BackupExclusionNative.setExcluded(dir.uri, true);
	}
}

let initing: Promise<void> | null = null;

export const useBackupStore = create<BackupState>((set, get) => ({
	enabled: false,
	error: null,

	init() {
		initing ??= (async () => {
			const prefs = await getPrefs();
			set({ enabled: prefs.get(DEVICE_BACKUP_KEY) === "1" });
			try {
				applyIosExclusions();
			} catch (err) {
				console.warn("[backup] exclusions:", err);
			}
		})();
		initing.catch(() => {
			initing = null;
		});
		return initing;
	},

	async setEnabled(on) {
		set({ enabled: on, error: null });
		(await getPrefs()).set(DEVICE_BACKUP_KEY, on ? "1" : null);
		try {
			if (on) await refreshBackupCopy(await openLibraryDatabase());
			else deleteBackupCopy();
		} catch (err) {
			set({ error: err instanceof Error ? err.message : String(err) });
		}
	},

	async refresh() {
		if (!get().enabled) return;
		try {
			await refreshBackupCopy(await openLibraryDatabase());
		} catch (err) {
			set({ error: err instanceof Error ? err.message : String(err) });
		}
	},
}));

/** Keep the copy current: refresh each time the app leaves the foreground. */
export function startBackupWatch(): () => void {
	void useBackupStore.getState().init();
	const sub = AppState.addEventListener("change", (state) => {
		if (state === "background") void useBackupStore.getState().refresh();
	});
	return () => sub.remove();
}
