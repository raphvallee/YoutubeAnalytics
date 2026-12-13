import { autoBucket } from "@musalytics/core/analytics/buckets";
/**
 * The Music tab (docs/MOBILE.md §6.1), mirroring the web `MusicView`:
 * the same requests, the same cards in the same order, in the phone layout of
 * the mockups. Every number comes from the engine through `useAnalytics`;
 * this component only re-orders and filters the at-most-25 rows it is given.
 */
import type { RequestFor } from "@musalytics/core/analytics/protocol";
import { compareTrendLabel } from "@musalytics/core/lib/chartLabels";
import { Stack, useRouter } from "expo-router";
import {
	useCallback,
	useEffect,
	useMemo,
	useState,
	useSyncExternalStore,
} from "react";
import { Platform, Pressable, StyleSheet, View } from "react-native";

import { StackedAreaChart } from "@/charts/StackedAreaChart";
import { TrendLineChart } from "@/charts/TrendLineChart";
import { AppText } from "@/components/AppText";
import { DateRangeDialog } from "@/components/DateRangeDialog";
import { EmptyState } from "@/components/EmptyState";
import { FilterChips } from "@/components/FilterChips";
import { Icon } from "@/components/Icon";
import { Menu } from "@/components/Menu";
import { ModeSegments } from "@/components/ModeSegments";
import { Screen } from "@/components/Screen";
import { Skeleton } from "@/components/Skeleton";
import { StatTile } from "@/components/StatTile";
import { analytics } from "@/engine/client";
import { useAnalytics } from "@/engine/useAnalytics";
import { ShareableCard } from "@/share/ShareableCard";
import { useDatasetStore } from "@/state/dataset";
import { useFilterStore, useResolvedRange } from "@/state/filters";
import { useSnapshotsStore } from "@/state/snapshots";
import { colors, fonts, space } from "@/theme";
import { uiIcons } from "@/theme/uiIcons";

import {
	ARTIST_SORT_LABELS,
	type ArtistSort,
	emptyRangeMessage,
	formatCount,
	formatEst,
	isoDay,
	matchesQuery,
	rangeSubtitle,
	sortArtists,
} from "./format";
import { ArtistRows, RowsSkeleton, TrackRows } from "./Leaderboards";

/** Rows shown before "Show all 25" (mockup). */
const COLLAPSED_ROWS = 10;

function useAnalyticsGeneration(): number {
	return useSyncExternalStore(
		analytics.subscribeAnalyticsGeneration,
		analytics.analyticsGeneration,
		analytics.analyticsGeneration,
	);
}

