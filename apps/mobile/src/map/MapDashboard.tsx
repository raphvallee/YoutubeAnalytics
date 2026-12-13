/**
 * The Map tab (docs/MOBILE.md §6.4), mirroring the web `MapWorldView`: the
 * all-time `originPlays` request (the shared time filter does not apply),
 * the origin cache from SQLite, the world map and the ranked origins list.
 *
 * Opening the tab starts the lookup at once while it is on, and the one-time
 * notice sheet slides up over it (it informs, it does not ask, §2.6).
 */

import type { RequestFor } from "@musalytics/core/analytics/protocol";
import { useIsFocused, useRouter } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import { AppText } from "@/components/AppText";
import { ModeSegments } from "@/components/ModeSegments";
import { Screen } from "@/components/Screen";
import { useAnalytics } from "@/engine/useAnalytics";
import { formatCount } from "@/music/format";
import { RowsSkeleton } from "@/music/Leaderboards";
import { ShareableCard } from "@/share/ShareableCard";
import { useOriginsStore } from "@/state/origins";
import { colors, fonts, palette, radius, space } from "@/theme";

import { OriginsDisabled } from "./OriginsDisabled";
import {
	type MapMode,
	mapPoints,
	type OriginRow,
	originRows,
	PRECISION_LABEL,
	placedLine,
	shadedCountryIds,
} from "./points";
import { MapLegend, WorldMap } from "./WorldMap";

const MODES: { value: MapMode; label: string }[] = [
	{ value: "dots", label: "Dots" },
	{ value: "heat", label: "Heat" },
	{ value: "heat-plays", label: "Heat · plays" },
];

const ORIGINS_REQUEST: RequestFor<"originPlays"> = { name: "originPlays" };
const COLLAPSED_ROWS = 10;
const PAGE_ROWS = 50;

export function MapDashboard() {
	const router = useRouter();
	const hydrated = useOriginsStore((s) => s.hydrated);
	const enabled = useOriginsStore((s) => s.enabled);
	const noticeSeen = useOriginsStore((s) => s.noticeSeen);
	const cache = useOriginsStore((s) => s.cache);
	const running = useOriginsStore((s) => s.running);
	const progress = useOriginsStore((s) => s.progress);
	const error = useOriginsStore((s) => s.error);
	const [mode, setMode] = useState<MapMode>("dots");
	const [mapWidth, setMapWidth] = useState(0);
	const [shown, setShown] = useState(COLLAPSED_ROWS);
	const noticeAsked = useRef(false);

	useEffect(() => {
		void useOriginsStore.getState().init();
	}, []);

	// First open: the lookup starts right away; the notice does not gate it.
	// Keyed on focus, not mount: the native tab bar mounts every tab up front,
	// and the lookup must not start before the user opens the map.
	const focused = useIsFocused();
	useEffect(() => {
		if (!focused || !hydrated || !enabled) return;
		void useOriginsStore.getState().start();
		if (!noticeSeen && !noticeAsked.current) {
			noticeAsked.current = true;
			router.push("/origins-notice");
		}
	}, [focused, hydrated, enabled, noticeSeen, router]);

	const plays = useAnalytics(enabled ? ORIGINS_REQUEST : null);
	const artistPlays = plays.data;
	const loading = artistPlays === null;

	const points = useMemo(
		() => mapPoints(cache, artistPlays),
		[cache, artistPlays],
	);
	const shadedIds = useMemo(
		() => shadedCountryIds(cache, artistPlays),
		[cache, artistPlays],
	);
	const rows = useMemo(
		() => (loading ? [] : originRows(cache, artistPlays)),
		[cache, artistPlays, loading],
	);

	if (hydrated && !enabled) {
		return (
			<Screen testID="map-screen">
				<OriginsDisabled title="The map needs artist origins" />
			</Screen>
		);
	}

	const topPlays = rows[0]?.plays ?? 0;
	const visible = rows.slice(0, shown);

	return (
		<Screen testID="map-screen">
			{running ? (
				<View style={styles.progress} testID="origin-progress">
					<View style={styles.progressLine}>
						<View style={styles.progressText}>
							<AppText>
								Looking up origins…
								{progress.total > 0 ? (
									<>
										{" "}
										<AppText style={styles.bold}>
											{formatCount(progress.done)}
										</AppText>{" "}
										/ {formatCount(progress.total)}
									</>
								) : null}
							</AppText>
							<AppText variant="caption" tone="muted">
								Continues in the background
							</AppText>
						</View>
						<Pressable
							onPress={() => useOriginsStore.getState().cancel()}
							accessibilityRole="button"
							accessibilityLabel="Stop origin lookup"
							testID="origin-stop"
							style={styles.stop}
							hitSlop={8}
						>
							<AppText style={styles.stopLabel}>Stop</AppText>
						</Pressable>
					</View>
					<View style={styles.track}>
						<View
							style={[
								styles.fill,
								{
									width: `${progress.total > 0 ? Math.round((progress.done / progress.total) * 100) : 0}%`,
								},
							]}
						/>
					</View>
				</View>
			) : (
				<AppText tone="muted" testID="origins-placed">
					{placedLine(cache)}
				</AppText>
			)}
			{error ? (
				<AppText tone="destructive">Lookup stopped: {error}</AppText>
			) : null}

			<ModeSegments
				value={mode}
				options={MODES}
				onChange={setMode}
				accessibilityLabel="Map view mode"
				fill
			/>

			<ShareableCard
				title="Where your artists come from"
				subtitle="All-time · artist birth / foundation place, city precision preferred"
				testID="card-map"
			>
				<View
					onLayout={(e) => setMapWidth(Math.floor(e.nativeEvent.layout.width))}
				>
					{mapWidth > 0 ? (
						<WorldMap
							width={mapWidth}
							points={points}
							shadedIds={shadedIds}
							mode={mode}
							loading={loading}
						/>
					) : null}
				</View>
				<MapLegend mode={mode} placed={points.length} />
			</ShareableCard>

			<ShareableCard
				title="Artist origins"
				subtitle="Ranked by all-time plays; unresolved artists listed last"
				testID="card-origins"
			>
				{loading ? (
					<RowsSkeleton />
				) : rows.length === 0 ? (
					<AppText tone="muted" style={styles.empty}>
						{running
							? "The first origins appear here as they resolve."
							: "No origins resolved yet."}
					</AppText>
				) : (
					<View>
						{visible.map((r, i) => (
							<OriginListRow
								key={r.artistKey}
								row={r}
								rank={i + 1}
								share={topPlays > 0 ? r.plays / topPlays : 0}
								last={i === visible.length - 1}
							/>
						))}
						{rows.length > shown ? (
							<Pressable
								onPress={() =>
									setShown((n) =>
										n === COLLAPSED_ROWS ? PAGE_ROWS : n + PAGE_ROWS,
									)
								}
								accessibilityRole="button"
								testID="origins-more"
								style={styles.more}
							>
								<AppText tone="muted">
									{`Show more (${formatCount(rows.length - shown)} left)`}
								</AppText>
							</Pressable>
						) : null}
					</View>
				)}
			</ShareableCard>
		</Screen>
	);
}

