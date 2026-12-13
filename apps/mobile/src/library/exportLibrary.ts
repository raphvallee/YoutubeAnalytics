/**
 * Library export (docs/MOBILE.md §6.9): the committed pack, likes, the
 * artist-origin cache and the dataset meta as one file (core
 * `codec/libraryFile.ts`), handed to the system share sheet. On iOS the sheet
 * carries "Save to Files"; on Android the sharesheet reaches Drive, Files,
 * Nearby Share and mail. Importing it back goes through the normal import
 * (Choose files, or "Open with" Musalytics), which recognizes the file.
 *
 * The RN runtime only reads the pack file and the SQLite rows; the zip and
 * its checksums are built on the worker runtime (`libraryEncode`).
 */

import {
	LIBRARY_MIME,
	libraryFileName,
} from "@musalytics/core/codec/libraryFile";
import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { Platform } from "react-native";

import { perfLog } from "@/engine/perf";
import { callEngine } from "@/engine/runtime";
import { useDatasetStore } from "@/state/dataset";
import { openLibraryDatabase } from "@/storage/database";
import { readLikes } from "@/storage/likes";
import { readOrigins } from "@/storage/origins";
import { STREAMS } from "@/storage/packFiles";
import { nativePackFiles } from "@/storage/packFilesNative";
import { INSTALLED_VERSION } from "@/update/store";

export interface ExportedLibrary {
	file: File;
	bytes: number;
	ms: number;
}

/** Write the library export file into the cache directory. */
export async function writeLibraryFile(
	createdAt = Date.now(),
): Promise<ExportedLibrary> {
	const t0 = performance.now();
	const db = await openLibraryDatabase();
	const files = nativePackFiles();
	const { meta, packGeneration } = useDatasetStore.getState();
	const pack =
		packGeneration !== null && files.exists(STREAMS)
			? await files.read(STREAMS)
			: null;
	const [likes, origins] = await Promise.all([readLikes(db), readOrigins(db)]);
	const answer = await callEngine<{ bytes: ArrayBuffer; ms: number }>({
		op: "libraryEncode",
		pack: pack === null ? null : (pack.buffer as ArrayBuffer),
		meta,
		likes,
		origins,
		createdAt,
		app: {
			platform: Platform.OS === "ios" ? "ios" : "android",
			version: INSTALLED_VERSION,
		},
	});
	const file = new File(Paths.cache, libraryFileName(createdAt));
	file.create({ overwrite: true });
	file.write(new Uint8Array(answer.bytes));
	const ms = performance.now() - t0;
	perfLog(
		`library export ${answer.bytes.byteLength} bytes: encode ${Math.round(answer.ms)}ms, total ${Math.round(ms)}ms`,
	);
	return { file, bytes: answer.bytes.byteLength, ms };
}

/** Export and open the share sheet. */
export async function shareLibraryFile(): Promise<ExportedLibrary> {
	const exported = await writeLibraryFile();
	await Sharing.shareAsync(exported.file.uri, {
		mimeType: LIBRARY_MIME,
		UTI: "public.zip-archive",
		dialogTitle: "Export library",
	});
	return exported;
}
