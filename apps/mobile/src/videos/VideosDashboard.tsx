import { autoBucket } from "@musalytics/core/analytics/buckets";
/**
 * The Videos tab (docs/MOBILE.md §6.3), mirroring the web `VideoView`: the
 * same `videoDashboard` request, the same cards in the same order, in the
 * phone layout of the mockups. Every number comes from the engine through
 * `useAnalytics`; this component only filters the at-most-25 channel rows and
 * shapes the 24 + 7 histogram values for the bars.
 */
import type { RequestFor } from "@musalytics/core/analytics/protocol";
import {
	HOUR_BARS_LABEL,
	viewingTrendLabel,
	WEEKDAY_BARS_LABEL,
} from "@musalytics/core/lib/chartLabels";
import { Stack } from "expo-router";
import { useMemo, useState } from "react";
import { Platform, Pressable, StyleSheet, View } from "react-native";

import { BarsChart } from "@/charts/BarsChart";
import { HeatmapCalendar } from "@/charts/HeatmapCalendar";
import { TrendLineChart } from "@/charts/TrendLineChart";
import { AppText } from "@/components/AppText";
import { DateRangeDialog } from "@/components/DateRangeDialog";
import { EmptyState } from "@/components/EmptyState";
import { FilterChips } from "@/components/FilterChips";
import { Icon } from "@/components/Icon";
import { ListRow } from "@/components/ListRow";
import { Screen } from "@/components/Screen";
import { Skeleton } from "@/components/Skeleton";
import { StatTile } from "@/components/StatTile";
import { useAnalytics } from "@/engine/useAnalytics";
import { formatCount, isoDay, matchesQuery } from "@/music/format";
import { RowsSkeleton } from "@/music/Leaderboards";
import { ShareableCard } from "@/share/ShareableCard";
import { useDatasetStore } from "@/state/dataset";
import { useFilterStore, useResolvedRange } from "@/state/filters";
import { colors, space } from "@/theme";
import { uiIcons } from "@/theme/uiIcons";

import {
	emptyViewsMessage,
	firstWatchLine,
	hourBars,
	trendSubtitle,
	unattributedNote,
	videosSubtitle,
	weekdayBars,
} from "./format";

/** Rows shown before "Show all 25", as on Music. */
const COLLAPSED_ROWS = 10;

