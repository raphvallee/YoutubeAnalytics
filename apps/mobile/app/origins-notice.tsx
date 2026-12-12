import { useRouter } from "expo-router";
import { useEffect } from "react";
import { StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AppText } from "@/components/AppText";
import { Button } from "@/components/Button";
import { Icon } from "@/components/Icon";
import { useOriginsStore } from "@/state/origins";
import { colors, space } from "@/theme";

/**
 * One-time notice on the first map open (docs/MOBILE.md §2.6). It informs,
 * it does not ask: the lookup is already running behind it. Any way out of
 * the sheet (OK, Turn off, a swipe down) counts as seen.
 */
export default function OriginsNoticeSheet() {
	const router = useRouter();
	const insets = useSafeAreaInsets();
	const markNoticeSeen = useOriginsStore((s) => s.markNoticeSeen);
	const setEnabled = useOriginsStore((s) => s.setEnabled);

	useEffect(() => {
		markNoticeSeen();
	}, [markNoticeSeen]);

	return (
		<View
			style={[styles.sheet, { paddingBottom: insets.bottom + space.lg }]}
			testID="origins-notice"
		>
			<View style={styles.icon}>
				<Icon ios="globe" android="public" />
			</View>
			<AppText variant="title" accessibilityRole="header">
				Placing your artists on the map
			</AppText>
			<AppText tone="muted">
				The map places artists by looking up their names. Only artist names are
				sent to MusicBrainz, and place names to Open-Meteo, one request per
				second. Results are kept on this phone.
			</AppText>
			<AppText tone="muted">
				You can turn this off any time in Settings › Artist origins.
			</AppText>
			<View style={styles.buttons}>
				<Button
					label="Turn off"
					variant="secondary"
					grow
					testID="origins-notice-off"
					onPress={() => {
						setEnabled(false);
						router.back();
					}}
				/>
				<Button
					label="OK"
					grow
					testID="origins-notice-ok"
					onPress={() => router.back()}
				/>
			</View>
		</View>
	);
}

const styles = StyleSheet.create({
	sheet: {
		backgroundColor: colors.card,
		paddingHorizontal: space.lg,
		paddingTop: space.xl,
		gap: space.md,
	},
	icon: {
		width: 48,
		height: 48,
		borderRadius: 24,
		backgroundColor: colors.secondary,
		alignItems: "center",
		justifyContent: "center",
	},
	buttons: { flexDirection: "row", gap: space.sm, marginTop: space.sm },
});
