/**
 * Top-N by play count with a name tie-break, without sorting the whole list.
 *
 * Every leaderboard ranks by plays and breaks ties with `localeCompare`. On
 * Hermes for Android `localeCompare` goes through the platform collator and
 * costs about 40us a call (measured on the emulator: 805ms for 20k calls), so
 * sorting all ~4,000 distinct tracks of a 120k-row library spent over 3s in
 * the tie-break alone (docs/MOBILE.md §13). V8 does the same sort in a few ms.
 *
 * Only the rows that can reach the top `limit` need the full comparator: find
 * the play count of the `limit`-th row, keep every row with at least that
 * many plays (ties at the cut included), and sort just those. The result is
 * identical to `items.sort(cmp).slice(0, limit)`: the candidates keep their
 * original relative order, and `Array.prototype.sort` is stable, so equal
 * rows come out in the same order either way.
 */
export function topByPlays<T extends { plays: number }>(
	items: T[],
	limit: number,
	tieBreak: (a: T, b: T) => number,
): T[] {
	if (limit <= 0) return [];
	const cmp = (a: T, b: T) => b.plays - a.plays || tieBreak(a, b);
	if (items.length <= limit) return items.sort(cmp);
	const plays = items.map((i) => i.plays).sort((a, b) => b - a);
	const cut = plays[limit - 1] as number;
	return items
		.filter((i) => i.plays >= cut)
		.sort(cmp)
		.slice(0, limit);
}