function OriginListRow({
	row,
	rank,
	share,
	last,
}: {
	row: OriginRow;
	rank: number;
	share: number;
	last: boolean;
}) {
	const miss = row.precision === "miss";
	return (
		<View
			style={[styles.row, !last && styles.divider]}
			accessibilityLabel={`${row.artistName}, ${PRECISION_LABEL[row.precision]}, ${row.origin}${miss ? "" : `, ${formatCount(row.plays)} plays`}`}
			testID={`origin-row-${rank}`}
		>
			<AppText variant="mono" tone="muted" style={styles.rank}>
				{rank}
			</AppText>
			<View style={styles.main}>
				<AppText numberOfLines={1} style={styles.name}>
					{row.artistName}
					{row.mismatch ? (
						<AppText variant="caption" tone="muted">
							{`  (“${row.resolvedName}”)`}
						</AppText>
					) : null}
				</AppText>
				<View style={styles.originLine}>
					<View
						style={[
							styles.chip,
							row.precision === "city" ? styles.chipCity : null,
						]}
					>
						<AppText
							variant="caption"
							tone={row.precision === "city" ? "default" : "muted"}
							style={row.precision === "city" ? styles.chipCityText : null}
						>
							{PRECISION_LABEL[row.precision]}
						</AppText>
					</View>
					<AppText
						variant="caption"
						tone="muted"
						numberOfLines={1}
						style={styles.originText}
					>
						{row.origin}
					</AppText>
				</View>
			</View>
			<View style={styles.end}>
				<AppText variant="mono" style={styles.value}>
					{miss ? "-" : formatCount(row.plays)}
				</AppText>
				{miss ? null : (
					<View style={styles.shareTrack}>
						<View
							style={[
								styles.shareBar,
								{ width: `${Math.max(6, Math.round(share * 100))}%` },
							]}
						/>
					</View>
				)}
			</View>
		</View>
	);
}

const styles = StyleSheet.create({
	progress: {
		gap: space.sm,
		padding: space.md,
		borderRadius: radius.card,
		borderWidth: StyleSheet.hairlineWidth * 2,
		borderColor: colors.border,
	},
	progressLine: { flexDirection: "row", alignItems: "center", gap: space.sm },
	progressText: { flex: 1, gap: 2 },
	bold: { fontFamily: fonts.semibold },
	stop: {
		paddingHorizontal: space.md,
		paddingVertical: space.xs,
		borderRadius: radius.pill,
		backgroundColor: colors.secondary,
	},
	stopLabel: { fontFamily: fonts.medium },
	track: {
		height: 4,
		borderRadius: 2,
		backgroundColor: colors.secondary,
		overflow: "hidden",
	},
	fill: { height: 4, backgroundColor: palette.series[0] },
	empty: { paddingVertical: space.md },
	more: { paddingTop: space.sm, alignItems: "center" },
	row: {
		flexDirection: "row",
		alignItems: "center",
		gap: space.sm,
		paddingVertical: space.sm,
		minHeight: 44,
	},
	divider: {
		borderBottomWidth: StyleSheet.hairlineWidth,
		borderBottomColor: colors.border,
	},
	rank: { width: 28 },
	main: { flex: 1, gap: 3 },
	name: { fontFamily: fonts.medium },
	originLine: { flexDirection: "row", alignItems: "center", gap: space.xs },
	chip: {
		paddingHorizontal: 5,
		paddingVertical: 1,
		borderRadius: 4,
		borderWidth: StyleSheet.hairlineWidth * 2,
		borderColor: colors.border,
	},
	chipCity: {
		borderColor: "transparent",
		backgroundColor: "rgba(57, 135, 229, 0.12)",
	},
	chipCityText: { color: palette.series[0] },
	originText: { flex: 1 },
	end: { width: 64, alignItems: "flex-end", gap: 4 },
	value: { fontFamily: fonts.monoMedium, fontVariant: ["tabular-nums"] },
	shareTrack: { width: "100%", height: 3 },
	shareBar: {
		height: 3,
		borderRadius: 2,
		backgroundColor: "rgba(229, 229, 229, 0.6)",
	},
});
