/**
 * The two URL reads ingestion needs (host name, one query parameter), without
 * the `URL` global. The mobile worker runtime (react-native-worklets) has no
 * `URL`, so `new URL(...)` threw there and every row lost its video id, which
 * also changed its row id (found in M11: a phone import of the real export
 * shared only 328 of 56,300 ids with the web). Same answers as the WHATWG
 * parser for absolute `scheme://host/...` URLs, which is all Takeout writes;
 * anything else is "not a URL" (null), as when `new URL` throws.
 */

import { decodeUtf8, encodeUtf8 } from "../text/utf8";

// scheme "://" authority path? ("?" query)? ("#" fragment)?
const ABSOLUTE = /^[A-Za-z][A-Za-z0-9+.-]*:\/\/([^/?#\\]*)[^?#]*(?:\?([^#]*))?/;

/** WHATWG pre-processing: trim C0 controls and spaces, drop tabs and newlines. */
function clean(url: string): string {
	let start = 0;
	let end = url.length;
	while (start < end && url.charCodeAt(start) <= 0x20) start++;
	while (end > start && url.charCodeAt(end - 1) <= 0x20) end--;
	return url.slice(start, end).replace(/[\t\n\r]/g, "");
}

function parts(url: string): { host: string; query: string | null } | null {
	const match = ABSOLUTE.exec(clean(url));
	if (!match) return null;
	const authority = match[1] ?? "";
	const at = authority.lastIndexOf("@");
	const hostPort = at >= 0 ? authority.slice(at + 1) : authority;
	const host = hostPort.startsWith("[")
		? hostPort.slice(0, hostPort.indexOf("]") + 1)
		: hostPort.replace(/:\d*$/, "");
	if (host === "" || /[\s<>^|%]/.test(host)) return null;
	return { host: host.toLowerCase(), query: match[2] ?? null };
}

/** `new URL(url).hostname`, or null when it is not an absolute URL. */
export function urlHostname(url: string): string | null {
	return parts(url)?.host ?? null;
}

/** Lenient percent-decoding of form data (`+` is a space), as WHATWG does. */
function decodeFormComponent(text: string): string {
	const plain = text.replace(/\+/g, " ");
	if (!plain.includes("%")) return plain;
	const source = encodeUtf8(plain);
	const out = new Uint8Array(source.length);
	let n = 0;
	for (let i = 0; i < source.length; i++) {
		const byte = source[i] as number;
		if (byte === 0x25 && i + 2 < source.length) {
			const hex = String.fromCharCode(
				source[i + 1] as number,
				source[i + 2] as number,
			);
			if (/^[0-9A-Fa-f]{2}$/.test(hex)) {
				out[n++] = Number.parseInt(hex, 16);
				i += 2;
				continue;
			}
		}
		out[n++] = byte;
	}
	return decodeUtf8(out.subarray(0, n));
}

/**
 * `new URL(url).searchParams.get(name)`: the first value of `name` in the
 * query, or null when absent or when `url` is not an absolute URL.
 */
export function urlQueryParam(url: string, name: string): string | null {
	const query = parts(url)?.query;
	if (!query) return null;
	for (const pair of query.split("&")) {
		if (pair === "") continue;
		const eq = pair.indexOf("=");
		const key = decodeFormComponent(eq >= 0 ? pair.slice(0, eq) : pair);
		if (key === name) {
			return decodeFormComponent(eq >= 0 ? pair.slice(eq + 1) : "");
		}
	}
	return null;
}
