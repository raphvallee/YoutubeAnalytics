/**
 * JS-thread long-task monitor for dev builds (docs/MOBILE.md §8
 * "Performance"). React Native has no Long Tasks API, so a 16ms timer measures
 * its own lateness: a tick that fires N ms late means the RN runtime was busy
 * for about N ms. Anything over 50ms counts as a long task, the same bar the
 * web uses.
 */

export interface LongTaskReport {
	/** Longest observed stall, ms. */
	worst: number;
	/** Stalls over the threshold. */
	count: number;
	durationMs: number;
}

export function startLongTaskMonitor(thresholdMs = 50): () => LongTaskReport {
	const started = Date.now();
	let expected = started + 16;
	let worst = 0;
	let count = 0;
	let timer: ReturnType<typeof setTimeout> | null = null;
	const tick = () => {
		const t = Date.now();
		const late = t - expected;
		if (late > worst) worst = late;
		if (late > thresholdMs) count += 1;
		expected = t + 16;
		timer = setTimeout(tick, 16);
	};
	timer = setTimeout(tick, 16);
	return () => {
		if (timer !== null) clearTimeout(timer);
		// A stall still in progress when stopped counts too.
		const late = Date.now() - expected;
		if (late > worst) worst = late;
		if (late > thresholdMs) count += 1;
		return { worst, count, durationMs: Date.now() - started };
	};
}
