/**
 * The app's analytics client: the shared instance over the worker runtime.
 * Kept apart from `analyticsClient.ts` so tests can build clients without
 * pulling in react-native-worklets.
 */

import { createAnalyticsClient } from "./analyticsClient";
import { callEngine } from "./runtime";

export const analytics = createAnalyticsClient(callEngine);
