import type { ArtistDelta } from "@musalytics/core/analytics/compare";
import { type ArtistAgg, estSeconds } from "@musalytics/core/analytics/queries";
import { formatDuration } from "@musalytics/core/lib/format";
import { memo, useMemo, useState } from "react";

import {
	LeaderRow,
	LeaderRowsSkeleton,
	SortSelect,
} from "@/components/LeaderRows";
import { SKELETON_ROW_WIDTHS, SkeletonBar } from "@/components/SkeletonText";
import { useIsPhone } from "@/lib/useIsPhone";

/**
 * Ranked favorite artists. Row click opens the artist profile drawer.
 * Text stays in ink tokens; a muted share bar carries magnitude.
 *
 * While `loading`, the real table header renders and only the rows stand in
 * as skeletons, so the card's size and borders never change.
 */
export const ArtistLeaderboard = memo(function ArtistLeaderboard({
	artists,
	onSelect,
	likesByArtist,
	deltas,
	loading = false,
}: {
	artists: ArtistAgg[];
	onSelect: (artistKey: string, artist: string) => void;
	/** Optional like counts per artistKey; column renders "-" when absent. */
	likesByArtist?: Map<string, number>;
	/** Optional snapshot deltas (Phase 6 compare); column hidden when absent. */
	deltas?: Map<string, ArtistDelta>;
	loading?: boolean;
}) {
	const max = artists[0]?.plays ?? 0;
	const isPhone = useIsPhone();

	if (isPhone) {
		return (
			<ArtistRows
				artists={artists}
				onSelect={onSelect}
				likesByArtist={likesByArtist}
				deltas={deltas}
				loading={loading}
			/>
		);
	}

	if (loading) {
		return (
			<div className="max-h-full overflow-auto" aria-hidden="true">
				<table className="w-full text-sm">
					<ArtistHead />
					<tbody>
						{SKELETON_ROW_WIDTHS.map((w) => (
							<tr key={w} className="border-b border-border/50 last:border-0">
								<td className="py-2 pr-2">
									<SkeletonBar width="2ch" height="1rem" />
								</td>
								<td className="py-2 pr-2">
									<SkeletonBar width={w} height="1rem" />
								</td>
								<td className="py-2 pr-2 text-right">
									<SkeletonBar width="6ch" height="1rem" />
								</td>
								<td className="py-2 pr-2 text-right">
									<SkeletonBar width="5ch" height="1rem" />
								</td>
								<td className="py-2 pr-2 text-right">
									<SkeletonBar width="4ch" height="1rem" />
								</td>
								<td className="hidden p-2 sm:table-cell">
									<div
										className="h-1.5 animate-pulse rounded-full bg-primary/30"
										style={{ width: w }}
									/>
								</td>
							</tr>
						))}
					</tbody>
				</table>
			</div>
		);
	}

	if (artists.length === 0) {
		return (
			<p className="py-8 text-center text-sm text-muted-foreground">
				No attributed music streams in this range.
			</p>
		);
	}

	return (
		<div className="max-h-full overflow-auto">
			<table className="w-full text-sm">
				<ArtistHead deltas={deltas} />
				<tbody>
					{artists.map((a, i) => {
						const delta = deltas?.get(a.artistKey);
						return (
							<tr
								key={a.artistKey}
								className="cursor-pointer border-b border-border/50 transition-colors last:border-0 hover:bg-accent/40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
								tabIndex={0}
								aria-label={`Open ${a.artist} profile, ${a.plays} plays`}
								onClick={() => onSelect(a.artistKey, a.artist)}
								onKeyDown={(e) => {
									if (e.key === "Enter" || e.key === " ") {
										e.preventDefault();
										onSelect(a.artistKey, a.artist);
									}
								}}
							>
								<td className="py-2 pr-2 font-mono text-xs text-muted-foreground">
									{i + 1}
								</td>
								<td className="py-2 pr-2 font-medium">{a.artist}</td>
								<td className="py-2 pr-2 text-right font-mono tabular-nums">
									{a.plays.toLocaleString()}
								</td>
								{deltas && <DeltaCell delta={delta} />}
								<td className="py-2 pr-2 text-right font-mono tabular-nums text-muted-foreground">
									{formatDuration(estSeconds(a.plays))}
								</td>
								<td className="py-2 pr-2 text-right font-mono tabular-nums text-muted-foreground">
									{likesByArtist?.get(a.artistKey)?.toLocaleString() ?? "-"}
								</td>
								<td className="hidden p-2 sm:table-cell">
									<div
										className="h-1.5 rounded-full bg-primary/60"
										style={{
											width: `${max > 0 ? Math.max((a.plays / max) * 100, 2) : 0}%`,
										}}
									/>
								</td>
							</tr>
						);
					})}
				</tbody>
			</table>
		</div>
	);
});

/** Column headers, shared by the loading rows and the real rows. */
function ArtistHead({ deltas }: { deltas?: Map<string, ArtistDelta> }) {
	return (
		<thead className="sticky top-0 z-10 bg-background">
			<tr className="border-b text-left text-xs text-muted-foreground">
				<th scope="col" className="py-2 pr-2 font-medium">
					#
				</th>
				<th scope="col" className="py-2 pr-2 font-medium">
					Artist
				</th>
				<th scope="col" className="py-2 pr-2 text-right font-medium">
					Plays
				</th>
				{deltas && (
					<th scope="col" className="py-2 pr-2 text-right font-medium">
						vs snap
					</th>
				)}
				<th scope="col" className="py-2 pr-2 text-right font-medium">
					Est. time
				</th>
				<th scope="col" className="py-2 pr-2 text-right font-medium">
					Likes
				</th>
				<th scope="col" className="hidden p-2 font-medium sm:table-cell">
					Share
				</th>
			</tr>
		</thead>
	);
}

