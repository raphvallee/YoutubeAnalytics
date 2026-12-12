/**
 * When the biometric lock engages (docs/MOBILE.md §5, §6.6). Pure, so Jest
 * covers it: locked on launch, and again on return to foreground after the
 * app spent at least `LOCK_AFTER_MS` in the background.
 */

export const LOCK_AFTER_MS = 60_000;

export function lockedOnLaunch(enabled: boolean): boolean {
	return enabled;
}

export function lockOnResume(input: {
	enabled: boolean;
	backgroundedAt: number | null;
	now: number;
	timeoutMs?: number;
}): boolean {
	if (!input.enabled || input.backgroundedAt === null) return false;
	const elapsed = input.now - input.backgroundedAt;
	// A clock set back counts as "long enough": locking is the safe side.
	return elapsed < 0 || elapsed >= (input.timeoutMs ?? LOCK_AFTER_MS);
}
