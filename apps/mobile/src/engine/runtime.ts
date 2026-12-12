/**
 * Worker runtime host (docs/MOBILE.md §2.3, fallback B).
 *
 * One long-lived `react-native-worklets` worker runtime owns the dataset. The
 * RN runtime talks to it only through `callEngine`, which ships one
 * serializable `EngineCall` and resolves with the engine's answer.
 *
 * Legacy (eval) mode: a worker runtime cannot import modules, so the engine
 * and the parts of `@musalytics/core` it uses are pre-bundled into one script
 * (`bun run engine`, see scripts/build-engine.ts). The runtime's initializer
 * evaluates that script once, which publishes `__musalyticsEngine` on the
 * worker's global object; every call is a two-line worklet that forwards to
 * it. Core itself carries no `'worklet'` directives.
 */

import {
	createWorkletRuntime,
	runOnRuntimeAsync,
	type WorkletRuntime,
} from "react-native-worklets";
import type { EngineCall } from "./worker/engineCore";
import { ENGINE_SOURCE } from "./worker/engineSource.generated";

interface EngineGlobal {
	__musalyticsEngine?: { engineCall: (call: EngineCall) => unknown };
}

let runtime: WorkletRuntime | null = null;
/** How long creating the runtime blocked the JS thread (dev screen). */
export let runtimeCreateMs: number | null = null;

/**
 * Create the runtime now. Creation runs the initializer (evaluating the
 * engine bundle) synchronously on the calling thread, so the app does it
 * behind the splash screen rather than on a user's first tap.
 */
export function ensureRuntime(): WorkletRuntime {
	if (runtime) return runtime;
	const source = ENGINE_SOURCE;
	const t0 = performance.now();
	runtime = createWorkletRuntime({
		name: "musalytics-engine",
		initializer: () => {
			"worklet";
			// Indirect eval (global scope, where the bundle publishes). This is
			// the one place the app evaluates code, and it is the app's own
			// committed bundle, never anything fetched at runtime.
			// biome-ignore lint/security/noGlobalEval: evaluates the engine bundle
			const indirectEval = eval;
			indirectEval(source);
		},
	});
	runtimeCreateMs = performance.now() - t0;
	return runtime;
}

/** Run one engine call on the worker runtime. */
export function callEngine<T = unknown>(call: EngineCall): Promise<T> {
	return runOnRuntimeAsync(
		ensureRuntime(),
		(c: EngineCall) => {
			"worklet";
			const engine = (globalThis as EngineGlobal).__musalyticsEngine;
			if (!engine) throw new Error("Engine bundle not loaded");
			return engine.engineCall(c);
		},
		call,
	) as Promise<T>;
}
