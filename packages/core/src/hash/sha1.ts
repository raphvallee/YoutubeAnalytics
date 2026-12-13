/**
 * Pure-JS SHA-1 port adapter (docs/MOBILE.md §2.2), synchronous inside.
 *
 * The mobile worker runtime has no `crypto.subtle`, so it hashes with
 * `@noble/hashes`. Scripts and tests use it too. The web keeps its
 * `crypto.subtle` adapter; both hash the WHATWG UTF-8 bytes of the input, so
 * they return the same hex for the same text.
 */

import { sha1 } from "@noble/hashes/legacy.js";
import { bytesToHex } from "@noble/hashes/utils.js";

import type { Sha1Hex } from "../ports";
import { encodeUtf8 } from "../text/utf8";

export function sha1HexSync(text: string): string {
	return bytesToHex(sha1(encodeUtf8(text)));
}

export const sha1HexNoble: Sha1Hex = (text) =>
	Promise.resolve(sha1HexSync(text));
