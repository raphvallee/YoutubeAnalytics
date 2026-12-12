import { StyleSheet, View } from "react-native";

import { AppText } from "@/components/AppText";
import { colors, fonts, space } from "@/theme";

export interface TooltipRow {
	label: string;
	value: string;
	color?: string;
}

/**
 * Scrub tooltip, the phone version of the web `ChartTooltip`: the bucket on
 * top, one row per series. Sits on the side of the scrub line with more room.
 */
export function ChartTooltip({
	title,
	rows,
	x,
	plotWidth,
	left,
}: {
	title: string;
	rows: TooltipRow[];
	/** Scrub line x inside the plot. */
	x: number;
	plotWidth: number;
	left: number;
}) {
	const onRight = x < plotWidth / 2;
	return (
		<View
			pointerEvents="none"
			accessibilityLiveRegion="polite"
			style={[
				styles.tip,
				onRight
					? { left: left + x + space.sm }
					: { right: plotWidth - x + space.sm },
			]}
		>
			<AppText variant="caption" style={styles.title}>
				{title}
			</AppText>
			{rows.map((row) => (
				<View key={row.label} style={styles.row}>
					{row.color ? (
						<View style={[styles.swatch, { backgroundColor: row.color }]} />
					) : null}
					<AppText
						variant="caption"
						tone="muted"
						numberOfLines={1}
						style={styles.label}
					>
						{row.label}
					</AppText>
					<AppText variant="caption" style={styles.value}>
						{row.value}
					</AppText>
				</View>
			))}
		</View>
	);
}

const styles = StyleSheet.create({
	tip: {
		position: "absolute",
		top: 0,
		maxWidth: 200,
		minWidth: 120,
		backgroundColor: colors.popover,
		borderColor: colors.border,
		borderWidth: StyleSheet.hairlineWidth * 2,
		borderRadius: 8,
		paddingHorizontal: space.sm,
		paddingVertical: 6,
		gap: 2,
	},
	title: { fontFamily: fonts.medium, color: colors.foreground },
	row: { flexDirection: "row", alignItems: "center", gap: 6 },
	swatch: { width: 8, height: 8, borderRadius: 2 },
	label: { flex: 1 },
	value: { fontFamily: fonts.mono, fontVariant: ["tabular-nums"] },
});
