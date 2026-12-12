import type { ArtistOrigin } from "@musalytics/core/model/types";
import type { OriginTarget } from "@musalytics/core/origins/origins";

import { clearOrigins, putOrigin, readOrigins } from "@/storage/origins";
import { migrate } from "@/storage/schema";
import { memoryDb } from "@/test/memoryDb";

import { abortableSleep, userAgent } from "../http";
import {
	BACKOFF_MS,
	type HttpAnswer,
	type LookupDeps,
	lookupOne,
	MAX_PACE_MS,
	mbArtistUrl,
	Pacer,
	runOriginLookup,
} from "../lookup";

jest.mock("expo-constants", () => ({ expoConfig: { version: "1.2.3" } }));

const MB_HIT = {
	artists: [
		{
			id: "mbid-1",
			name: "Billie Eilish",
			type: "Person",
			country: "US",
			"begin-area": { name: "Los Angeles" },
		},
	],
};
const GEO_HIT = {
	results: [
		{
			name: "Los Angeles",
			latitude: 34.05,
			longitude: -118.24,
			country: "United States",
			country_code: "US",
			admin1: "California",
			feature_code: "PPLA2",
		},
	],
};

/** Scripted HTTP + a clock-free sleep that records every wait. */
function fakeDeps(answers: Array<HttpAnswer | Error>) {
	const urls: string[] = [];
	const sleeps: number[] = [];
	const deps: LookupDeps = {
		getJson: async (url) => {
			urls.push(url);
			const next = answers.shift();
			if (!next) throw new Error(`unexpected request ${url}`);
			if (next instanceof Error) throw next;
			return next;
		},
		sleep: async (ms, signal) => {
			sleeps.push(ms);
			if (signal.aborted) throw new Error("aborted");
		},
		now: () => 42,
	};
	return { deps, urls, sleeps };
}

const target: OriginTarget = {
	artistKey: "billie eilish",
	artist: "Billie Eilish",
	plays: 10,
};

describe("lookupOne", () => {
	it("resolves a city through MusicBrainz then Open-Meteo, pacing 1s", async () => {
		const { deps, urls, sleeps } = fakeDeps([
			{ status: 200, json: MB_HIT },
			{ status: 200, json: GEO_HIT },
		]);
		const row = await lookupOne(target, deps, new AbortController().signal);
		expect(urls[0]).toBe(mbArtistUrl("Billie Eilish"));
		expect(urls[1]).toContain("geocoding-api.open-meteo.com");
		expect(urls[1]).toContain("countryCode=US");
		expect(sleeps).toEqual([1000]);
		expect(row).toMatchObject({
			artistKey: "billie eilish",
			precision: "city",
			placeName: "Los Angeles",
			countryCode: "US",
			resolvedAt: 42,
		});
	});

	it("records a clean empty answer as a miss", async () => {
		const { deps } = fakeDeps([{ status: 200, json: { artists: [] } }]);
		const row = await lookupOne(target, deps, new AbortController().signal);
		expect(row.precision).toBe("miss");
		expect(row.mbid).toBeNull();
	});

	it("backs off on 503 and on network errors, then succeeds", async () => {
		const { deps, sleeps } = fakeDeps([
			{ status: 503, json: null },
			new TypeError("Network request failed"),
			{ status: 200, json: { artists: [] } },
		]);
		const pacer = new Pacer();
		await lookupOne(target, deps, new AbortController().signal, pacer);
		// The 503 stretched the pacing gap from 1 s to 1.5 s, then the clean
		// answer eased it back by 25 ms.
		expect(sleeps).toEqual([BACKOFF_MS[0], BACKOFF_MS[1], 1475]);
		expect(pacer.ms).toBe(1475);
	});

	it("gives up after the backoffs and on non-retryable statuses", async () => {
		const many = fakeDeps(
			Array.from({ length: BACKOFF_MS.length + 1 }, () => ({
				status: 503,
				json: null,
			})),
		);
		await expect(
			lookupOne(target, many.deps, new AbortController().signal),
		).rejects.toThrow("MusicBrainz responded 503");
		const bad = fakeDeps([{ status: 400, json: null }]);
		await expect(
			lookupOne(target, bad.deps, new AbortController().signal),
		).rejects.toThrow("MusicBrainz responded 400");
		// Still paced after the failed request.
		expect(bad.sleeps).toEqual([1000]);
	});
});

