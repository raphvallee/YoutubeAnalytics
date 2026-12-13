import type { AnalyticsRequest } from "@musalytics/core/analytics/protocol";
import { act, renderHook, waitFor } from "@testing-library/react-native";

import { CACHE_LIMIT, createAnalyticsClient } from "../analyticsClient";
import { useAnalytics } from "../useAnalytics";
import type { EngineCall } from "../worker/engineCore";

jest.mock("../client", () => ({ analytics: null }));

/** A transport that answers on demand, echoing the asked generation. */
function deferredTransport() {
	const calls: { call: EngineCall; resolve: (generation?: number) => void }[] =
		[];
	const transport = (call: EngineCall) =>
		new Promise<unknown>((resolve) => {
			calls.push({
				call,
				resolve: (generation) =>
					resolve({
						generation:
							generation ?? (call.op === "query" ? call.generation : 0),
						value: { answer: JSON.stringify(call) },
						ms: 1,
					}),
			});
		});
	return { calls, transport };
}

const music = (
	from: number,
): AnalyticsRequest & { name: "musicDashboard" } => ({
	name: "musicDashboard",
	range: { from, to: from + 1 },
});

describe("analytics client", () => {
	it("de-duplicates identical in-flight requests and caches the answer", async () => {
		const { calls, transport } = deferredTransport();
		const client = createAnalyticsClient(transport);
		const p1 = client.runAnalytics(music(1));
		const p2 = client.runAnalytics(music(1));
		expect(p1).toBe(p2);
		expect(calls).toHaveLength(1);
		calls[0]?.resolve();
		const value = await p1;
		expect(await client.runAnalytics(music(1))).toBe(value);
		expect(calls).toHaveLength(1);
	});

	it("bounds the cache to 24 entries, oldest out first", async () => {
		const transport = async (call: EngineCall) => ({
			generation: call.op === "query" ? call.generation : 0,
			value: call,
			ms: 0,
		});
		const client = createAnalyticsClient(transport);
		for (let i = 0; i < CACHE_LIMIT + 5; i++)
			await client.runAnalytics(music(i));
		expect(client.cacheSize()).toBe(CACHE_LIMIT);
	});

	it("never caches an answer computed against an older generation", async () => {
		const { calls, transport } = deferredTransport();
		const client = createAnalyticsClient(transport);
		const listener = jest.fn();
		client.subscribeAnalyticsGeneration(listener);
		const stale = client.runAnalytics(music(1));
		const swap = jest.fn(async () => {});
		await client.invalidateAnalytics(swap);
		expect(swap).toHaveBeenCalledWith(1);
		expect(listener).toHaveBeenCalledTimes(1);
		calls[0]?.resolve(0);
		await stale;
		expect(client.cacheSize()).toBe(0);
		// The next ask goes to the engine again, tagged with generation 1.
		void client.runAnalytics(music(1));
		expect(calls).toHaveLength(2);
		expect(calls[1]?.call).toMatchObject({ op: "query", generation: 1 });
	});

	it("rejects when the engine throws, and a retry asks again", async () => {
		let fail = true;
		const client = createAnalyticsClient(async (call) => {
			if (fail) throw new Error("engine died");
			return {
				generation: (call as { generation: number }).generation,
				value: 1,
				ms: 0,
			};
		});
		await expect(client.runAnalytics(music(1))).rejects.toThrow("engine died");
		fail = false;
		await expect(client.runAnalytics(music(1))).resolves.toBe(1);
	});
});

describe("useAnalytics", () => {
	it("shows a skeleton first, then keeps old data while refreshing", async () => {
		const { calls, transport } = deferredTransport();
		const client = createAnalyticsClient(transport);
		const { result, rerender } = await renderHook(
			({ request }: { request: ReturnType<typeof music> }) =>
				useAnalytics<"musicDashboard">(request, client),
			{ initialProps: { request: music(1) } },
		);
		expect(result.current).toMatchObject({
			data: null,
			pending: true,
			refreshing: false,
		});
		await act(async () => calls[0]?.resolve());
		await waitFor(() => expect(result.current.pending).toBe(false));
		const first = result.current.data;
		expect(first).not.toBeNull();

		await rerender({ request: music(2) });
		expect(result.current).toMatchObject({
			data: first,
			pending: false,
			refreshing: true,
		});
		await act(async () => calls[1]?.resolve());
		await waitFor(() => expect(result.current.refreshing).toBe(false));
		expect(result.current.data).not.toBe(first);

		// A dataset swap drops stale numbers and goes back to a skeleton.
		await act(async () => client.invalidateAnalytics());
		expect(result.current).toMatchObject({ data: null, pending: true });
	});
});
