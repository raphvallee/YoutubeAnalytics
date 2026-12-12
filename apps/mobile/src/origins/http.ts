/**
 * The app's `LookupDeps` (src/origins/lookup.ts): `fetch` with a meaningful
 * User-Agent and a native timer for pacing. MusicBrainz asks API clients to
 * identify themselves with an app name, version and contact
 * (https://musicbrainz.org/doc/MusicBrainz_API/Rate_Limiting); browsers cannot
 * set the header, the app can (docs/MOBILE.md §2.6).
 */

import { abortError } from "@musalytics/core/ports";
import Constants from "expo-constants";

import { OriginLookupNative } from "../../modules/origin-lookup";
import type { LookupDeps } from "./lookup";

export const CONTACT_URL = "https://github.com/raphvallee/YoutubeAnalytics";

export function userAgent(version: string): string {
	return `Musalytics/${version} ( ${CONTACT_URL} )`;
}

const USER_AGENT = userAgent(Constants.expoConfig?.version ?? "0.0.0");

/** Requests sent this app run (dev screen and the switch-off check). */
let requestCount = 0;
export function originRequestCount(): number {
	return requestCount;
}

/** Wait on the native timer (JS timers pause in the background). */
export function abortableSleep(
	ms: number,
	signal: AbortSignal,
	timer: (ms: number) => Promise<void> = (t) =>
		OriginLookupNative
			? OriginLookupNative.sleep(t)
			: new Promise((resolve) => setTimeout(resolve, t)),
): Promise<void> {
	if (signal.aborted) return Promise.reject(abortError());
	return new Promise((resolve, reject) => {
		const onAbort = () => reject(abortError());
		signal.addEventListener("abort", onAbort, { once: true });
		timer(ms).then(() => {
			signal.removeEventListener("abort", onAbort);
			if (signal.aborted) reject(abortError());
			else resolve();
		}, reject);
	});
}

export const appLookupDeps: LookupDeps = {
	async getJson(url, signal) {
		if (signal.aborted) throw abortError();
		requestCount += 1;
		console.log(`[origins] request #${requestCount} ${new URL(url).host}`);
		const res = await fetch(url, {
			signal,
			headers: { Accept: "application/json", "User-Agent": USER_AGENT },
		});
		if (!res.ok) {
			console.log(
				`[origins] request #${requestCount} answered ${res.status} (rate limit ${res.headers.get("x-ratelimit-remaining") ?? "?"} / ${res.headers.get("x-ratelimit-limit") ?? "?"}, retry-after ${res.headers.get("retry-after") ?? "-"})`,
			);
		}
		return { status: res.status, json: res.ok ? await res.json() : null };
	},
	sleep: abortableSleep,
	now: () => Date.now(),
};
