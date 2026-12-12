/**
 * The file I/O pump of the import (docs/MOBILE.md §2.3, §2.5 step 3).
 *
 * Reads `[start, end)` of a `ByteSource` in fixed chunks and hands each one to
 * `onChunk`, awaiting it before the next hand-off: the worker's answer is the
 * back-pressure. One read runs ahead while the worker parses the previous
 * chunk, so at most two chunks are in memory at any time, whatever the file
 * size.
 */

import type { ByteSource } from "@musalytics/core/ports";

/** 4MB, the chunk size the plan fixes for the RN to worker hand-off. */
export const CHUNK_BYTES = 4 * 1024 * 1024;

export async function pumpRange(
	source: ByteSource,
	start: number,
	end: number,
	onChunk: (bytes: Uint8Array, final: boolean) => Promise<boolean | undefined>,
	chunkBytes = CHUNK_BYTES,
): Promise<void> {
	const read = (at: number) =>
		at < end ? source.read(at, Math.min(chunkBytes, end - at)) : null;
	let at = start;
	let next = read(at);
	while (next !== null) {
		const bytes = await next;
		if (bytes.length === 0) {
			throw new Error("The file ended early while it was being read.");
		}
		at += bytes.length;
		next = read(at);
		// `false` from the consumer stops the pump (the file failed to parse).
		const more = await onChunk(bytes, at >= end);
		if (more === false) {
			if (next) await next.catch(() => {});
			return;
		}
	}
}

/** A standalone ArrayBuffer of exactly these bytes (what crosses runtimes). */
export function toTransferable(bytes: Uint8Array): ArrayBuffer {
	if (
		bytes.byteOffset === 0 &&
		bytes.byteLength === bytes.buffer.byteLength &&
		bytes.buffer instanceof ArrayBuffer
	) {
		return bytes.buffer;
	}
	return bytes.slice().buffer as ArrayBuffer;
}

/** A `ByteSource` over bytes already in memory (the bundled example). */
export function memoryByteSource(bytes: Uint8Array): ByteSource {
	return {
		size: bytes.length,
		read: async (offset, length) =>
			bytes.slice(offset, Math.min(bytes.length, offset + length)),
	};
}
