import type { ReactNode } from "react";
import { StyleSheet, View, type ViewProps } from "react-native";

import { colors, radius, space } from "@/theme";

import { AppText } from "./AppText";

export type CardProps = ViewProps & {
	title?: string;
	subtitle?: string;
	/** Header action, e.g. the share button (§6.1). */
	action?: ReactNode;
	children?: ReactNode;
};

/** Border-only card with the 10pt radius, as on the website (§3.1). */
export function Card({
	title,
	subtitle,
	action,
	children,
	style,
	...rest
}: CardProps) {
	return (
		<View {...rest} style={[styles.card, style]}>
			{title || action ? (
				<View style={styles.header}>
					<View style={styles.titles}>
						{title ? (
							<AppText variant="cardTitle" accessibilityRole="header">
								{title}
							</AppText>
						) : null}
						{subtitle ? (
							<AppText variant="label" tone="muted">
								{subtitle}
							</AppText>
						) : null}
					</View>
					{action}
				</View>
			) : null}
			{children}
		</View>
	);
}

const styles = StyleSheet.create({
	card: {
		borderWidth: StyleSheet.hairlineWidth * 2,
		borderColor: colors.border,
		borderRadius: radius.card,
		padding: space.md,
		gap: space.sm,
	},
	header: {
		flexDirection: "row",
		alignItems: "flex-start",
		justifyContent: "space-between",
		gap: space.sm,
	},
	titles: { flex: 1, gap: 2 },
});
