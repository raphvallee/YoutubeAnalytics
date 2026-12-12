import { LOCK_AFTER_MS, lockedOnLaunch, lockOnResume } from "../lock";

describe("biometric lock timing", () => {
	it("locks on launch only when enabled", () => {
		expect(lockedOnLaunch(true)).toBe(true);
		expect(lockedOnLaunch(false)).toBe(false);
	});
	it("locks again after the background timeout", () => {
		const at = 1_000_000;
		const resume = (now: number, enabled = true) =>
			lockOnResume({ enabled, backgroundedAt: at, now });
		expect(resume(at + LOCK_AFTER_MS - 1)).toBe(false);
		expect(resume(at + LOCK_AFTER_MS)).toBe(true);
		expect(resume(at + LOCK_AFTER_MS * 10, false)).toBe(false);
		expect(resume(at - 1)).toBe(true);
	});
	it("never locks without a background stay", () => {
		expect(lockOnResume({ enabled: true, backgroundedAt: null, now: 5 })).toBe(
			false,
		);
	});
});