export function VideosDashboard() {
	const meta = useDatasetStore((s) => s.meta);
	const custom = useFilterStore((s) => s.custom);
	const preset = useFilterStore((s) => s.preset);
	const selectedYear = useFilterStore((s) => s.selectedYear);
	const setCustom = useFilterStore((s) => s.setCustom);
	const reset = useFilterStore((s) => s.reset);
	const { from, to, label } = useResolvedRange();
	const bucket = autoBucket(from, to);

	const [showAll, setShowAll] = useState(false);
	const [pickerOpen, setPickerOpen] = useState(false);
	const [query, setQuery] = useState("");

	const request = useMemo<RequestFor<"videoDashboard">>(
		() => ({ name: "videoDashboard", range: { from, to }, bucket }),
		[from, to, bucket],
	);
	const dashboard = useAnalytics(request);
	const data = dashboard.data;
	const loading = dashboard.pending || data === null;
	const summary = data?.summary;
	const empty = summary !== undefined && summary.totalPlays === 0;

	const channels = useMemo(() => {
		const all = (data?.channels ?? []).map((c, i) => ({ ...c, rank: i + 1 }));
		return query ? all.filter((c) => matchesQuery(c.channel, query)) : all;
	}, [data, query]);
	const visible =
		showAll || query ? channels : channels.slice(0, COLLAPSED_ROWS);
	const maxViews = data?.channels[0]?.plays ?? 0;
	const note = unattributedNote(summary?.unattributed ?? 0);
	const hours = useMemo(() => hourBars(data?.hours ?? []), [data]);
	const weekdays = useMemo(() => weekdayBars(data?.weekdays ?? []), [data]);

	return (
		<>
			<Stack.SearchBar
				placeholder="Search channels"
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
					accessibilityLabel="Date range"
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
				</Stack.Toolbar.Menu>
			</Stack.Toolbar>

			<Screen testID="videos-screen">
				<AppText tone="muted" testID="videos-subtitle" style={styles.subtitle}>
					{videosSubtitle(label, summary ? summary.totalPlays : null)}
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
						[0, 1, 2].map((i) => (
							<View key={i} style={styles.statSkeleton}>
								<Skeleton width="60%" height={12} />
								<Skeleton width="45%" height={22} />
							</View>
						))
					) : (
						<>
							<StatTile
								label="Videos watched"
								value={formatCount(summary.totalPlays)}
							/>
							<StatTile
								label="Channels"
								value={formatCount(summary.uniqueChannels)}
							/>
							<View style={styles.wide}>
								<StatTile label="Range" value={label} />
							</View>
						</>
					)}
				</View>

				{empty ? (
					<EmptyState
						title={emptyViewsMessage(meta?.maxTs ?? null)}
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
							title="Top channels"
							subtitle={label}
							testID="card-channels"
						>
							{loading ? (
								<RowsSkeleton />
							) : (
								<View>
									{visible.length === 0 ? (
										<AppText tone="muted" style={styles.emptyRows}>
											{query
												? "No channel matches your search."
												: "No YouTube views in this range."}
										</AppText>
									) : (
										visible.map((c, i) => (
											<ListRow
												key={c.channelId ?? c.channel}
												rank={c.rank}
												title={c.channel}
												subtitle={firstWatchLine(c.firstWatch)}
												value={formatCount(c.plays)}
												share={maxViews > 0 ? c.plays / maxViews : 0}
												last={i === visible.length - 1}
												accessibilityLabel={`${c.channel}, ${formatCount(c.plays)} views, ${firstWatchLine(c.firstWatch)}`}
												testID={`channel-row-${c.rank}`}
											/>
										))
									)}
									{!query && channels.length > COLLAPSED_ROWS ? (
										<Pressable
											onPress={() => setShowAll((v) => !v)}
											accessibilityRole="button"
											style={styles.more}
											testID="channels-more"
										>
											<AppText variant="label" tone="muted">
												{showAll
													? "Show top 10"
													: `Show all ${channels.length}`}
											</AppText>
										</Pressable>
									) : null}
									{note ? (
										<AppText
											variant="caption"
											tone="muted"
											style={styles.foot}
											testID="channels-unattributed"
										>
											{note}
										</AppText>
									) : null}
								</View>
							)}
						</ShareableCard>

						<ShareableCard
							title="Viewing trend"
							subtitle={trendSubtitle(bucket)}
							testID="card-trend"
						>
							{loading ? (
								<Skeleton height={180} />
							) : (
								<TrendLineChart
									data={data.trend}
									seriesLabel="Views"
									accessibilityLabel={viewingTrendLabel(bucket)}
								/>
							)}
						</ShareableCard>

						<ShareableCard
							title="Watch-time calendar"
							subtitle={`Streams per day · ${label}`}
							testID="card-calendar"
						>
							{loading ? (
								<Skeleton height={150} />
							) : (
								<HeatmapCalendar calendar={data.calendar} testID="calendar" />
							)}
						</ShareableCard>

						<ShareableCard
							title="Peak viewing hours"
							subtitle="Local time of day, peak hour highlighted"
							testID="card-hours"
						>
							{loading ? (
								<Skeleton height={200} />
							) : (
								<BarsChart
									data={hours}
									labelEvery={6}
									accessibilityLabel={HOUR_BARS_LABEL}
									testID="hours-chart"
								/>
							)}
						</ShareableCard>

						<ShareableCard
							title="Day of week"
							subtitle="Views per weekday"
							testID="card-weekdays"
						>
							{loading ? (
								<Skeleton height={200} />
							) : (
								<BarsChart
									data={weekdays}
									accessibilityLabel={WEEKDAY_BARS_LABEL}
									testID="weekdays-chart"
								/>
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
	wide: { flexBasis: "100%", flexDirection: "row" },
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
	more: { alignItems: "center", paddingTop: space.sm },
	emptyRows: { paddingVertical: space.xl, textAlign: "center" },
	foot: {
		marginTop: space.xs,
		paddingTop: space.sm,
		borderTopWidth: StyleSheet.hairlineWidth,
		borderTopColor: colors.border,
	},
});
