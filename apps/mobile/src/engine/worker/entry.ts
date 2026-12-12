/**
 * Entry of the engine bundle evaluated on the worker runtime (see
 * scripts/build-engine.ts and ../runtime.ts). It only publishes the engine's
 * one function on the worker runtime's global object.
 */

import { engineCall } from "./engineCore";

(globalThis as { __musalyticsEngine?: unknown }).__musalyticsEngine = {
	engineCall,
};
