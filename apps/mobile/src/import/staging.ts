/**
 * The staging list (docs/MOBILE.md §2.5 step 2), the pure half of the web
 * `ImportView` batch logic: rows appear unclassified, fill in as each file is
 * read, identical bytes collapse, same-named files get batch-position labels,
 * and any row can be pulled back out.
 *
 * Differences from web, both forced by the platform: a picked `.zip` expands
 * into one row per Takeout entry (the "parent" key remembers the archive, so
 * removing its last row lets it be picked again), and a row's source is a
 * URI rather than a `File`.
 */

import {
	disambiguateNames,
	type FileVerdict,
} from "@musalytics/core/ingestion/detect";
import type { ImportSource, PickedFile } from "./sources";

export interface StagedRow {
	/** Stable identity: name + size + mtime, or `<archive key>!<entry path>`. */
	key: string;
	/** Key of the picked file this row came from (a zip has several rows). */
	parentKey: string;
	/** The file's own name (the entry's file name for zip entries). */
	name: string;
	/** Archive the row was extracted from, shown under the name. */
	archiveName: string | null;
	/** Null while a zip is still being opened. */
	source: ImportSource | null;
	verdict: FileVerdict | null;
	signature: string | null;
	/** Display name, disambiguated across the batch. */
	label: string;
}

/**
 * Identity of a picked file. Name alone is not enough (every Takeout part is
 * `watch-history.json`), so size and mtime come along, as on web.
 */
export function pickedKey(file: PickedFile): string {
	return `${file.name}:${file.size ?? "?"}:${file.lastModified ?? "?"}`;
}

/** Labels are a function of the whole batch, so recompute on every change. */
export function relabel(rows: readonly StagedRow[]): StagedRow[] {
	const labels = disambiguateNames(rows.map((r) => ({ name: r.name })));
	return rows.map((r, i) => ({ ...r, label: labels[i] ?? r.name }));
}

/**
 * Drop rows whose bytes match an earlier row (same content signature): the
 * same export picked twice is one file, not two. Returns the dropped names.
 */
export function collapseIdentical(rows: readonly StagedRow[]): {
	rows: StagedRow[];
	dropped: string[];
} {
	const kept: StagedRow[] = [];
	const dropped: string[] = [];
	for (const r of rows) {
		const duplicate =
			r.signature !== null && kept.some((k) => k.signature === r.signature);
		if (duplicate) dropped.push(r.name);
		else kept.push(r);
	}
	return { rows: kept, dropped };
}

/** The batch-level note after a collapse (same copy as web). */
export function collapseNotice(dropped: readonly string[]): string | null {
	if (dropped.length === 0) return null;
	return `Ignored ${dropped.length} identical file${dropped.length === 1 ? "" : "s"} already in this batch: ${dropped.join(", ")}.`;
}

/** A provisional row for a picked file, before anything is read. */
export function pendingRow(file: PickedFile): StagedRow {
	const key = pickedKey(file);
	return {
		key,
		parentKey: key,
		name: file.name,
		archiveName: null,
		source: null,
		verdict: null,
		signature: null,
		label: file.name,
	};
}

/** Replace one row by several (a zip by its entries), keeping order. */
export function replaceRow(
	rows: readonly StagedRow[],
	key: string,
	replacement: readonly StagedRow[],
): StagedRow[] {
	return rows.flatMap((r) => (r.key === key ? replacement : [r]));
}

/** Patch a row by key (the list may have grown meanwhile). */
export function patchRow(
	rows: readonly StagedRow[],
	key: string,
	patch: Partial<StagedRow>,
): StagedRow[] {
	return rows.map((r) => (r.key === key ? { ...r, ...patch } : r));
}

/** Header tally, same wording as web `ImportReview`. */
export function tallyText(rows: readonly StagedRow[]): {
	checking: boolean;
	nothingUsable: boolean;
	text: string;
} {
	let histories = 0;
	let playlists = 0;
	let skipped = 0;
	let checking = false;
	for (const r of rows) {
		if (r.verdict === null) checking = true;
		else if (r.verdict.role === "watch-history") histories++;
		else if (r.verdict.role === "playlist") playlists++;
		else skipped++;
	}
	const text = checking
		? "Checking files…"
		: `${histories} history file${histories === 1 ? "" : "s"}` +
			(playlists > 0
				? `, ${playlists} playlist${playlists === 1 ? "" : "s"}`
				: "") +
			(skipped > 0 ? `, ${skipped} skipped` : "");
	return {
		checking,
		nothingUsable: !checking && histories === 0 && playlists === 0,
		text,
	};
}
