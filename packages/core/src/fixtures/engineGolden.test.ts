// Bucket boundaries are local-time: pin the zone before any Date work.
(
	globalThis as unknown as { process: { env: Record<string, string> } }
).process.env.TZ = "UTC";

import { describe, expect, it } from "vitest";

import { answerAnalytics } from "../analytics/dispatch";
import { decodePack, encodePack } from "../codec/datasetPack";
import {
	ENGINE_GOLDEN_SHA1,
	GOLDEN_ROWS,
	GOLDEN_SEED,
	goldenDigest,
} from "./engineGolden";
import { syntheticStreams } from "./synthetic";

describe("engine golden (web path)", () => {
	const records = syntheticStreams(GOLDEN_ROWS, GOLDEN_SEED);

	it("is deterministic", () => {
		expect(syntheticStreams(500, 7)).toEqual(syntheticStreams(500, 7));
		expect(records).toHaveLength(GOLDEN_ROWS);
	});

	it("matches the pinned digest", () => {
		const digest = goldenDigest(records, (request) =>
			answerAnalytics({ records, likes: [] }, request, null),
		);
		expect(digest).toBe(ENGINE_GOLDEN_SHA1);
	});

	it("survives a pack round trip unchanged", () => {
		expect(decodePack(encodePack(records))).toEqual(records);
	});
});
