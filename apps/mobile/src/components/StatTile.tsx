import { StyleSheet, View } from "react-native";
import { colors, radius, space } from "@/theme";
import { AppText } from "./AppText";

export type StatTileProps = {
	label: string;
	value: string;
	hint?: string;
};

/** One stat in the 2x2 grid under the page header (§6.1). */
export function StatTile({ label, value, hint }: StatTileProps) {
	return (
		<View
			style={styles.tile}
			accessible
			accessibilityLabel={`${label}: ${value}${hint ? `, ${hint}` : ""}`}
		>
			<AppText variant="label" tone="muted" numberOfLines={1}>
				{label}
			</AppText>
			<AppText variant="stat" numberOfLines={1} adjustsFontSizeToFit>
				{value}
			</AppText>
			{hint ? (
				<AppText variant="caption" tone="muted" numberOfLines={1}>
					{hint}
				</AppText>
			) : null}
		</View>
	);
}

const styles = StyleSheet.create({
	tile: {
		flexGrow: 1,
		flexBasis: "45%",
		minHeight: 76,
		borderWidth: StyleSheet.hairlineWidth * 2,
		borderColor: colors.border,
		borderRadius: radius.card,
		paddingHorizontal: space.md,
		paddingVertical: space.sm + 2,
		gap: space.xs,
		justifyContent: "space-between",
	},
});
