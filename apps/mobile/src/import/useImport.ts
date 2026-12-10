/**
 * The app's import store, wired to the platform: the worker engine,
 * expo-file-system `FileHandle`s, the commit protocol, pack-copy snapshots,
 * the native destructive dialog and expo-haptics.
 */

import { File } from "expo-file-system";
import * as Haptics from "expo-haptics";
import { Alert } from "react-native";
import { callEngine } from "@/engine/runtime";
import { fileByteSource, newId } from "@/lib/ports";
import { useDatasetStore } from "@/state/dataset";
import { getPrefs } from "@/state/prefs";
import { openLibraryDatabase } from "@/storage/database";
import { nativePackFiles } from "@/storage/packFilesNative";
import { saveSnapshot } from "@/storage/snapshots";
import type { PickedFile } from "./sources";
import { createImportStore } from "./store";

function confirmReplace(rowCount: number): Promise<boolean> {
	return new Promise((resolve) => {
		Alert.alert(
			"Replace the current dataset?",
			`${rowCount.toLocaleString()} streams will be discarded.\n\nA snapshot has been saved, so you can restore it from Snapshots.`,
			[
				{ text: "Cancel", style: "cancel", onPress: () => resolve(false) },
				{
					text: "Replace",
					style: "destructive",
					onPress: () => resolve(true),
				},
			],
			{ cancelable: true, onDismiss: () => resolve(false) },
		);
	});
}

export const useImportStore = createImportStore({
	deps: {
		call: (call) => callEngine(call),
		open: (uri) => fileByteSource(new File(uri)),
	},
	currentMeta: () => useDatasetStore.getState().meta,
	commit: (pack, meta, likes) =>
		useDatasetStore.getState().commitPending(pack, meta, likes),
	snapshot: async (name) => {
		await saveSnapshot(
			{
				db: await openLibraryDatabase(),
				files: nativePackFiles(),
				newId,
				now: Date.now,
			},
			name,
		);
	},
	confirmReplace,
	getPref: async (key) => (await getPrefs()).get(key),
	setPref: (key, value) => {
		void getPrefs().then((prefs) => prefs.set(key, value));
	},
	feedback: (kind) => {
		void Haptics.notificationAsync(
			kind === "success"
				? Haptics.NotificationFeedbackType.Success
				: Haptics.NotificationFeedbackType.Warning,
		).catch(() => {});
	},
	now: Date.now,
});

/** A picked or incoming URI as a `PickedFile` (name and size from the OS). */
export function pickedFromUri(uri: string): PickedFile {
	const file = new File(uri);
	let name = "";
	let size: number | null = null;
	try {
		name = file.name;
		size = file.size;
	} catch {
		// Some providers refuse metadata; the import still reads the bytes.
	}
	if (!name) {
		const last = decodeURIComponent(uri.split("/").pop() ?? "");
		name = last || "file";
	}
	return { uri, name, size, lastModified: null };
}
