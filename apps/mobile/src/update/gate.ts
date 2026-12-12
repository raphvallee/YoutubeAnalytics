/**
 * Update gate decisions (docs/MOBILE.md §6.10). Pure: no fetch, no SQLite,
 * no React. The store in `store.ts` feeds it the installed version, the
 * switch, the cached answer and the clock; Jest covers every case.
 *
 * Rules:
 * - switch off: no request, no banner, no block (a cached block is lifted);
 * - installed < minimum: blocking view, no dismiss;
 * - installed < latest only: dismissable banner, shown again 7 days after a
 *   dismiss (or as soon as an even newer version is published);
 * - offline, timeout or malformed file: never blocks by itself, the cached
 *   answer keeps applying, so a build known to be below minimum stays
 *   blocked offline;
 * - at most one request per 24h on launch / foreground; "Check now" forces,
 *   and a blocked build checks on every launch / foreground.
 */

/** Shape of `apps/web/public/version.json`. */
export interface VersionInfo {
	latest: string;
	minimum: string;
	ios: string;
	android: string;
}

/** What is kept in SQLite between runs. */
export interface UpdateCache {
	/** Last well-formed answer, null until one arrived. */
	info: VersionInfo | null;
	/** When `info` arrived, ms. */
	fetchedAt: number | null;
	/** When a request was last sent (any outcome), ms. Drives the 24h throttle. */
	attemptedAt: number | null;
	/** Outcome of the last attempt, for the status row. */
	lastError: string | null;
}

export interface BannerDismissal {
	/** The `latest` the user dismissed. */
	version: string;
	at: number;
}

export type GateDecision =
	| { kind: "off" }
	| { kind: "none" }
	| { kind: "banner"; latest: string; storeUrl: string }
	| { kind: "block"; minimum: string; storeUrl: string };

export type Platform = "ios" | "android";

export const CHECK_INTERVAL_MS = 24 * 60 * 60 * 1000;
export const BANNER_SNOOZE_MS = 7 * 24 * 60 * 60 * 1000;
export const FETCH_TIMEOUT_MS = 5000;

export const EMPTY_CACHE: UpdateCache = {
	info: null,
	fetchedAt: null,
	attemptedAt: null,
	lastError: null,
};

const SEMVER = /^(\d+)\.(\d+)\.(\d+)$/;

/** Parse "1.4.0" into numbers; null for anything else. */
export function parseVersion(v: unknown): [number, number, number] | null {
	if (typeof v !== "string") return null;
	const m = SEMVER.exec(v.trim());
	if (!m) return null;
	return [Number(m[1]), Number(m[2]), Number(m[3])];
}

/** Negative when a < b, 0 when equal, positive when a > b. */
export function compareVersions(a: string, b: string): number {
	const pa = parseVersion(a);
	const pb = parseVersion(b);
	if (!pa || !pb) throw new Error(`Not a version: ${!pa ? a : b}`);
	for (let i = 0; i < 3; i++) {
		const d = (pa[i] as number) - (pb[i] as number);
		if (d !== 0) return d;
	}
	return 0;
}

function isHttpsUrl(v: unknown): v is string {
	return typeof v === "string" && /^https:\/\/\S+$/.test(v);
}

/**
 * Validate a fetched body. Anything off (not JSON, missing field, bad
 * version, minimum above latest, non-https store link) is "malformed" and
 * returns null, which never blocks.
 */
export function parseVersionFile(body: string): VersionInfo | null {
	let json: unknown;
	try {
		json = JSON.parse(body);
	} catch {
		return null;
	}
	if (typeof json !== "object" || json === null) return null;
	const o = json as Record<string, unknown>;
	if (!parseVersion(o.latest) || !parseVersion(o.minimum)) return null;
	if (!isHttpsUrl(o.ios) || !isHttpsUrl(o.android)) return null;
	const latest = (o.latest as string).trim();
	const minimum = (o.minimum as string).trim();
	if (compareVersions(minimum, latest) > 0) return null;
	return {
		latest,
		minimum,
		ios: o.ios as string,
		android: o.android as string,
	};
}

/**
 * Whether to send a request now. While the cached answer blocks this build
 * the 24h throttle is waived: the blocked user has nothing else to do, and a
 * lowered `minimum` (a release pulled back) must free them on the next open.
 */
export function shouldCheck(input: {
	enabled: boolean;
	cache: UpdateCache;
	now: number;
	force?: boolean;
	/** The cached answer currently blocks this build. */
	blocked?: boolean;
}): boolean {
	if (!input.enabled) return false;
	if (input.force || input.blocked) return true;
	const last = input.cache.attemptedAt;
	return (
		last === null || input.now - last >= CHECK_INTERVAL_MS || last > input.now
	);
}

export type FetchOutcome =
	| { ok: true; body: string }
	| { ok: false; error: string };

/**
 * Fold a request outcome into the cache. A failure or a malformed body keeps
 * the previous answer (so a cached block survives going offline); only a
 * well-formed body replaces it.
 */
export function applyOutcome(
	cache: UpdateCache,
	outcome: FetchOutcome,
	now: number,
): UpdateCache {
	if (!outcome.ok) {
		return { ...cache, attemptedAt: now, lastError: outcome.error };
	}
	const info = parseVersionFile(outcome.body);
	if (!info) {
		return { ...cache, attemptedAt: now, lastError: "Malformed version file" };
	}
	return { info, fetchedAt: now, attemptedAt: now, lastError: null };
}

/** What the app shows, from the switch, the cached answer and the clock. */
export function decide(input: {
	installed: string;
	enabled: boolean;
	cache: UpdateCache;
	dismissal: BannerDismissal | null;
	now: number;
	platform: Platform;
}): GateDecision {
	if (!input.enabled) return { kind: "off" };
	const info = input.cache.info;
	if (!info || !parseVersion(input.installed)) return { kind: "none" };
	const storeUrl = input.platform === "ios" ? info.ios : info.android;
	if (compareVersions(input.installed, info.minimum) < 0) {
		return { kind: "block", minimum: info.minimum, storeUrl };
	}
	if (compareVersions(input.installed, info.latest) < 0) {
		const d = input.dismissal;
		const snoozed =
			d !== null &&
			d.version === info.latest &&
			input.now >= d.at &&
			input.now - d.at < BANNER_SNOOZE_MS;
		if (snoozed) return { kind: "none" };
		return { kind: "banner", latest: info.latest, storeUrl };
	}
	return { kind: "none" };
}

/** One line for Settings › About. */
export function statusLine(input: {
	installed: string;
	enabled: boolean;
	cache: UpdateCache;
	checking: boolean;
	formatTime: (ms: number) => string;
}): string {
	if (!input.enabled) return "Update check is off";
	if (input.checking) return "Checking…";
	const { info, fetchedAt, lastError } = input.cache;
	let line: string;
	if (!info || fetchedAt === null) {
		line = "Not checked yet";
	} else if (!parseVersion(input.installed)) {
		line = `Latest is ${info.latest}`;
	} else if (compareVersions(input.installed, info.minimum) < 0) {
		line = `Update required (${info.minimum} or later)`;
	} else if (compareVersions(input.installed, info.latest) < 0) {
		line = `Update available: ${info.latest}`;
	} else {
		line = "Up to date";
	}
	if (fetchedAt !== null) line += ` · checked ${input.formatTime(fetchedAt)}`;
	if (lastError) line += ` · last check failed: ${lastError}`;
	return line;
}
