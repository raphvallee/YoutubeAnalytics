/**
 * Mobile adapters for the core ports (docs/MOBILE.md §2.2).
 *
 * - SHA-1: `@noble/hashes` through core's `sha1HexNoble`, pure JS, so the same
 *   function also runs inside the worker runtime. Ids match the web's
 *   `crypto.subtle` ids byte for byte.
 * - ByteSource: an expo-file-system `FileHandle`, random access without
 *   reading the file whole.
 * - newId: `expo-crypto` `randomUUID`.
 * - Prefs: the SQLite `settings` table, see `storage/prefs.ts`.
 */

import { sha1HexNoble } from "@musalytics/core/hash/sha1";
import type { ByteSource, NewId, Sha1Hex } from "@musalytics/core/ports";
import { randomUUID } from "expo-crypto";
import { type File, FileMode } from "expo-file-system";

export const sha1Hex: Sha1Hex = sha1HexNoble;

export const newId: NewId = () => randomUUID();

export interface ClosableByteSource extends ByteSource {
	close(): void;
}

/**
 * Random-access reads through one `FileHandle`. Reads are serialized (the
 * handle has a single offset), and reading past the end returns the bytes
 * that exist, as the port requires.
 */
export function fileByteSource(file: File): ClosableByteSource {
	const handle = file.open(FileMode.ReadOnly);
	const size = handle.size ?? file.size;
	let queue: Promise<unknown> = Promise.resolve();
	return {
		size,
		read(offset, length) {
			const next = queue.then(async () => {
				if (offset >= size || length <= 0) return new Uint8Array(0);
				handle.offset = offset;
				return handle.readBytes(Math.min(length, size - offset));
			});
			queue = next.catch(() => {});
			return next;
		},
		close: () => handle.close(),
	};
}
