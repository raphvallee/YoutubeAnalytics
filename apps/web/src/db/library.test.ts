import "fake-indexeddb/auto";
import { decodePack } from "@musalytics/core/codec/datasetPack";
import { decodeLibraryFile } from "@musalytics/core/codec/libraryFile";
import type {
	ArtistOrigin,
	LikedTrack,
	StreamRecord,
} from "@musalytics/core/model/types";
import { beforeEach, describe, expect, it } from "vitest";

import {
	allArtistOrigins,
	clearArtistOrigins,
	clearDataset,
	clearLikes,
	commitDataset,
	db,
	putArtistOrigins,
	replaceDataset,
	replaceLikes,
} from "./db";
import { exportLibrary } from "./library";

function rec(id: string, ts: number): StreamRecord {
	return {
		id,
		ts,
		kind: "music",
		videoId: `v${id}`,
		title: "Track",
		rawTitle: "Vous avez regardé Track",
		artist: "Artist",
		artistKey: "artist",
		artistConfidence: "topic",
		channel: "Artist - Topic",
		channelId: "UC000",
		adDriven: false,
	};
}

function origin(key: string, resolvedAt: number, place: string): ArtistOrigin {
	return {
		artistKey: key,
		artistName: key,
		mbid: null,
		resolvedName: key,
		precision: "city",
		placeName: place,
		subdivisionName: null,
		countryName: "France",
		countryCode: "FR",
		lat: 1,
		lng: 2,
		resolvedAt,
	};
}

const LIKE: LikedTrack = {
	id: "vlike",
	videoId: "vlike",
	title: "Liked",
	channel: null,
	addedAt: null,
	sourceFile: "Liked music.csv",
};

beforeEach(async () => {
	await clearDataset();
	await clearLikes();
	await clearArtistOrigins();
});

describe("exportLibrary", () => {
	it("writes every table into one file that decodes back", async () => {
		await replaceDataset([rec("b", 20), rec("a", 10)], 1, {
			duplicateCount: 4,
			droppedCount: 2,
			prefixesSeen: ["Vous avez regardé "],
		});
		await replaceLikes([LIKE]);
		await putArtistOrigins([origin("artist", 5, "Lyon")]);

		const file = await exportLibrary(Date.UTC(2026, 11, 11));
		expect(file.name).toBe("musalytics-library-2026-12-11.zip");
		expect(file.counts).toEqual({ streams: 2, likes: 1, origins: 1 });

		const out = decodeLibraryFile(file.bytes);
		expect(decodePack(out.pack).map((r) => r.id)).toEqual(["a", "b"]);
		expect(out.likes).toEqual([LIKE]);
		expect(out.origins[0]?.placeName).toBe("Lyon");
		expect(out.manifest.app.platform).toBe("web");
		expect(out.manifest.meta).toMatchObject({
			rowCount: 2,
			fileCount: 1,
			duplicateCount: 4,
			droppedCount: 2,
		});
	});

	it("merges origins on import: the newer lookup wins", async () => {
		await putArtistOrigins([origin("a", 10, "old"), origin("b", 50, "kept")]);
		const summary = await commitDataset(
			[rec("x", 1)],
			1,
			{
				duplicateCount: 0,
				droppedCount: 0,
				prefixesSeen: [],
			},
			{
				mode: "add",
				origins: [
					origin("a", 20, "new"),
					origin("b", 40, "stale"),
					origin("c", 1, "added"),
				],
			},
		);
		expect(summary.originsWritten).toBe(2);
		const byKey = Object.fromEntries(
			(await allArtistOrigins()).map((o) => [o.artistKey, o.placeName]),
		);
		expect(byKey).toEqual({ a: "new", b: "kept", c: "added" });
		expect(await db.streams.count()).toBe(1);
	});
});
