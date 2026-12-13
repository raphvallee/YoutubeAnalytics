/**
 * Artist sheet (docs/MOBILE.md §6.2), the phone version of the web
 * `ArtistDrawer`: form sheet on iOS, modal bottom sheet on Android, medium and
 * large detents. Totals line, play frequency (scrub, pinch / pan, range
 * handle), top tracks over time, top tracks. The range is the shared filter.
 *
 * `?share=1` (the "Share card" row action) exports the artist card as an
 * image as soon as its numbers land.
 */

import { autoBucket } from "@musalytics/core/analytics/buckets";
import type { RequestFor } from "@musalytics/core/analytics/protocol";
import { chart } from "@musalytics/tokens";
import * as Clipboard from "expo-clipboard";
import { useLocalSearchParams } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";

import { AffinityChart } from "@/charts/AffinityChart";
import { StackedAreaChart } from "@/charts/StackedAreaChart";
import { AppText } from "@/components/AppText";
import { Icon } from "@/components/Icon";
import { Menu } from "@/components/Menu";
import { Skeleton } from "@/components/Skeleton";
import { useAnalytics } from "@/engine/useAnalytics";
import { bucketAdjective, formatEst, formatPlays } from "@/music/format";
import { RowsSkeleton, TrackRows } from "@/music/Leaderboards";
import type { ViewHandle } from "@/share/captureImage";
import {
	CaptureContext,
	exportMenuItems,
	useImageExport,
} from "@/share/useImageExport";
import { useResolvedRange } from "@/state/filters";
import { colors, fonts, maxContentWidth, space } from "@/theme";
import { uiIcons } from "@/theme/uiIcons";

export default function ArtistSheet() {
	const params = useLocalSearchParams<{
		key: string;
		name?: string;
		share?: string;
	}>();
	const artistKey = params.key ?? "";
	const name = params.name ?? artistKey;
	const { from, to, label } = useResolvedRange();
	const bucket = autoBucket(from, to);
	const request = useMemo<RequestFor<"artistDashboard">>(
		() => ({ name: "artistDashboard", range: { from, to }, artistKey, bucket }),
		[from, to, artistKey, bucket],
	);
	const artist = useAnalytics(request);
	const data = artist.data;
	const cardRef = useRef<ViewHandle>(null);
	const [menu, setMenu] = useState(false);
	const [shareMenu, setShareMenu] = useState(false);
	const { capturing: exporting, exportAs } = useImageExport(cardRef, name);
	const shareOnLoad = useRef(params.share === "1");
	const shareCard = () => exportAs("share");

	useEffect(() => {
		if (!shareOnLoad.current || data === null) return;
		shareOnLoad.current = false;
		// Let the charts lay out before the capture.
		const t = setTimeout(() => void shareCard(), 400);
		return () => clearTimeout(t);
	});

	return (
		<ScrollView
			style={styles.scroll}
			contentContainerStyle={styles.content}
			testID="artist-sheet"
			nestedScrollEnabled
		>
			<View style={styles.column}>
				<View style={styles.header}>
					<AppText
						variant="title"
						accessibilityRole="header"
						numberOfLines={2}
						style={styles.name}
					>
						{name}
					</AppText>
					<View>
						<Pressable
							onPress={() => setShareMenu(true)}
							disabled={data === null || exporting}
							accessibilityRole="button"
							accessibilityLabel={`Share ${name} as an image`}
							hitSlop={8}
							style={({ pressed }) => [
								styles.iconButton,
								pressed && styles.pressed,
							]}
							testID="artist-share"
						>
							<Icon ios="square.and.arrow.up" android="share" size={20} />
						</Pressable>
						<Menu
							open={shareMenu}
							onClose={() => setShareMenu(false)}
							title={name}
							anchor={{ right: 0, top: 40 }}
							items={exportMenuItems((t) => void exportAs(t))}
						/>
					</View>
					<View>
						<Pressable
							onPress={() => setMenu(true)}
							accessibilityRole="button"
							accessibilityLabel="More"
							hitSlop={8}
							style={({ pressed }) => [
								styles.iconButton,
								pressed && styles.pressed,
							]}
						>
							<Icon ios="ellipsis.circle" android="more_vert" size={20} />
						</Pressable>
						<Menu
							open={menu}
							onClose={() => setMenu(false)}
							title={name}
							anchor={{ right: 0, top: 40 }}
							items={[
								{
									label: "Copy name",
									icon: uiIcons.copy,
									onPress: () => void Clipboard.setStringAsync(name),
								},
							]}
						/>
					</View>
				</View>

				<CaptureContext.Provider value={exporting}>
					<View
						ref={cardRef}
						collapsable={false}
						style={[styles.capture, exporting && styles.exporting]}
					>
						{exporting ? (
							<AppText variant="cardTitle" style={styles.exportTitle}>
								{name}
							</AppText>
						) : null}
						{artist.pending ? (
							<View
								style={styles.section}
								accessibilityLabel="Crunching this artist"
							>
								<Skeleton width="70%" height={14} />
								<Skeleton height={200} />
							</View>
						) : data === null ? null : data.affinityTotal === 0 ? (
							<AppText tone="muted">No data for this artist in range.</AppText>
						) : (
							<>
								<AppText tone="muted" testID="artist-totals">
									{formatPlays(data.affinityTotal)} · est.{" "}
									{formatEst(data.affinityTotal)} · {label}
								</AppText>
								<View style={styles.section}>
									<AppText style={styles.heading}>
										Play frequency ({bucketAdjective(bucket)})
									</AppText>
									<AffinityChart points={data.affinity} />
								</View>
								{data.eras.seriesNames.length > 0 ? (
									<View style={styles.section}>
										<AppText style={styles.heading}>
											Top tracks over time
										</AppText>
										<StackedAreaChart
											rows={data.eras.rows}
											seriesNames={data.eras.seriesNames}
											height={170}
										/>
									</View>
								) : null}
							</>
						)}
					</View>
				</CaptureContext.Provider>

				<View style={styles.section}>
					<AppText style={styles.heading}>Top tracks</AppText>
					{artist.pending ? (
						<RowsSkeleton />
					) : (
						<TrackRows
							tracks={data?.tracks ?? []}
							showArtist={false}
							emptyText="No tracks for this artist in range."
						/>
					)}
				</View>
				{artist.error ? (
					<AppText tone="destructive">{artist.error}</AppText>
				) : null}
			</View>
		</ScrollView>
	);
}

const styles = StyleSheet.create({
	scroll: { flex: 1, backgroundColor: colors.card },
	content: {
		alignItems: "center",
		paddingTop: space.lg,
		paddingBottom: space.xxl,
	},
	column: {
		width: "100%",
		maxWidth: maxContentWidth,
		paddingHorizontal: space.lg,
		gap: space.lg,
	},
	header: { flexDirection: "row", alignItems: "center", gap: space.xs },
	name: { flex: 1 },
	iconButton: {
		width: 40,
		height: 40,
		borderRadius: 20,
		alignItems: "center",
		justifyContent: "center",
	},
	pressed: { backgroundColor: colors.accent },
	capture: {
		backgroundColor: colors.card,
		gap: space.lg,
		paddingVertical: space.xs,
	},
	exportTitle: { fontFamily: fonts.semibold },
	// Flat export background (#0d0d0d) out to the 12pt margin, as on web.
	exporting: { backgroundColor: chart.exportBackground },
	section: { gap: space.sm },
	heading: { fontFamily: fonts.medium },
});
