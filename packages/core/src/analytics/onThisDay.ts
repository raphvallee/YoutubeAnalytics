/**
 * "On this day" - the widget content that stays true on a static export
 * (docs/MOBILE.md §0.5, §6.8): for a calendar day, the track played most on
 * that same month and day in an earlier year.
 *
 * The worker precomputes entries for the next N days at each import, so the
 * widget changes daily without the app running. Days are local calendar days,
 * like every other day-based view.
 */

import { trackKeyOfMemo } from "../ingestion/titleParse";
import type { StreamRecord } from "../model/types";

export interface OnThisDayPick {
	/** The earlier year the plays happened in. */
	year: number;
	yearsAgo: number;
	title: string;
	artist: string | null;
	artistKey: string;
	trackKey: string;
	/** Plays of this track on that day of that year. */
	plays: number;
}

export interface OnThisDayEntry {
	/** The day the entry is shown on, local `YYYY-MM-DD`. */
	date: string;
	month: number;
	day: number;
	/** Null when no earlier year has a music play on this date. */
	pick: OnThisDayPick | null;
	/**
	 * The `perDay` most played (year, track) pairs of that date, best first;
	 * `pick` is the first. Empty when `pick` is null. The medium widget lists
	 * a few lines, the small one only the first.
	 */
	picks: OnThisDayPick[];
}

const pad = (n: number) => String(n).padStart(2, "0");

function localDateKey(d: Date): string {
	return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

interface DayTrack {
	year: number;
	title: string;
	artist: string | null;
	artistKey: string;
	trackKey: string;
	plays: number;
}

/**
 * Index organic music plays by local `MM-DD`, then by (year, track). One pass
 * over the records, shared by every requested day.
 */
function indexByMonthDay(
	records: readonly StreamRecord[],
): Map<string, Map<string, DayTrack>> {
	const byDay = new Map<string, Map<string, DayTrack>>();
	for (const r of records) {
		if (r.kind !== "music" || r.adDriven) continue;
		const d = new Date(r.ts);
		const md = `${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
		const year = d.getFullYear();
		const trackKey = trackKeyOfMemo(r.title);
		const key = `${year}|${r.artistKey}|${trackKey}`;
		let tracks = byDay.get(md);
		if (!tracks) {
			tracks = new Map();
			byDay.set(md, tracks);
		}
		let t = tracks.get(key);
		if (!t) {
			t = {
				year,
				title: r.title,
				artist: r.artist,
				artistKey: r.artistKey,
				trackKey,
				plays: 0,
			};
			tracks.set(key, t);
		}
		t.plays += 1;
	}
	return byDay;
}

/**
 * Most plays wins; ties go to the most recent year, then the title by code
 * unit order. Not `localeCompare`: it costs 40-55us a call on Hermes for
 * Android (docs/MOBILE.md §13), and single-play ties are the common case.
 */
function better(a: DayTrack, b: DayTrack): boolean {
	if (a.plays !== b.plays) return a.plays > b.plays;
	if (a.year !== b.year) return a.year > b.year;
	return a.title < b.title;
}

function toPick(t: DayTrack, shownYear: number): OnThisDayPick {
	return {
		year: t.year,
		yearsAgo: shownYear - t.year,
		title: t.title,
		artist: t.artist,
		artistKey: t.artistKey,
		trackKey: t.trackKey,
		plays: t.plays,
	};
}

/**
 * Entries for `days` consecutive local days starting at the day of `from`.
 * A day's `pick` is null when no earlier year has a music play on that date.
 * Only years before the shown day's year count: "on this day" looks back.
 * `perDay` (default 3) caps the ranked `picks` of each day.
 */
export function onThisDay(
	records: readonly StreamRecord[],
	from: number,
	days: number,
	perDay = 3,
): OnThisDayEntry[] {
	const index = indexByMonthDay(records);
	const start = new Date(from);
	const out: OnThisDayEntry[] = [];
	for (let i = 0; i < days; i++) {
		const d = new Date(
			start.getFullYear(),
			start.getMonth(),
			start.getDate() + i,
		);
		const md = `${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
		const shownYear = d.getFullYear();
		// Keep the best `perDay` by insertion: a date has at most a few
		// hundred candidates, so no full sort (and few localeCompare calls).
		const best: DayTrack[] = [];
		for (const t of index.get(md)?.values() ?? []) {
			if (t.year >= shownYear) continue;
			let at = best.length;
			while (at > 0 && better(t, best[at - 1] as DayTrack)) at--;
			if (at < perDay) {
				best.splice(at, 0, t);
				if (best.length > perDay) best.pop();
			}
		}
		const picks = best.map((t) => toPick(t, shownYear));
		out.push({
			date: localDateKey(d),
			month: d.getMonth() + 1,
			day: d.getDate(),
			pick: picks[0] ?? null,
			picks,
		});
	}
	return out;
}
