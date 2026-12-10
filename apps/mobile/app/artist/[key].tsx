import { useLocalSearchParams } from "expo-router";
import { ScrollView, StyleSheet, View } from "react-native";
import { AppText } from "@/components/AppText";
import { Skeleton } from "@/components/Skeleton";
import { colors, maxContentWidth, space } from "@/theme";

/**
 * Artist sheet placeholder (§6.2): medium + large detents. The totals line,
 * play frequency and top tracks land in M5.
 */
export default function ArtistSheet() {
	const { key } = useLocalSearchParams<{ key: string }>();
	return (
		<ScrollView
			style={styles.scroll}
			contentContainerStyle={styles.content}
			testID="artist-sheet"
		>
			<View style={styles.column}>
				<AppText variant="title" accessibilityRole="header">
					{decodeURIComponent(key ?? "")}
				</AppText>
				<AppText tone="muted">
					Artist details arrive with the Music tab.
				</AppText>
				<Skeleton height={132} />
				<Skeleton height={16} width="70%" />
				<Skeleton height={16} width="55%" />
			</View>
		</ScrollView>
	);
}

const styles = StyleSheet.create({
	scroll: { flex: 1, backgroundColor: colors.card },
	content: { alignItems: "center", paddingTop: space.xl },
	column: {
		width: "100%",
		maxWidth: maxContentWidth,
		paddingHorizontal: space.lg,
		gap: space.md,
	},
});
