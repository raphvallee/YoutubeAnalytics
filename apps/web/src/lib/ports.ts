/**
 * Web adapters for the core ports (docs/MOBILE.md §2.2). Each one keeps the
 * exact browser behavior the code had before the core package existed.
 */

import type { ByteSource, NewId, Prefs, Sha1Hex } from "@musalytics/core/ports";

/** SHA-1 through `crypto.subtle` (window and workers alike). */
export const sha1Hex: Sha1Hex = async (text) => {
	const digest = await crypto.subtle.digest(
		"SHA-1",
		new TextEncoder().encode(text),
	);
	return Array.from(new Uint8Array(digest), (b) =>
		b.toString(16).padStart(2, "0"),
	).join("");
};

/** Random access into a `File` / `Blob` without reading it whole. */
export function blobByteSource(blob: Blob): ByteSource {
	return {
		size: blob.size,
		read: async (offset, length) =>
			new Uint8Array(await blob.slice(offset, offset + length).arrayBuffer()),
	};
}

/**
 * Preferences in `localStorage`. Errors (private mode, storage disabled)
 * propagate, as direct `localStorage` calls did; callers that tolerate a
 * missing store keep their own try/catch.
 */
export const webPrefs: Prefs = {
	get: (key) => localStorage.getItem(key),
	set: (key, value) => {
		if (value === null) localStorage.removeItem(key);
		else localStorage.setItem(key, value);
	},
};

export const newId: NewId = () => crypto.randomUUID();
