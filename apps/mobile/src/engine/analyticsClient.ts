/**
 * RN-runtime client for the engine's analytics (docs/MOBILE.md §2.3), a port
 * of the web `apps/web/src/analytics/analyticsClient.ts`:
 *
 * 1. **A result cache keyed by request + generation**, bounded to 24 entries,
 *    so Music -> Videos -> Music answers the second visit from memory.
 * 2. **In-flight de-duplication**: two identical asks in the same tick share
 *    one engine call and one promise.
 * 3. **The dataset generation**, which components subscribe to so they re-ask
 *    when the rows change. The engine echoes the generation each answer was
 *    computed against; an answer for a generation the UI has moved past
 *    resolves its caller but is never cached.
 *
 * Only the transport differs from web: `runOnRuntimeAsync` through
 * `callEngine` instead of `postMessage`, so there are no message ids. The
 * worker runtime runs calls one at a time in order, which is what makes the
 * generation echo meaningful.
 *
 * The client is a factory so tests can give it a fake transport; the app uses
 * the default instance exported at the bottom.
 */

import type {
	AnalyticsRequest,
	RequestFor,
	ResultFor,
} from "@musalytics/core/analytics/protocol";

import type { EngineCall, QueryAnswer } from "./worker/engineCore";

/** Results kept in memory. Small: one entry per range the user visited. */
export const CACHE_LIMIT = 24;

export type EngineTransport = (call: EngineCall) => Promise<unknown>;

export interface AnalyticsClient {
	runAnalytics<K extends AnalyticsRequest["name"]>(
		request: RequestFor<K>,
	): Promise<ResultFor<K>>;
	/**
	 * Mark everything cached as stale and bump the generation. `swap` runs
	 * between the bump and the notification: it is where the caller hands the
	 * engine the new rows (tagged with the new generation), so it is queued
	 * on the worker before any re-ask the notification triggers.
	 */
	invalidateAnalytics(
		swap?: (generation: number) => Promise<unknown>,
	): Promise<void>;
	analyticsGeneration(): number;
	subscribeAnalyticsGeneration(listener: () => void): () => void;
	/** Number of results in the cache (tests and the dev screen). */
	cacheSize(): number;
}

export function createAnalyticsClient(
	transport: EngineTransport,
): AnalyticsClient {
	let generation = 0;
	const cache = new Map<string, unknown>();
	const inflight = new Map<string, Promise<unknown>>();
	const listeners = new Set<() => void>();

	function remember(key: string, value: unknown): void {
		cache.set(key, value);
		while (cache.size > CACHE_LIMIT) {
			const oldest = cache.keys().next();
			if (oldest.done) break;
			cache.delete(oldest.value);
		}
	}

	return {
		runAnalytics<K extends AnalyticsRequest["name"]>(
			request: RequestFor<K>,
		): Promise<ResultFor<K>> {
			const asked = generation;
			const key = `${asked}:${request.name}:${JSON.stringify(request)}`;
			const hit = cache.get(key);
			if (hit !== undefined) return Promise.resolve(hit as ResultFor<K>);
			const already = inflight.get(key);
			if (already) return already as Promise<ResultFor<K>>;

			const promise = transport({
				op: "query",
				generation: asked,
				request,
			}).then(
				(raw) => {
					const answer = raw as QueryAnswer;
					inflight.delete(key);
					// Computed from rows the UI has replaced: hand it to the
					// caller (it has moved on and will ignore it), do not cache.
					if (answer.generation === generation) remember(key, answer.value);
					return answer.value as ResultFor<K>;
				},
				(err: unknown) => {
					inflight.delete(key);
					throw err instanceof Error ? err : new Error(String(err));
				},
			);
			inflight.set(key, promise);
			return promise;
		},

		async invalidateAnalytics(swap) {
			generation += 1;
			cache.clear();
			inflight.clear();
			const pending = swap?.(generation);
			for (const listener of listeners) listener();
			await pending;
		},

		analyticsGeneration: () => generation,

		subscribeAnalyticsGeneration(listener) {
			listeners.add(listener);
			return () => {
				listeners.delete(listener);
			};
		},

		cacheSize: () => cache.size,
	};
}