/** Snapshot delta: arrow glyph carries the direction, color is a cue. */
function DeltaCell({ delta }: { delta: ArtistDelta | undefined }) {
	if (!delta) {
		return <td className="py-2 pr-2 text-right text-muted-foreground">-</td>;
	}
	if (delta.pct === null) {
		return (
			<td className="py-2 pr-2 text-right text-xs text-muted-foreground">
				new
			</td>
		);
	}
	const pct = Math.round(delta.pct * 100);
	const up = pct >= 0;
	return (
		<td
			className={`py-2 pr-2 text-right font-mono text-xs tabular-nums ${up ? "text-[#0ca30c]" : "text-[#e66767]"}`}
		>
			{up ? "▲" : "▼"} {Math.abs(pct)}%
		</td>
	);
}

type ArtistSort = "plays" | "likes" | "delta" | "name";

/** Sort key for "Change vs snapshot": new artists first, then by change. */
function deltaRank(d: ArtistDelta | undefined): number {
	if (!d) return Number.NEGATIVE_INFINITY;
	return d.pct === null ? Number.POSITIVE_INFINITY : d.pct;
}

/** Phone layout: list rows with a "Sort by" menu (MOBILE.md §3.4). */
function ArtistRows({
	artists,
	onSelect,
	likesByArtist,
	deltas,
	loading,
}: {
	artists: ArtistAgg[];
	onSelect: (artistKey: string, artist: string) => void;
	likesByArtist?: Map<string, number>;
	deltas?: Map<string, ArtistDelta>;
	loading: boolean;
}) {
	const [sort, setSort] = useState<ArtistSort>("plays");
	const options: Array<{ key: ArtistSort; label: string }> = [
		{ key: "plays", label: "Plays" },
	];
	if (likesByArtist) options.push({ key: "likes", label: "Likes" });
	if (deltas) options.push({ key: "delta", label: "Change vs snapshot" });
	options.push({ key: "name", label: "Name" });
	const active = options.some((o) => o.key === sort) ? sort : "plays";

	// Ranks stay the plays ranks whatever the order, as in the app.
	const rows = useMemo(() => {
		const ranked = artists.map((a, i) => ({ a, rank: i + 1 }));
		if (active === "likes") {
			ranked.sort(
				(x, y) =>
					(likesByArtist?.get(y.a.artistKey) ?? 0) -
						(likesByArtist?.get(x.a.artistKey) ?? 0) || x.rank - y.rank,
			);
		} else if (active === "delta") {
			ranked.sort(
				(x, y) =>
					deltaRank(deltas?.get(y.a.artistKey)) -
						deltaRank(deltas?.get(x.a.artistKey)) || x.rank - y.rank,
			);
		} else if (active === "name") {
			ranked.sort((x, y) => x.a.artist.localeCompare(y.a.artist));
		}
		return ranked;
	}, [artists, active, likesByArtist, deltas]);

	if (loading) return <LeaderRowsSkeleton />;
	if (artists.length === 0) {
		return (
			<p className="py-8 text-center text-sm text-muted-foreground">
				No attributed music streams in this range.
			</p>
		);
	}
	const max = artists[0]?.plays ?? 0;
	return (
		<div className="max-h-full overflow-auto">
			<SortSelect value={active} options={options} onChange={setSort} />
			<ul>
				{rows.map(({ a, rank }) => {
					const likes = likesByArtist?.get(a.artistKey);
					const delta = deltas ? deltaText(deltas.get(a.artistKey)) : null;
					return (
						<LeaderRow
							key={a.artistKey}
							rank={rank}
							title={a.artist}
							subtitle={[
								`est. ${formatDuration(estSeconds(a.plays))}`,
								likes !== undefined
									? `${likes.toLocaleString()} ${likes === 1 ? "like" : "likes"}`
									: null,
							]
								.filter(Boolean)
								.join(" · ")}
							value={a.plays.toLocaleString()}
							share={max > 0 ? a.plays / max : 0}
							label={`Open ${a.artist} profile, ${a.plays} plays`}
							onOpen={() => onSelect(a.artistKey, a.artist)}
							trailing={
								delta && (
									<span
										className={`w-12 shrink-0 text-right font-mono text-xs tabular-nums ${delta.cls}`}
									>
										{delta.text}
									</span>
								)
							}
						/>
					);
				})}
			</ul>
		</div>
	);
}

/** Same glyphs and colors as the desktop `DeltaCell`. */
function deltaText(delta: ArtistDelta | undefined): {
	text: string;
	cls: string;
} {
	if (!delta) return { text: "-", cls: "text-muted-foreground" };
	if (delta.pct === null) return { text: "new", cls: "text-muted-foreground" };
	const pct = Math.round(delta.pct * 100);
	return pct >= 0
		? { text: `▲ ${pct}%`, cls: "text-[#0ca30c]" }
		: { text: `▼ ${Math.abs(pct)}%`, cls: "text-[#e66767]" };
}
