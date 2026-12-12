/**
 * Library export on the website (docs/MOBILE.md §6.9): the whole library -
 * stream rows, likes, the artist-origin cache and the dataset meta - as one
 * file a phone (or another browser) can import. Runs in the ingestion worker,
 * which reads IndexedDB itself, so encoding never touches the UI thread.
 *
 * Importing goes through the normal import batch: the worker classifies a
 * library file by its manifest and merges it like any other file.
 */

import { encodePack } from "@musalytics/core/codec/datasetPack";
import {
	encodeLibraryFile,
	libraryFileName,
} from "@musalytics/core/codec/libraryFile";

import pkg from "../../package.json";
import { db, getDatasetMeta } from "./db";

export interface LibraryExport {
	name: string;
	bytes: Uint8Array<ArrayBuffer>;
	counts: { streams: number; likes: number; origins: number };
}

export async function exportLibrary(createdAt: number): Promise<LibraryExport> {
	const [records, likes, origins, meta] = await db.transaction(
		"r",
		[db.streams, db.likes, db.artistOrigins, db.meta],
		() =>
			Promise.all([
				db.streams.orderBy("ts").toArray(),
				db.likes.toArray(),
				db.artistOrigins.toArray(),
				getDatasetMeta(),
			]),
	);
	const bytes = encodeLibraryFile({
		pack: encodePack(records),
		meta: meta ?? null,
		likes,
		origins,
		createdAt,
		app: { platform: "web", version: pkg.version },
	});
	return {
		name: libraryFileName(createdAt),
		bytes: bytes as Uint8Array<ArrayBuffer>,
		counts: {
			streams: records.length,
			likes: likes.length,
			origins: origins.length,
		},
	};
}