export function MusicDashboard() {
	const router = useRouter();
	const meta = useDatasetStore((s) => s.meta);
	const likesCount = useDatasetStore((s) => s.likesCount);
	const custom = useFilterStore((s) => s.custom);
	const preset = useFilterStore((s) => s.preset);
	const selectedYear = useFilterStore((s) => s.selectedYear);
	const setCustom = useFilterStore((s) => s.setCustom);
	const reset = useFilterStore((s) => s.reset);
	const snapshots = useSnapshotsStore((s) => s.list);
	const snapActive = useSnapshotsStore((s) => s.active);
	const snapLoadedGen = useSnapshotsStore((s) => s.loadedGeneration);
	const selectSnapshot = useSnapshotsStore((s) => s.select);
	const generation = useAnalyticsGeneration();
	const { from, to, label } = useResolvedRange();
	const bucket = autoBucket(from, to);

	const [expand, setExpand] = useState(false);
	const [sort, setSort] = useState<ArtistSort>("plays");
	const [sortOpen, setSortOpen] = useState(false);
	const [showAll, setShowAll] = useState(false);
	const [pickerOpen, setPickerOpen] = useState(false);
	const [query, setQuery] = useState("");

	useEffect(() => {
		void useSnapshotsStore.getState().reload();
	}, []);

	const dashboardRequest = useMemo<RequestFor<"musicDashboard">>(
		() => ({ name: "musicDashboard", range: { from, to } }),
		[from, to],
	);
	const dashboard = useAnalytics(dashboardRequest);
	const likesRequest = useMemo<RequestFor<"likesDashboard"> | null>(
		() => (likesCount > 0 ? { name: "likesDashboard" } : null),
		[likesCount],
	);
	const likesMatch = useAnalytics(likesRequest);
	const data = dashboard.data;
	const compareRequest = useMemo<RequestFor<"compare"> | null>(() => {
		if (snapActive === null || data === null) return null;
		if (snapLoadedGen !== generation) return null;
		return {
			name: "compare",
			range: { from, to },
			bucket,
			artists: data.artists,
			snapshotId: snapActive.id,
		};
	}, [snapActive, snapLoadedGen, generation, data, from, to, bucket]);
	const compare = useAnalytics(compareRequest);

	const loading = dashboard.pending || data === null;
	const summary = data?.summary;
	const likesByArtist =
		likesMatch.data && likesMatch.data.total > 0
			? likesMatch.data.byArtist
			: undefined;
	const deltas = compare.data?.deltas ?? null;
	const compareOn = snapActive !== null && deltas !== null;
	const empty = summary !== undefined && summary.totalPlays === 0;

	const artists = useMemo(() => {
		const sorted = sortArtists(
			data?.artists ?? [],
			sort,
			likesByArtist,
			deltas,
		);
		return query ? sorted.filter((a) => matchesQuery(a.artist, query)) : sorted;
	}, [data, sort, likesByArtist, deltas, query]);
	const tracks = useMemo(
		() =>
			query
				? (data?.tracks ?? []).filter(
						(t) =>
							matchesQuery(t.title, query) || matchesQuery(t.artist, query),
					)
				: (data?.tracks ?? []),
		[data, query],
	);
	const visibleArtists =
		showAll || query ? artists : artists.slice(0, COLLAPSED_ROWS);

	const openArtist = useCallback(
		(key: string, name: string) => {
			router.push({ pathname: "/artist/[key]", params: { key, name } });
		},
		[router],
	);
	const shareArtist = useCallback(
		(key: string, name: string) => {
			router.push({
				pathname: "/artist/[key]",
				params: { key, name, share: "1" },
			});
		},
		[router],
	);

	const sortOptions: ArtistSort[] = [
		"plays",
		...(likesByArtist ? (["likes"] as const) : []),
		...(compareOn ? (["delta"] as const) : []),
		"name",
	];

	return (
		<>
			<Stack.SearchBar
				placeholder="Search artists and tracks"
				onChangeText={(e) => setQuery(e.nativeEvent.text)}
				onCancelButtonPress={() => setQuery("")}
				onClose={() => setQuery("")}
				textColor={colors.foreground}
				hintTextColor={colors.mutedForeground}
				headerIconColor={colors.foreground}
				tintColor={colors.foreground}
				barTintColor={colors.card}
			/>
			<Stack.Toolbar placement="right" tintColor={colors.foreground}>
				<Stack.Toolbar.Menu
					icon={Platform.OS === "ios" ? "calendar" : uiIcons.dateRange}
					accessibilityLabel="Date range and compare"
				>
					<Stack.Toolbar.MenuAction onPress={() => setPickerOpen(true)}>
						Custom range…
					</Stack.Toolbar.MenuAction>
					<Stack.Toolbar.MenuAction
						onPress={reset}
						disabled={preset === "all" && selectedYear === null}
					>
						Reset
					</Stack.Toolbar.MenuAction>
					<Stack.Toolbar.Menu title="Compare with snapshot">
						<Stack.Toolbar.MenuAction
							isOn={snapActive === null}
							onPress={() => void selectSnapshot(null)}
						>
							Off
						</Stack.Toolbar.MenuAction>
						{snapshots.map((s) => (
							<Stack.Toolbar.MenuAction
								key={s.id}
								isOn={snapActive?.id === s.id}
								subtitle={`${formatCount(s.row_count)} rows`}
								onPress={() => void selectSnapshot(s.id)}
							>
								{s.name}
							</Stack.Toolbar.MenuAction>
						))}
						{snapshots.length === 0 ? (
							<Stack.Toolbar.MenuAction disabled>
								No snapshots yet
							</Stack.Toolbar.MenuAction>
						) : null}
					</Stack.Toolbar.Menu>
				</Stack.Toolbar.Menu>
			</Stack.Toolbar>

			<Screen testID="music-screen">
				<AppText tone="muted" testID="music-subtitle" style={styles.subtitle}>
					{rangeSubtitle(label, summary ? summary.totalPlays : null)}
				</AppText>
				<FilterChips
					years={data?.years ?? []}
					customLabel={preset === "custom" ? label : null}
					onCustomPress={() => setPickerOpen(true)}
				/>

				{dashboard.error ? (
					<AppText tone="destructive">
						Could not update these numbers: {dashboard.error}
					</AppText>
				) : null}

				<View style={styles.stats}>
					{loading || !summary ? (
						[0, 1, 2, 3].map((i) => (
							<View key={i} style={styles.statSkeleton}>
								<Skeleton width="60%" height={12} />
								<Skeleton width="45%" height={22} />
							</View>
						))
					) : (
						<>
							<StatTile
								label="Music plays"
								value={formatCount(summary.totalPlays)}
							/>
							<StatTile
								label="Artists"
								value={formatCount(summary.uniqueArtists)}
							/>
							<StatTile
								label="Unique tracks"
								value={formatCount(summary.uniqueTracks)}
							/>
							<StatTile
								label="Est. listening"
								value={formatEst(summary.totalPlays)}
								hint="plays × 3.5 min"
							/>
						</>
					)}
				</View>

				{empty ? (
					<EmptyState
						title={emptyRangeMessage(meta?.maxTs ?? null)}
						message="Pick another range, or import a newer export to fill the gap."
						icon={
							<Icon
								ios="calendar"
								android="date_range"
								color={colors.mutedForeground}
							/>
						}
					/>
				) : (
					<>
						<ShareableCard
							title="Favorite artists"
							subtitle={label}
							testID="card-artists"
							actions={
								<View>
									<Pressable
										onPress={() => setSortOpen(true)}
										accessibilityRole="button"
										accessibilityLabel={`Sort by, ${ARTIST_SORT_LABELS[sort]}`}
										hitSlop={6}
										style={({ pressed }) => [
											styles.sort,
											pressed && styles.pressed,
										]}
										testID="sort-button"
									>
										<Icon
											ios="arrow.up.arrow.down"
											android="sort"
											size={14}
											color={colors.mutedForeground}
										/>
										<AppText variant="caption" tone="muted">
											{ARTIST_SORT_LABELS[sort]}
										</AppText>
									</Pressable>
									<Menu
										open={sortOpen}
										onClose={() => setSortOpen(false)}
										title="Sort by"
										anchor={{ right: 0, top: 30 }}
										items={sortOptions.map((key) => ({
											label: ARTIST_SORT_LABELS[key],
											selected: key === sort,
											onPress: () => setSort(key),
										}))}
									/>
								</View>
							}
						>
							{loading ? (
								<RowsSkeleton />
							) : (
								<>
									<ArtistRows
										artists={visibleArtists}
										maxPlays={data.artists[0]?.plays ?? 0}
										likes={likesByArtist}
										deltas={deltas}
										compareOn={compareOn}
										onOpen={openArtist}
										onShare={shareArtist}
									/>
									{!query && artists.length > COLLAPSED_ROWS ? (
										<Pressable
											onPress={() => setShowAll((v) => !v)}
											accessibilityRole="button"
											style={styles.more}
											testID="artists-more"
										>
											<AppText variant="label" tone="muted">
												{showAll ? "Show top 10" : `Show all ${artists.length}`}
											</AppText>
										</Pressable>
									) : null}
								</>
							)}
						</ShareableCard>

						{snapActive && compare.data?.snapshotTrend ? (
							<ShareableCard
								title={`Compare: ${snapActive.name}`}
								subtitle={`Total music plays per ${bucket}, current vs snapshot`}
							>
								<TrendLineChart
									data={compare.data.currentTrend}
									compareData={compare.data.snapshotTrend}
									compareLabel={snapActive.name}
									accessibilityLabel={compareTrendLabel(
										bucket,
										snapActive.name,
									)}
								/>
							</ShareableCard>
						) : snapActive ? (
							<ShareableCard title={`Compare: ${snapActive.name}`}>
								<Skeleton height={180} />
							</ShareableCard>
						) : null}

						<ShareableCard
							title="Taste over time"
							subtitle="Monthly plays, top 8 artists + Other"
							testID="card-taste"
						>
							<ModeSegments
								value={expand ? "share" : "absolute"}
								options={[
									{ value: "absolute", label: "Absolute" },
									{ value: "share", label: "Share" },
								]}
								onChange={(v) => setExpand(v === "share")}
								accessibilityLabel="Stack mode"
							/>
							{loading ? (
								<Skeleton height={200} />
							) : (
								<StackedAreaChart
									rows={data.macro.rows}
									seriesNames={data.macro.seriesNames}
									expand={expand}
									testID="taste-chart"
								/>
							)}
						</ShareableCard>

						<ShareableCard
							title="Track eras"
							subtitle="Monthly plays of the top 8 tracks in range"
						>
							{loading ? (
								<Skeleton height={200} />
							) : (
								<StackedAreaChart
									rows={data.eras.rows}
									seriesNames={data.eras.seriesNames}
								/>
							)}
						</ShareableCard>

						<ShareableCard
							title="Top tracks"
							subtitle={label}
							testID="card-tracks"
						>
							{loading ? (
								<RowsSkeleton />
							) : (
								<TrackRows tracks={tracks} onOpenArtist={openArtist} />
							)}
						</ShareableCard>
					</>
				)}
			</Screen>

			<DateRangeDialog
				open={pickerOpen}
				from={
					custom.from ||
					(meta
						? isoDay(
								new Date(Math.max(meta.minTs, meta.maxTs - 30 * 86_400_000)),
							)
						: "")
				}
				to={custom.to || (meta ? isoDay(new Date(meta.maxTs)) : "")}
				onConfirm={(a, b) => {
					setPickerOpen(false);
					setCustom({ from: a, to: b });
				}}
				onDismiss={() => setPickerOpen(false)}
			/>
		</>
	);
}

const styles = StyleSheet.create({
	subtitle: { marginTop: -space.xs },
	stats: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
	statSkeleton: {
		flexGrow: 1,
		flexBasis: "45%",
		minHeight: 76,
		borderWidth: StyleSheet.hairlineWidth * 2,
		borderColor: colors.border,
		borderRadius: 10,
		padding: space.md,
		gap: space.sm,
		justifyContent: "space-between",
	},
	sort: {
		flexDirection: "row",
		alignItems: "center",
		gap: 4,
		height: 30,
		paddingHorizontal: space.sm,
		borderRadius: 15,
		borderWidth: StyleSheet.hairlineWidth * 2,
		borderColor: colors.border,
	},
	pressed: { backgroundColor: colors.accent },
	more: { alignItems: "center", paddingTop: space.sm },
	title: { fontFamily: fonts.semibold },
});
