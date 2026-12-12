/**
 * Incoming system URLs, before the router sees them (docs/MOBILE.md §2.5
 * step 1). "Open with" on Android hands the app a `content://` URI, "Open in"
 * on iOS a `file://` URL: neither is a route, so they are parked in the
 * incoming-files store and the user lands on the Library tab, which stages
 * them. With `SHARE_TARGET_ENABLED`, share-sheet payloads arrive the same way.
 * Never throws: a bad URL goes to the Library rather than a crash.
 */

import { SHARE_TARGET_ENABLED } from "@/constants/features";
import { isFileUri, useIncomingFiles } from "@/import/incoming";

async function sharedFileUris(): Promise<string[]> {
	const { getResolvedSharedPayloadsAsync, clearSharedPayloads } = await import(
		"expo-sharing"
	);
	const payloads = await getResolvedSharedPayloadsAsync();
	clearSharedPayloads();
	return payloads.flatMap((p) =>
		p.contentType !== "text" && p.contentUri ? [p.contentUri] : [],
	);
}

export async function redirectSystemPath({
	path,
}: {
	path: string;
	initial: boolean;
}): Promise<string> {
	try {
		if (isFileUri(path)) {
			useIncomingFiles.getState().push([path]);
			return "/library";
		}
		if (SHARE_TARGET_ENABLED && /^[a-z]+:\/\/expo-sharing/i.test(path)) {
			useIncomingFiles.getState().push(await sharedFileUris());
			return "/library";
		}
		return path;
	} catch {
		return "/library";
	}
}
