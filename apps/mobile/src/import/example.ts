/**
 * The bundled example export: the same file the website serves as
 * `public/dev/example-watch-history.json`, bundled into the app so "Load
 * example" works offline (docs/MOBILE.md §4).
 */

import { encodeUtf8 } from "@musalytics/core/text/utf8";

import example from "../../../web/public/dev/example-watch-history.json";

/** The example as file bytes, ready for the import pipeline. */
export function exampleBytes(): Uint8Array {
	return encodeUtf8(JSON.stringify(example));
}
