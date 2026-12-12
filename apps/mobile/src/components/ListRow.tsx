import type { ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import { colors, fonts, space } from "@/theme";

import { AppText } from "./AppText";

export type ListRowProps = {
	title: string;
	subtitle?: string;
	/** Rank number shown on the left of leaderboard rows. */
	rank?: number;
	/** Right-aligned value, e.g. play count (Geist Mono, tabular). */
	value?: string;
	/** Share of the top row, 0-1, drawn as the gray bar under the value. */
	share?: number;
	trailing?: ReactNode;
	onPress?: () => void;
	/** Long-press, e.g. a context menu (§6.2). */
	onLongPress?: () => void;
	last?: boolean;
	accessibilityLabel?: string;
	testID?: string;
};

/** Leaderboard / settings row: name, plays, secondary line (§3.4). */
export function ListRow({
	title,
	subtitle,
	rank,
	value,
	share,
	trailing,
	onPress,
	onLongPress,
	last = false,
	accessibilityLabel,
	testID,
}: ListRowProps) {
	const interactive = onPress !== undefined || onLongPress !== undefined;
	// A display-only row is not `disabled`: TalkBack would read "disabled" on
	// every channel row. It is one focusable text element instead.
	return (
		<Pressable
			onPress={onPress}
			onLongPress={onLongPress}
			accessible
			accessibilityRole={onPress ? "button" : "text"}
			accessibilityLabel={accessibilityLabel}
			accessibilityHint={
				onLongPress ? "Long-press for more options" : undefined
			}
			testID={testID}
			style={({ pressed }) => [
				styles.row,
				!last && styles.divider,
				pressed && interactive && styles.pressed,
			]}
		>
			{rank !== undefined ? (
				<AppText variant="mono" tone="muted" style={styles.rank}>
					{rank}
				</AppText>
			) : null}
			<View style={styles.main}>
				<AppText numberOfLines={1} style={styles.title}>
					{title}
				</AppText>
				{subtitle ? (
					<AppText variant="caption" tone="muted" numberOfLines={1}>
						{subtitle}
					</AppText>
				) : null}
			</View>
			{value !== undefined ? (
				<View style={styles.end}>
					<AppText variant="mono" style={styles.value}>
						{value}
					</AppText>
					{share !== undefined ? (
						<View style={styles.shareTrack}>
							<View
								style={[
									styles.shareBar,
									{ width: `${Math.max(6, Math.round(share * 100))}%` },
								]}
							/>
						</View>
					) : null}
				</View>
			) : null}
			{trailing}
		</Pressable>
	);
}

const styles = StyleSheet.create({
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
	pressed: { backgroundColor: colors.accent },
	rank: { width: 18 },
	main: { flex: 1, gap: 2 },
	title: { fontFamily: fonts.medium },
	end: { width: 64, alignItems: "flex-end", gap: 4 },
	value: { fontFamily: fonts.monoMedium, fontVariant: ["tabular-nums"] },
	shareTrack: { width: "100%", height: 3 },
	shareBar: {
		height: 3,
		borderRadius: 2,
		backgroundColor: "rgba(229, 229, 229, 0.6)",
	},
});
