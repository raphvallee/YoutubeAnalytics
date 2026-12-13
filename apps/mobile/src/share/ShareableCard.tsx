/**
 * A brand `Card` whose header carries the share button (§6.1: "Every card
 * header carries a share button where web has PNG"). The button opens a
 * native menu: share the card as an image, or save it to the gallery.
 */

import { chart } from "@musalytics/tokens";
import { type ReactNode, useRef, useState } from "react";
import { Pressable, StyleSheet, View, type ViewStyle } from "react-native";

import { Card } from "@/components/Card";
import { Icon } from "@/components/Icon";
import { Menu } from "@/components/Menu";
import { colors, space } from "@/theme";

import type { ViewHandle } from "./captureImage";
import {
	CaptureContext,
	exportMenuItems,
	useImageExport,
} from "./useImageExport";

export function ShareableCard({
	title,
	subtitle,
	actions,
	children,
	style,
	testID,
}: {
	title: string;
	subtitle?: string;
	/** Extra header controls, left of the share button (e.g. Sort by). */
	actions?: ReactNode;
	children?: ReactNode;
	style?: ViewStyle;
	testID?: string;
}) {
	const ref = useRef<ViewHandle>(null);
	const [menu, setMenu] = useState(false);
	const { capturing: busy, exportAs } = useImageExport(ref, title);

	return (
		<CaptureContext.Provider value={busy}>
			<View
				ref={ref}
				collapsable={false}
				style={[styles.capture, style, busy && styles.exporting]}
				testID={testID}
			>
				<Card
					title={title}
					subtitle={subtitle}
					action={
						<View style={[styles.actions, busy && styles.hidden]}>
							{actions}
							<View>
								<Pressable
									onPress={() => setMenu(true)}
									accessibilityRole="button"
									accessibilityLabel={`Share ${title} as an image`}
									hitSlop={8}
									style={({ pressed }) => [
										styles.share,
										pressed && styles.pressed,
									]}
									testID={testID ? `${testID}-share` : undefined}
								>
									<Icon
										ios="square.and.arrow.up"
										android="share"
										size={16}
										color={colors.mutedForeground}
									/>
								</Pressable>
								<Menu
									open={menu}
									onClose={() => setMenu(false)}
									anchor={{ right: 0, top: 30 }}
									title={title}
									items={exportMenuItems((t) => void exportAs(t))}
								/>
							</View>
						</View>
					}
				>
					{children}
				</Card>
			</View>
		</CaptureContext.Provider>
	);
}

const styles = StyleSheet.create({
	capture: { backgroundColor: colors.background },
	// The export background (#0d0d0d) under the card while it is captured, so
	// the image is one flat color out to its 12pt margin, as on web.
	exporting: { backgroundColor: chart.exportBackground },
	actions: { flexDirection: "row", alignItems: "center", gap: space.xs },
	hidden: { opacity: 0 },
	share: {
		width: 30,
		height: 30,
		borderRadius: 15,
		alignItems: "center",
		justifyContent: "center",
		borderWidth: StyleSheet.hairlineWidth * 2,
		borderColor: colors.border,
	},
	pressed: { backgroundColor: colors.accent },
});
