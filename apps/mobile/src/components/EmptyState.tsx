import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";

import { colors, radius, space } from "@/theme";

import { AppText } from "./AppText";

export type EmptyStateProps = {
	title: string;
	message?: string;
	/** Icon above the title (an `Icon`). */
	icon?: ReactNode;
	/** Buttons under the message. */
	actions?: ReactNode;
	children?: ReactNode;
};

/** Honest empty state: says what is missing and what to do next (§6.7). */
export function EmptyState({
	title,
	message,
	icon,
	actions,
	children,
}: EmptyStateProps) {
	return (
		<View style={styles.box} accessibilityRole="summary">
			{icon ? <View style={styles.icon}>{icon}</View> : null}
			<AppText variant="cardTitle" style={styles.center}>
				{title}
			</AppText>
			{message ? (
				<AppText tone="muted" style={styles.center}>
					{message}
				</AppText>
			) : null}
			{children}
			{actions ? <View style={styles.actions}>{actions}</View> : null}
		</View>
	);
}

const styles = StyleSheet.create({
	box: {
		alignItems: "center",
		gap: space.sm,
		paddingVertical: space.xl,
		paddingHorizontal: space.lg,
		borderWidth: StyleSheet.hairlineWidth * 2,
		borderColor: colors.border,
		borderStyle: "dashed",
		borderRadius: radius.card,
	},
	icon: {
		width: 48,
		height: 48,
		borderRadius: 24,
		backgroundColor: colors.secondary,
		alignItems: "center",
		justifyContent: "center",
		marginBottom: space.xs,
	},
	center: { textAlign: "center" },
	actions: {
		alignSelf: "stretch",
		flexDirection: "row",
		gap: space.sm,
		marginTop: space.sm,
	},
});
