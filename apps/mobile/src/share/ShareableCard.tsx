/**
 * A brand `Card` whose header carries the share button (§6.1: "Every card
 * header carries a share button where web has PNG"). The button opens a
 * native menu: share the card as an image, or save it to the gallery.
 */

import { type ReactNode, useRef, useState } from "react";
import {
	Alert,
	Platform,
	Pressable,
	StyleSheet,
	ToastAndroid,
	View,
	type ViewStyle,
} from "react-native";
import { Card } from "@/components/Card";
import { Icon } from "@/components/Icon";
import { Menu } from "@/components/Menu";
import { colors, space } from "@/theme";
import { uiIcons } from "@/theme/uiIcons";
import {
	captureViewToPng,
	saveImageToGallery,
	shareImage,
	type ViewHandle,
} from "./captureImage";

const nextFrame = () =>
	new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

function notify(message: string): void {
	if (Platform.OS === "android") ToastAndroid.show(message, ToastAndroid.SHORT);
	else Alert.alert(message);
}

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
	const [busy, setBusy] = useState(false);

	const exportAs = async (target: "share" | "gallery") => {
		setBusy(true);
		// One frame for the header controls to hide, so they stay out of the image.
		await nextFrame();
		await nextFrame();
		try {
			const file = await captureViewToPng(ref, title);
			setBusy(false);
			if (target === "share") {
				await shareImage(file, title);
			} else if (await saveImageToGallery(file)) {
				notify("Saved to gallery");
			} else {
				notify("Allow photo access to save images");
			}
		} catch (err) {
			setBusy(false);
			Alert.alert(
				"Could not export the image",
				err instanceof Error ? err.message : String(err),
			);
		}
	};

	return (
		<View
			ref={ref}
			collapsable={false}
			style={[styles.capture, style]}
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
								items={[
									{
										label: "Share image",
										icon: uiIcons.share,
										onPress: () => void exportAs("share"),
									},
									{
										label:
											Platform.OS === "ios"
												? "Save to Photos"
												: "Save to gallery",
										icon: uiIcons.download,
										onPress: () => void exportAs("gallery"),
									},
								]}
							/>
						</View>
					</View>
				}
			>
				{children}
			</Card>
		</View>
	);
}

const styles = StyleSheet.create({
	capture: { backgroundColor: colors.background },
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
