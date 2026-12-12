import { estSeconds, type TrackAgg } from "@musalytics/core/analytics/queries";
import { formatDuration } from "@musalytics/core/lib/format";
import { memo, useMemo, useState } from "react";

import {
	LeaderRow,
	LeaderRowsSkeleton,
	SortSelect,
} from "@/components/LeaderRows";
import { SKELETON_ROW_WIDTHS, SkeletonBar } from "@/components/SkeletonText";
import { useIsPhone } from "@/lib/useIsPhone";

export const TopTracksTable = memo(function TopTracksTable({
	tracks,
	showArtist = true,
	loading = false,
}: {
	tracks: TrackAgg[];
	showArtist?: boolean;
	/** Real header + skeleton rows, so the card keeps its size. */
	loading?: boolean;
}) {
	const isPhone = useIsPhone();
	if (isPhone) {
		return (
			<TrackRows tracks={tracks} showArtist={showArtist} loading={loading} />
		);
	}
	if (loading) {
		return (
			<div className="max-h-full overflow-auto" aria-hidden="true">
				<table className="w-full text-sm">
					<thead className="sticky top-0 z-10 bg-background">
						<tr className="border-b text-left text-xs text-muted-foreground">
							<th scope="col" className="py-2 pr-2 font-medium">
								#
							</th>
							<th scope="col" className="py-2 pr-2 font-medium">
								Track
							</th>
							{showArtist && (
								<th scope="col" className="py-2 pr-2 font-medium">
									Artist
								</th>
							)}
							<th scope="col" className="py-2 pr-2 text-right font-medium">
								Plays
							</th>
							<th scope="col" className="p-2 text-right font-medium">
								Est. time
							</th>
						</tr>
					</thead>
					<tbody>
						{SKELETON_ROW_WIDTHS.map((w) => (
							<tr key={w} className="border-b border-border/50 last:border-0">
								<td className="py-2 pr-2">
									<SkeletonBar width="2ch" height="1rem" />
								</td>
								<td className="py-2 pr-2">
									<SkeletonBar width={w} height="1rem" />
								</td>
								{showArtist && (
									<td className="py-2 pr-2">
										<SkeletonBar width="8ch" height="1rem" />
									</td>
								)}
								<td className="py-2 pr-2 text-right">
									<SkeletonBar width="6ch" height="1rem" />
								</td>
								<td className="p-2 text-right">
									<SkeletonBar width="5ch" height="1rem" />
								</td>
							</tr>
						))}
					</tbody>
				</table>
			</div>
		);
	}

	if (tracks.length === 0) {
		return (
			<p className="py-8 text-center text-sm text-muted-foreground">
				No music streams in this range.
			</p>
		);
	}

	return (
		<div className="max-h-full overflow-auto">
			<table className="w-full text-sm">
				<thead className="sticky top-0 z-10 bg-background">
					<tr className="border-b text-left text-xs text-muted-foreground">
						<th scope="col" className="py-2 pr-2 font-medium">
							#
						</th>
						<th scope="col" className="py-2 pr-2 font-medium">
							Track
						</th>
						{showArtist && (
							<th scope="col" className="py-2 pr-2 font-medium">
								Artist
							</th>
						)}
						<th scope="col" className="py-2 pr-2 text-right font-medium">
							Plays
						</th>
						<th scope="col" className="p-2 text-right font-medium">
							Est. time
						</th>
					</tr>
				</thead>
				<tbody>
					{tracks.map((t, i) => (
						<tr
							key={`${t.artistKey}|${t.trackKey}`}
							className="border-b border-border/50 last:border-0"
						>
							<td className="py-2 pr-2 font-mono text-xs text-muted-foreground">
								{i + 1}
							</td>
							<td className="py-2 pr-2 font-medium">{t.title}</td>
							{showArtist && (
								<td className="py-2 pr-2 text-muted-foreground">
									{t.artist ?? "-"}
								</td>
							)}
							<td className="py-2 pr-2 text-right font-mono tabular-nums">
								{t.plays.toLocaleString()}
							</td>
							<td className="p-2 text-right font-mono tabular-nums text-muted-foreground">
								{formatDuration(estSeconds(t.plays))}
							</td>
						</tr>
					))}
				</tbody>
			</table>
		</div>
	);
});

type TrackSort = "plays" | "title" | "artist";

/** Phone layout: list rows with a "Sort by" menu (MOBILE.md §3.4). */
function TrackRows({
	tracks,
	showArtist,
	loading,
}: {
	tracks: TrackAgg[];
	showArtist: boolean;
	loading: boolean;
}) {
	const [sort, setSort] = useState<TrackSort>("plays");
	const options: Array<{ key: TrackSort; label: string }> = [
		{ key: "plays", label: "Plays" },
		{ key: "title", label: "Track" },
	];
	if (showArtist) options.push({ key: "artist", label: "Artist" });
	const rows = useMemo(() => {
		const ranked = tracks.map((t, i) => ({ t, rank: i + 1 }));
		if (sort === "title") {
			ranked.sort((x, y) => x.t.title.localeCompare(y.t.title));
		} else if (sort === "artist") {
			ranked.sort(
				(x, y) =>
					(x.t.artist ?? "").localeCompare(y.t.artist ?? "") || x.rank - y.rank,
			);
		}
		return ranked;
	}, [tracks, sort]);

	if (loading) return <LeaderRowsSkeleton />;
	if (tracks.length === 0) {
		return (
			<p className="py-8 text-center text-sm text-muted-foreground">
				No music streams in this range.
			</p>
		);
	}
	const max = tracks[0]?.plays ?? 0;
	return (
		<div className="max-h-full overflow-auto">
			<SortSelect value={sort} options={options} onChange={setSort} />
			<ul>
				{rows.map(({ t, rank }) => (
					<LeaderRow
						key={`${t.artistKey}|${t.trackKey}`}
						rank={rank}
						title={t.title}
						subtitle={[
							showArtist ? (t.artist ?? "-") : null,
							`est. ${formatDuration(estSeconds(t.plays))}`,
						]
							.filter(Boolean)
							.join(" · ")}
						value={t.plays.toLocaleString()}
						share={max > 0 ? t.plays / max : 0}
					/>
				))}
			</ul>
		</div>
	);
}
