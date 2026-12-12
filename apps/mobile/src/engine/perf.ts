/**
 * Performance trace for dev builds and perf builds (docs/MOBILE.md §8
 * "Performance", M11 budgets). Off in store builds: `PERF_TRACE` is true in
 * `__DEV__`, or when the bundle was built with `EXPO_PUBLIC_PERF=1`.
 *
 * Lines go to the console, so `adb logcat -s ReactNativeJS` shows them:
 *
 * - `[perf] first-data <name> <ms>`: the first dashboard answer painted after
 *   launch, `ms` since the JS bundle started running.
 * - `[perf] paint <name> mount <ms> answer <ms>`: one `useAnalytics` answer on
 *   screen, timed from the hook's mount (a tab or sheet opening) and from the
 *   request (a filter change), each up to the frame after the answer landed.
 * - `[longtask] <ms>`: the JS thread was busy for that long (over 50ms, the
 *   web bar), from the same timer-lateness probe as `longTasks.ts`.
 */

import { AppState } from "react-native";

export const PERF_TRACE =
	(typeof __DEV__ !== "undefined" && __DEV__) ||
	process.env.EXPO_PUBLIC_PERF === "1";

const bundleStart = performance.now();
let firstDataSeen = false;

export function perfLog(line: string): void {
	if (PERF_TRACE) console.log(`[perf] ${line}`);
}

const ms = (n: number) => `${Math.round(n)}ms`;

/**
 * Logs a painted analytics answer: called after the answer landed, it waits
 * for the next frame so the time includes React committing the result.
 */
export function tracePaint(
	name: string,
	mountedAt: number,
	requestedAt: number,
): void {
	if (!PERF_TRACE) return;
	requestAnimationFrame(() => {
		const now = performance.now();
		if (!firstDataSeen) {
			firstDataSeen = true;
			perfLog(`first-data ${name} ${ms(now - bundleStart)}`);
		}
		perfLog(
			`paint ${name} mount ${ms(now - mountedAt)} answer ${ms(now - requestedAt)}`,
		);
	});
}

/**
 * Starts the always-on long-task log. Returns a stop function. A no-op
 * outside dev and perf builds.
 */
export function startLongTaskLog(thresholdMs = 50): () => void {
	if (!PERF_TRACE) return () => {};
	let expected = performance.now() + 16;
	let timer: ReturnType<typeof setTimeout> | null = null;
	// Timers stop while the app is in the background or behind a system
	// dialog; that pause is not JS work, so only count ticks while active.
	let active = AppState.currentState === "active";
	const tick = () => {
		const t = performance.now();
		const late = t - expected;
		if (active && late > thresholdMs) console.log(`[longtask] ${ms(late)}`);
		expected = t + 16;
		timer = setTimeout(tick, 16);
	};
	const sub = AppState.addEventListener("change", (state) => {
		active = state === "active";
		expected = performance.now() + 16;
	});
	timer = setTimeout(tick, 16);
	return () => {
		if (timer !== null) clearTimeout(timer);
		sub.remove();
	};
}
