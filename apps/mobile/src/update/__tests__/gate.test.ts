import { versionUrl } from "../config";
import {
	applyOutcome,
	BANNER_SNOOZE_MS,
	CHECK_INTERVAL_MS,
	compareVersions,
	decide,
	EMPTY_CACHE,
	parseVersionFile,
	shouldCheck,
	statusLine,
	type UpdateCache,
} from "../gate";

const IOS = "https://apps.apple.com/app/id1";
const PLAY =
	"https://play.google.com/store/apps/details?id=io.github.raphvallee.musalytics";
const NOW = 1_800_000_000_000;

function body(latest: string, minimum: string, extra = {}) {
	return JSON.stringify({ latest, minimum, ios: IOS, android: PLAY, ...extra });
}

function cached(latest: string, minimum: string): UpdateCache {
	return applyOutcome(
		EMPTY_CACHE,
		{ ok: true, body: body(latest, minimum) },
		NOW,
	);
}

function gate(
	cache: UpdateCache,
	opts: Partial<Parameters<typeof decide>[0]> = {},
) {
	return decide({
		installed: "1.2.0",
		enabled: true,
		cache,
		dismissal: null,
		now: NOW,
		platform: "android",
		...opts,
	});
}

describe("versions", () => {
	it("compares numerically, not as strings", () => {
		expect(compareVersions("1.10.0", "1.9.0")).toBeGreaterThan(0);
		expect(compareVersions("1.2.0", "1.2.0")).toBe(0);
		expect(compareVersions("0.9.9", "1.0.0")).toBeLessThan(0);
	});
});

describe("version file", () => {
	it("accepts the documented shape", () => {
		expect(parseVersionFile(body("1.4.0", "1.2.0"))).toEqual({
			latest: "1.4.0",
			minimum: "1.2.0",
			ios: IOS,
			android: PLAY,
		});
	});
	it.each([
		["not JSON", "<html>404</html>"],
		["null", "null"],
		[
			"missing minimum",
			JSON.stringify({ latest: "1.0.0", ios: IOS, android: PLAY }),
		],
		["bad version", body("1.4", "1.2.0")],
		["minimum above latest", body("1.0.0", "2.0.0")],
		["http store link", body("1.4.0", "1.2.0", { android: "http://x" })],
	])("rejects %s", (_name, text) => {
		expect(parseVersionFile(text)).toBeNull();
	});
	it("lives next to the website under the site base", () => {
		expect(versionUrl()).toMatch(
			/^https:\/\/raphvallee\.github\.io\/[A-Za-z]+\/version\.json$/,
		);
	});
});

describe("the three version cases", () => {
	it("blocks below minimum, with the platform's store link", () => {
		expect(gate(cached("1.5.0", "1.3.0"))).toEqual({
			kind: "block",
			minimum: "1.3.0",
			storeUrl: PLAY,
		});
		expect(gate(cached("1.5.0", "1.3.0"), { platform: "ios" })).toMatchObject({
			kind: "block",
			storeUrl: IOS,
		});
	});
	it("shows the banner below latest only", () => {
		expect(gate(cached("1.5.0", "1.0.0"))).toEqual({
			kind: "banner",
			latest: "1.5.0",
			storeUrl: PLAY,
		});
	});
	it("stays silent when current", () => {
		expect(gate(cached("1.2.0", "1.0.0"))).toEqual({ kind: "none" });
		expect(gate(cached("1.1.0", "1.0.0"))).toEqual({ kind: "none" });
	});
	it("stays silent before any answer", () => {
		expect(gate(EMPTY_CACHE)).toEqual({ kind: "none" });
	});
});

describe("banner dismissal", () => {
	const cache = cached("1.5.0", "1.0.0");
	it("hides the banner for 7 days, then shows it again", () => {
		const dismissal = { version: "1.5.0", at: NOW };
		expect(gate(cache, { dismissal, now: NOW + 1000 }).kind).toBe("none");
		expect(
			gate(cache, { dismissal, now: NOW + BANNER_SNOOZE_MS - 1 }).kind,
		).toBe("none");
		expect(gate(cache, { dismissal, now: NOW + BANNER_SNOOZE_MS }).kind).toBe(
			"banner",
		);
	});
	it("a newer release brings it back at once", () => {
		const dismissal = { version: "1.4.0", at: NOW };
		expect(gate(cache, { dismissal, now: NOW + 1000 }).kind).toBe("banner");
	});
	it("never snoozes a block", () => {
		const dismissal = { version: "1.5.0", at: NOW };
		expect(gate(cached("1.5.0", "1.5.0"), { dismissal }).kind).toBe("block");
	});
});

