import {
	ENGINE_GOLDEN_SHA1,
	GOLDEN_ROWS,
	GOLDEN_SEED,
	goldenDigest,
} from "@musalytics/core/fixtures/engineGolden";
import { syntheticStreams } from "@musalytics/core/fixtures/synthetic";

import {
	type EngineCall,
	encodeDataset,
	engineCall,
	type QueryAnswer,
} from "../worker/engineCore";
import { ENGINE_SOURCE } from "../worker/engineSource.generated";

/**
 * The shared golden (docs/MOBILE.md §7 M3 checkpoint): the same fixture and
 * requests as `packages/core/src/fixtures/engineGolden.test.ts` (the web
 * path), answered through the mobile engine path: pack encode, ArrayBuffer
 * hand-off, decode on the engine, dispatch. Run twice: against the engine
 * module, and against the generated bundle the worker runtime evaluates.
 */
describe.each([
	["engine module", () => engineCall],
	[
		"evaluated worker bundle",
		() => {
			const scope: { __musalyticsEngine?: { engineCall: typeof engineCall } } =
				{};
			// The bundle publishes on `globalThis`; give it a private one.
			new Function("globalThis", ENGINE_SOURCE)(scope);
			if (!scope.__musalyticsEngine) throw new Error("bundle did not publish");
			return scope.__musalyticsEngine.engineCall;
		},
	],
])("engine golden: %s", (_name, load) => {
	it("runs in UTC like the core golden (jest.config.js sets TZ)", () => {
		expect(new Date(Date.UTC(2024, 6, 1)).getTimezoneOffset()).toBe(0);
	});

	it("answers exactly like the web path", () => {
		const call = load() as (c: EngineCall) => unknown;
		const records = syntheticStreams(GOLDEN_ROWS, GOLDEN_SEED);
		const pack = encodeDataset(records);
		call({ op: "loadPack", bytes: pack.bytes.slice(0), generation: 7 });
		const digest = goldenDigest(records, (request) => {
			const answer = call({
				op: "query",
				generation: 7,
				request,
			}) as QueryAnswer;
			expect(answer.generation).toBe(7);
			return answer.value;
		});
		expect(digest).toBe(ENGINE_GOLDEN_SHA1);
	});
});
