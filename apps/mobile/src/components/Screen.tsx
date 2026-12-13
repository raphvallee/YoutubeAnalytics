import type { ReactNode } from "react";
import { ScrollView, StyleSheet, View } from "react-native";

import { colors, maxContentWidth, space } from "@/theme";

export type ScreenProps = {
	children: ReactNode;
	testID?: string;
};

/**
 * Scrolling page body under a native large-title header. The header and the
 * tab bar own the safe areas (`contentInsetAdjustmentBehavior`), and content
 * is centered with a max width on tablets and foldables (§0.12).
 */
export function Screen({ children, testID }: ScreenProps) {
	return (
		<ScrollView
			testID={testID}
			style={styles.scroll}
			contentInsetAdjustmentBehavior="automatic"
			contentContainerStyle={styles.container}
		>
			<View style={styles.column}>{children}</View>
		</ScrollView>
	);
}

const styles = StyleSheet.create({
	scroll: { flex: 1, backgroundColor: colors.background },
	container: { alignItems: "center", paddingBottom: space.xxl },
	column: {
		width: "100%",
		maxWidth: maxContentWidth,
		paddingHorizontal: space.lg,
		paddingTop: space.md,
		gap: space.md,
	},
});
