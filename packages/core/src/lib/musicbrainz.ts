/**
 * Shared MusicBrainz helpers used by artist-origin lookup (Phase 7).
 */

import { abortError } from "../ports";

export const MB_MIN_INTERVAL_MS = 1000;

export function sleep(ms: number, signal?: AbortSignal): Promise<void> {
	return new Promise((resolve, reject) => {
		const t = setTimeout(resolve, ms);
		signal?.addEventListener(
			"abort",
			() => {
				clearTimeout(t);
				reject(abortError());
			},
			{ once: true },
		);
	});
}
