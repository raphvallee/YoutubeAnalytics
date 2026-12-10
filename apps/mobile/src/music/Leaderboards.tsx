/**
 * Favorite artists and top tracks as list rows (§3.4 "Wide tables": name,
 * plays, secondary line, every web column reachable). Rows are plain brand
 * `ListRow`s; a long-press opens a native context menu anchored to the row.
 */

import type { ArtistDelta } from "@musalytics/core/analytics/compare";
import type { TrackAgg } from "@musalytics/core/analytics/queries";
import * as Clipboard from "expo-clipboard";
import * as Haptics from "expo-haptics";
import { memo, useState } from "react";
import { Platform, StyleSheet, View } from "react-native";
import { AppText } from "@/components/AppText";
import { ListRow } from "@/components/ListRow";
import { Menu, type MenuItem } from "@/components/Menu";
import { Skeleton } from "@/components/Skeleton";
import { colors, space } from "@/theme";
import { uiIcons } from "@/theme/uiIcons";
import {
	artistSubtitle,
	formatCount,
	formatDelta,
	formatEst,
	type RankedArtist,
} from "./format";

export const SKELETON_ROWS = ["82%", "64%", "74%", "56%", "68%"] as const;

export function RowsSkeleton() {
	return (
		<View style={styles.skeleton} accessibilityLabel="Loading">
			{SKELETON_ROWS.map((w) => (
				<View key={w} style={styles.skeletonRow}>
					<Skeleton width={14} height={14} />
					<View style={styles.skeletonMain}>
						<Skeleton width={w} height={14} />
						<Skeleton width="40%" height={10} />
					</View>
					<Skeleton width={48} height={14} />
				</View>
			))}
		</View>
	);
}

/** Wraps a row with its long-press menu. */
function WithMenu({
	items,
	title,
	children,
}: {
	items: MenuItem[];
	title: string;
	children: (openMenu: () => void) => React.ReactNode;
}) {
	const [open, setOpen] = useState(false);
	return (
		<View>
			{children(() => {
				void (Platform.OS === "android"
					? Haptics.performAndroidHapticsAsync(
							Haptics.AndroidHaptics.Long_Press,
						)
					: Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium));
				setOpen(true);
			})}
			<Menu
				open={open}
				onClose={() => setOpen(false)}
				items={items}
				title={title}
				anchor={{ left: 24, bottom: 0 }}
			/>
		</View>
	);
}

export const ArtistRows = memo(function ArtistRows({
	artists,
	maxPlays,
	likes,
	deltas,
	compareOn,
	onOpen,
	onShare,
}: {
	artists: RankedArtist[];
	/** Plays of the #1 artist: the share bars are relative to it. */
	maxPlays: number;
	likes?: ReadonlyMap<string, number>;
	deltas?: ReadonlyMap<string, ArtistDelta> | null;
	compareOn: boolean;
	onOpen: (artistKey: string, name: string) => void;
	onShare: (artistKey: string, name: string) => void;
}) {
	if (artists.length === 0) {
		return (
			<AppText tone="muted" style={styles.empty}>
				No attributed music streams in this range.
			</AppText>
		);
	}
	return (
		<View>
			{artists.map((a, i) => {
				const delta = deltas?.get(a.artistKey);
				const d = compareOn ? formatDelta(delta) : null;
				return (
					<WithMenu
						key={a.artistKey}
						title={a.artist}
						items={[
							{
								label: "Open",
								icon: uiIcons.openInNew,
								onPress: () => onOpen(a.artistKey, a.artist),
							},
							{
								label: "Share card",
								icon: uiIcons.share,
								onPress: () => onShare(a.artistKey, a.artist),
							},
							{
								label: "Copy name",
								icon: uiIcons.copy,
								onPress: () => void Clipboard.setStringAsync(a.artist),
							},
						]}
					>
						{(openMenu) => (
							<ListRow
								rank={a.rank}
								title={a.artist}
								subtitle={artistSubtitle(a.plays, likes?.get(a.artistKey))}
								value={formatCount(a.plays)}
								share={maxPlays > 0 ? a.plays / maxPlays : 0}
								last={i === artists.length - 1}
								onPress={() => onOpen(a.artistKey, a.artist)}
								onLongPress={openMenu}
								accessibilityLabel={`Open ${a.artist} profile, ${formatCount(a.plays)} plays${d ? `, vs snapshot ${d.text}` : ""}`}
								trailing={
									d ? (
										<AppText
											variant="mono"
											numberOfLines={1}
											adjustsFontSizeToFit
											style={[
												styles.delta,
												d.tone === "up"
													? styles.up
													: d.tone === "down"
														? styles.down
														: styles.new,
											]}
										>
											{d.text}
										</AppText>
									) : undefined
								}
								testID={`artist-row-${i + 1}`}
							/>
						)}
					</WithMenu>
				);
			})}
		</View>
	);
});

export const TrackRows = memo(function TrackRows({
	tracks,
	showArtist = true,
	onOpenArtist,
	emptyText = "No music streams in this range.",
}: {
	tracks: TrackAgg[];
	showArtist?: boolean;
	onOpenArtist?: (artistKey: string, name: string) => void;
	emptyText?: string;
}) {
	if (tracks.length === 0) {
		return (
			<AppText tone="muted" style={styles.empty}>
				{emptyText}
			</AppText>
		);
	}
	const max = tracks[0]?.plays ?? 0;
	return (
		<View>
			{tracks.map((t, i) => {
				const artist = t.artist;
				const items: MenuItem[] = [
					{
						label: "Copy name",
						icon: uiIcons.copy,
						onPress: () =>
							void Clipboard.setStringAsync(
								artist ? `${t.title} - ${artist}` : t.title,
							),
					},
				];
				if (showArtist && artist && t.artistKey && onOpenArtist) {
					items.unshift({
						label: `Open ${artist}`,
						icon: uiIcons.openInNew,
						onPress: () => onOpenArtist(t.artistKey, artist),
					});
				}
				const sub = showArtist
					? `${artist ?? "-"} · est. ${formatEst(t.plays)}`
					: `est. ${formatEst(t.plays)}`;
				return (
					<WithMenu
						key={`${t.artistKey}|${t.trackKey}`}
						title={t.title}
						items={items}
					>
						{(openMenu) => (
							<ListRow
								rank={i + 1}
								title={t.title}
								subtitle={sub}
								value={formatCount(t.plays)}
								share={max > 0 ? t.plays / max : 0}
								last={i === tracks.length - 1}
								onLongPress={openMenu}
								accessibilityLabel={`${t.title}${artist ? ` by ${artist}` : ""}, ${formatCount(t.plays)} plays`}
							/>
						)}
					</WithMenu>
				);
			})}
		</View>
	);
});

const styles = StyleSheet.create({
	empty: { paddingVertical: space.xl, textAlign: "center" },
	skeleton: { gap: space.md, paddingVertical: space.xs },
	skeletonRow: { flexDirection: "row", alignItems: "center", gap: space.sm },
	skeletonMain: { flex: 1, gap: 6 },
	delta: { width: 64, textAlign: "right", fontVariant: ["tabular-nums"] },
	up: { color: "#0ca30c" },
	down: { color: "#e66767" },
	new: { color: colors.mutedForeground },
});