describe("offline, timeout and malformed answers", () => {
	it("never block without a cached block", () => {
		for (const outcome of [
			{ ok: false as const, error: "Network request failed" },
			{ ok: false as const, error: "Timed out" },
			{ ok: true as const, body: "{garbage" },
		]) {
			const cache = applyOutcome(EMPTY_CACHE, outcome, NOW);
			expect(cache.info).toBeNull();
			expect(cache.attemptedAt).toBe(NOW);
			expect(gate(cache)).toEqual({ kind: "none" });
		}
	});
	it("keep a cached block in force", () => {
		const blocked = cached("2.0.0", "2.0.0");
		const offline = applyOutcome(
			blocked,
			{ ok: false, error: "Network request failed" },
			NOW + CHECK_INTERVAL_MS,
		);
		expect(offline.info).toEqual(blocked.info);
		expect(offline.lastError).toBe("Network request failed");
		expect(gate(offline).kind).toBe("block");
		const malformed = applyOutcome(
			blocked,
			{ ok: true, body: "oops" },
			NOW + CHECK_INTERVAL_MS,
		);
		expect(gate(malformed).kind).toBe("block");
	});
	it("a good answer lifts a previous block", () => {
		const blocked = cached("2.0.0", "2.0.0");
		const fixed = applyOutcome(
			blocked,
			{ ok: true, body: body("2.0.0", "1.0.0") },
			NOW + 1,
		);
		expect(gate(fixed).kind).toBe("banner");
		expect(fixed.lastError).toBeNull();
	});
});

describe("switch off", () => {
	it("sends no request, even forced", () => {
		expect(
			shouldCheck({
				enabled: false,
				cache: EMPTY_CACHE,
				now: NOW,
				force: true,
			}),
		).toBe(false);
	});
	it("lifts a cached block and hides the banner", () => {
		expect(gate(cached("2.0.0", "2.0.0"), { enabled: false })).toEqual({
			kind: "off",
		});
		expect(gate(cached("2.0.0", "1.0.0"), { enabled: false })).toEqual({
			kind: "off",
		});
	});
});

describe("24h throttle", () => {
	it("checks on first launch, then at most once per 24h", () => {
		expect(shouldCheck({ enabled: true, cache: EMPTY_CACHE, now: NOW })).toBe(
			true,
		);
		const after = applyOutcome(
			EMPTY_CACHE,
			{ ok: false, error: "offline" },
			NOW,
		);
		expect(
			shouldCheck({ enabled: true, cache: after, now: NOW + 60_000 }),
		).toBe(false);
		expect(
			shouldCheck({
				enabled: true,
				cache: after,
				now: NOW + CHECK_INTERVAL_MS,
			}),
		).toBe(true);
	});
	it("a forced check ignores the throttle", () => {
		const cache = cached("1.0.0", "1.0.0");
		expect(
			shouldCheck({ enabled: true, cache, now: NOW + 1, force: true }),
		).toBe(true);
	});
	it("a blocked build checks again without waiting 24h", () => {
		const cache = cached("2.0.0", "2.0.0");
		expect(
			shouldCheck({ enabled: true, cache, now: NOW + 1, blocked: true }),
		).toBe(true);
		expect(
			shouldCheck({ enabled: false, cache, now: NOW + 1, blocked: true }),
		).toBe(false);
	});
	it("a clock set back does not stall the check forever", () => {
		const cache = cached("1.0.0", "1.0.0");
		expect(shouldCheck({ enabled: true, cache, now: NOW - 1000 })).toBe(true);
	});
});

describe("status line", () => {
	const fmt = () => "today";
	it("names each state", () => {
		const line = (cache: UpdateCache, enabled = true) =>
			statusLine({
				installed: "1.2.0",
				enabled,
				cache,
				checking: false,
				formatTime: fmt,
			});
		expect(line(EMPTY_CACHE)).toBe("Not checked yet");
		expect(line(cached("1.2.0", "1.0.0"))).toBe("Up to date · checked today");
		expect(line(cached("1.3.0", "1.0.0"))).toBe(
			"Update available: 1.3.0 · checked today",
		);
		expect(line(cached("1.3.0", "1.3.0"))).toBe(
			"Update required (1.3.0 or later) · checked today",
		);
		expect(line(cached("1.3.0", "1.3.0"), false)).toBe("Update check is off");
	});
});
