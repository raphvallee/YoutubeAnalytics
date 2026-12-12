/**
 * Cross-platform analytics golden (docs/MOBILE.md §7 M3 checkpoint, §8
 * "Cross-platform equality").
 *
 * One synthetic fixture, a fixed set of protocol requests and one pinned
 * digest of the answers. The core test computes the answers the way the web
 * analytics worker does (dashboard functions over the row array); the mobile
 * test runs its own engine path (pack encode, decode, dispatch). Both must
 * reach the same digest, which is what "the phone shows the web's numbers"
 * means in a test.
 *
 * Bucket boundaries are local-time, so both tests pin `TZ=UTC` first.
 */

import type { AnalyticsRequest } from "../analytics/protocol";
import { sha1HexSync } from "../hash/sha1";
import type { StreamRecord } from "../model/types";

export const GOLDEN_ROWS = 20_000;
export const GOLDEN_SEED = 0x5eed_2026;

/**
 * Pinned from `musicDashboard` / `videoDashboard` / `artistDashboard` /
 * `originPlays` over `syntheticStreams(GOLDEN_ROWS, GOLDEN_SEED)` in UTC. A
 * change here means analytics output changed: check it was intended on web
 * before re-pinning.
 */
export const ENGINE_GOLDEN_SHA1 = "9a345c74411b52cbee79f1202e41ab8b45632c0c";

const YEAR_2023 = { from: Date.UTC(2023, 0, 1), to: Date.UTC(2024, 0, 1) };

/** The requests the golden answers, derived from the fixture only. */
export function goldenRequests(records: readonly StreamRecord[]) {
	const firstArtist = records.find((r) => r.artistKey !== "")?.artistKey ?? "";
	// "All time" is the data span, as web resolveRange builds it.
	let min = Number.POSITIVE_INFINITY;
	let max = Number.NEGATIVE_INFINITY;
	for (const r of records) {
		if (r.ts < min) min = r.ts;
		if (r.ts > max) max = r.ts;
	}
	const ALL_TIME = { from: min, to: max };
	const requests: AnalyticsRequest[] = [
		{ name: "musicDashboard", range: ALL_TIME },
		{ name: "musicDashboard", range: YEAR_2023 },
		{ name: "videoDashboard", range: ALL_TIME, bucket: "month" },
		{ name: "videoDashboard", range: YEAR_2023, bucket: "week" },
		{
			name: "artistDashboard",
			range: ALL_TIME,
			artistKey: firstArtist,
			bucket: "month",
		},
		{ name: "originPlays" },
	];
	return requests;
}

/**
 * JSON with the protocol's non-JSON types spelled out (`Map`, `Set`,
 * non-finite numbers), so two equal answers always print the same text.
 */
export function stableStringify(value: unknown): string {
	return JSON.stringify(value, (_key, v: unknown) => {
		if (v instanceof Map) return { $map: [...v.entries()] };
		if (v instanceof Set) return { $set: [...v.values()] };
		if (typeof v === "number" && !Number.isFinite(v)) return `$num:${v}`;
		if (v === undefined) return "$undefined";
		return v;
	});
}

/** One SHA-1 per request, in `goldenRequests` order. */
export function goldenDigests(
	records: readonly StreamRecord[],
	answer: (request: AnalyticsRequest) => unknown,
): string[] {
	return goldenRequests(records).map((request) =>
		sha1HexSync(stableStringify(answer(request))),
	);
}

/** The digest pinned as {@link ENGINE_GOLDEN_SHA1}. */
export function goldenDigest(
	records: readonly StreamRecord[],
	answer: (request: AnalyticsRequest) => unknown,
): string {
	return sha1HexSync(goldenDigests(records, answer).join("\n"));
}