describe("Pacer", () => {
	it("stretches on throttling up to a cap and eases back to 1 s", () => {
		const p = new Pacer();
		for (let i = 0; i < 10; i++) p.throttled();
		expect(p.ms).toBe(MAX_PACE_MS);
		for (let i = 0; i < 200; i++) p.ok();
		expect(p.ms).toBe(1000);
	});
});

describe("runOriginLookup", () => {
	const t = (key: string, plays: number): OriginTarget => ({
		artistKey: key,
		artist: key,
		plays,
	});

	it("persists each row, reports progress, re-queues after an import", async () => {
		const { deps } = fakeDeps(
			Array.from({ length: 3 }, () => ({
				status: 200,
				json: { artists: [] },
			})),
		);
		let generation = 1;
		const loads = [
			{ generation: 1, targets: [t("a", 3), t("b", 2)] },
			{ generation: 2, targets: [t("c", 1)] },
		];
		const rows: string[] = [];
		const progress: string[] = [];
		const done = await runOriginLookup({
			loadTargets: async () => loads.shift() ?? { generation, targets: [] },
			currentGeneration: () => generation,
			onRow: async (row) => {
				rows.push(row.artistKey);
				// An import lands while "b" is being looked up.
				if (row.artistKey === "a") generation = 2;
			},
			onProgress: (d, total) => progress.push(`${d}/${total}`),
			deps,
			signal: new AbortController().signal,
		});
		expect(done).toBe(3);
		expect(rows).toEqual(["a", "b", "c"]);
		expect(progress).toEqual(["0/2", "1/2", "2/2", "2/3", "3/3"]);
	});

	it("stops on abort and keeps what was written", async () => {
		const controller = new AbortController();
		const { deps } = fakeDeps(
			Array.from({ length: 5 }, () => ({
				status: 200,
				json: { artists: [] },
			})),
		);
		const rows: string[] = [];
		const run = runOriginLookup({
			loadTargets: async () => ({
				generation: 1,
				targets: [t("a", 3), t("b", 2), t("c", 1)],
			}),
			currentGeneration: () => 1,
			onRow: async (row) => {
				rows.push(row.artistKey);
				if (rows.length === 1) controller.abort();
			},
			onProgress: () => {},
			deps,
			signal: controller.signal,
		});
		await expect(run).rejects.toMatchObject({ name: "AbortError" });
		expect(rows).toEqual(["a"]);
	});
});

describe("http helpers", () => {
	it("identifies the app to MusicBrainz", () => {
		expect(userAgent("1.2.3")).toBe(
			"Musalytics/1.2.3 ( https://github.com/raphvallee/YoutubeAnalytics )",
		);
	});

	it("abortableSleep resolves on the timer and rejects on abort", async () => {
		const c = new AbortController();
		await expect(
			abortableSleep(5, c.signal, () => Promise.resolve()),
		).resolves.toBeUndefined();
		const pending = abortableSleep(5, c.signal, () => new Promise(() => {}));
		c.abort();
		await expect(pending).rejects.toMatchObject({ name: "AbortError" });
	});
});

describe("artist_origins storage", () => {
	const row = (key: string, resolvedAt: number): ArtistOrigin => ({
		artistKey: key,
		artistName: key,
		resolvedAt,
		mbid: null,
		resolvedName: null,
		precision: "miss",
		placeName: null,
		subdivisionName: null,
		countryName: null,
		countryCode: null,
		lat: null,
		lng: null,
	});

	it("upserts by artistKey, reads back, clears", async () => {
		const db = memoryDb();
		await migrate(db);
		await putOrigin(db, row("a", 1));
		await putOrigin(db, row("b", 2));
		await putOrigin(db, row("a", 3));
		const all = await readOrigins(db);
		expect(all).toHaveLength(2);
		expect(all.find((r) => r.artistKey === "a")?.resolvedAt).toBe(3);
		await clearOrigins(db);
		expect(await readOrigins(db)).toEqual([]);
	});
});
