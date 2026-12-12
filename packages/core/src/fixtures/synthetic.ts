/**
 * Deterministic synthetic datasets (docs/MOBILE.md §7 M0 spikes, M3
 * checkpoint).
 *
 * No real listening history may live in git, so performance checks and the
 * cross-platform golden run over generated rows instead. Same seed, same rows,
 * on every runtime: the generator uses its own xorshift PRNG and integer math
 * only, so web (Vitest), mobile (Jest) and the mobile worker runtime agree.
 *
 * The shape is loosely realistic: ~65% music with a long-tail artist
 * distribution, a few hundred channels, six years of history, some ad-driven
 * and unattributed rows. It is not meant to model a real person, only to give
 * every dashboard query non-trivial work.
 */

import type { RawTakeoutEntry } from "../ingestion/normalize";
import { artistKeyOf } from "../ingestion/titleParse";
import type { ArtistConfidence, StreamRecord } from "../model/types";

export function syntheticRng(seed: number): () => number {
	let s = seed >>> 0 || 1;
	return () => {
		s ^= s << 13;
		s ^= s >>> 17;
		s ^= s << 5;
		return (s >>> 0) / 0x1_0000_0000;
	};
}

const SYLLABLES = [
	"ka",
	"ro",
	"mi",
	"zen",
	"lu",
	"tra",
	"vo",
	"sel",
	"na",
	"qui",
	"dé",
	"bo",
	"ri",
	"xa",
	"ël",
	"fu",
];

function word(r: () => number, parts: number): string {
	let w = "";
	for (let i = 0; i < parts; i++) {
		w += SYLLABLES[Math.floor(r() * SYLLABLES.length)];
	}
	return w.charAt(0).toUpperCase() + w.slice(1);
}

const HEX = "0123456789abcdef";

function hexId(r: () => number): string {
	let s = "";
	for (let i = 0; i < 40; i++) s += HEX[Math.floor(r() * 16)];
	return s;
}

/** 2020-01-01T00:00:00Z: six years of history start here. */
const START = 1_577_836_800_000;
const SPAN = 6 * 365 * 86_400_000;

interface Catalog {
	artists: string[];
	tracks: string[][];
	channels: string[];
	videoTitles: string[];
}

function catalog(r: () => number): Catalog {
	const artists = Array.from(
		{ length: 400 },
		(_, i) => `${word(r, 2)} ${word(r, 1 + (i % 2))}`,
	);
	const tracks = artists.map(() =>
		Array.from({ length: 4 + Math.floor(r() * 16) }, () => word(r, 3)),
	);
	const channels = Array.from({ length: 250 }, () => `${word(r, 2)} TV`);
	const videoTitles = Array.from(
		{ length: 3000 },
		() => `${word(r, 2)} ${word(r, 3)} ${word(r, 2)}`,
	);
	return { artists, tracks, channels, videoTitles };
}

/** Zipf-ish index into a list of `n`: low indexes are much more likely. */
function skewed(r: () => number, n: number): number {
	// Plain multiplication, not `**`: IEEE products are exact on every
	// engine, `Math.pow` may differ in the last bit between V8 and Hermes.
	const x = r();
	return Math.min(n - 1, Math.floor(n * x * x * x));
}

/**
 * `n` normalized stream rows, sorted by time ascending like the web's
 * `loadAllStreams` returns them.
 */
export function syntheticStreams(n: number, seed: number): StreamRecord[] {
	const r = syntheticRng(seed);
	const cat = catalog(r);
	const out: StreamRecord[] = new Array(n);
	for (let i = 0; i < n; i++) {
		// Integer milliseconds, rounded to the second like Takeout times.
		const ts = START + Math.floor((r() * SPAN) / 1000) * 1000;
		const music = r() < 0.65;
		const adDriven = r() < 0.02;
		if (music) {
			const a = skewed(r, cat.artists.length);
			const artistName = cat.artists[a] as string;
			const list = cat.tracks[a] as string[];
			const track = list[skewed(r, list.length)] as string;
			const unattributed = r() < 0.03;
			const topic = r() < 0.8;
			const confidence: ArtistConfidence = unattributed
				? "unknown"
				: topic
					? "topic"
					: "parsed";
			const artist = unattributed ? null : artistName;
			const title = topic ? track : `${artistName} - ${track}`;
			out[i] = {
				id: hexId(r),
				ts,
				kind: "music",
				videoId: `m${a.toString(36)}${list.indexOf(track).toString(36)}`,
				title,
				rawTitle: `Vous avez regardé ${title}`,
				artist,
				artistKey: artist === null ? "" : artistKeyOf(artist),
				artistConfidence: confidence,
				channel: unattributed
					? "Release - Topic"
					: topic
						? `${artistName} - Topic`
						: artistName,
				channelId: `UCa${a.toString(36)}`,
				adDriven,
			};
		} else {
			const c = skewed(r, cat.channels.length);
			const v = Math.floor(r() * cat.videoTitles.length);
			const title = cat.videoTitles[v] as string;
			out[i] = {
				id: hexId(r),
				ts,
				kind: "youtube",
				videoId: r() < 0.02 ? null : `y${v.toString(36)}`,
				title,
				rawTitle: `Vous avez regardé ${title}`,
				artist: null,
				artistKey: "",
				artistConfidence: "unknown",
				channel: r() < 0.01 ? null : (cat.channels[c] as string),
				channelId: `UCc${c.toString(36)}`,
				adDriven,
			};
		}
	}
	out.sort((a, b) => a.ts - b.ts);
	return out;
}

/**
 * `n` raw Takeout entries (the `watch-history.json` element shape), newest
 * first like a real export. For ingestion and memory checks (Spike D).
 */
export function syntheticTakeoutEntries(
	start: number,
	count: number,
	seed: number,
): RawTakeoutEntry[] {
	const r = syntheticRng(seed + start);
	const cat = catalog(syntheticRng(seed));
	const out: RawTakeoutEntry[] = [];
	for (let i = start; i < start + count; i++) {
		const time = new Date(START + SPAN - i * 61_000).toISOString();
		if (r() < 0.65) {
			const a = skewed(r, cat.artists.length);
			const artist = cat.artists[a] as string;
			const list = cat.tracks[a] as string[];
			const track = list[skewed(r, list.length)] as string;
			out.push({
				header: "YouTube Music",
				title: `Vous avez regardé ${track}`,
				titleUrl: `https://music.youtube.com/watch?v=m${a.toString(36)}x${i.toString(36)}`,
				subtitles: [
					{
						name: `${artist} - Topic`,
						url: `https://www.youtube.com/channel/UCa${a.toString(36)}`,
					},
				],
				time,
				products: ["YouTube"],
				activityControls: ["Historique des vidéos regardées sur YouTube"],
			});
		} else {
			const c = skewed(r, cat.channels.length);
			const title = cat.videoTitles[
				Math.floor(r() * cat.videoTitles.length)
			] as string;
			out.push({
				header: "YouTube",
				title: `Vous avez regardé ${title}`,
				titleUrl: `https://www.youtube.com/watch?v=y${i.toString(36)}`,
				subtitles: [
					{
						name: cat.channels[c] as string,
						url: `https://www.youtube.com/channel/UCc${c.toString(36)}`,
					},
				],
				time,
				products: ["YouTube"],
				activityControls: ["Historique des vidéos regardées sur YouTube"],
			});
		}
	}
	return out;
}
