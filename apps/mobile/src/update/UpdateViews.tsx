/**
 * The two faces of the update gate (docs/MOBILE.md §6.10): the full-screen
 * block below `minimum` (no dismiss) and the dismissable banner on the
 * Library tab below `latest`.
 */

import { Linking, Modal, Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AppText } from "@/components/AppText";
import { Button } from "@/components/Button";
import { Icon } from "@/components/Icon";
import { colors, radius, space } from "@/theme";

import { useGateDecision, useUpdateStore } from "./store";

function openStore(url: string) {
	void Linking.openURL(url).catch(() => {});
}

/** Covers the whole app while the installed build is below `minimum`. */
export function UpdateBlocker() {
	const decision = useGateDecision();
	const insets = useSafeAreaInsets();
	if (decision.kind !== "block") return null;
	// A `Modal` is its own window, so it also covers native form sheets; the
	// back button does nothing (no dismiss).
	return (
		<Modal
			visible
			animationType="none"
			statusBarTranslucent
			navigationBarTranslucent
			onRequestClose={() => {}}
		>
			<View
				style={[
					styles.block,
					{ paddingTop: insets.top + space.xl, paddingBottom: insets.bottom },
				]}
				testID="update-blocker"
			>
				<View style={styles.blockBody}>
					<AppText variant="title" style={styles.center}>
						Update required
					</AppText>
					<AppText tone="muted" style={styles.center}>
						This version can no longer read your library safely. Update to
						continue.
					</AppText>
					<AppText variant="caption" tone="muted" style={styles.center}>
						Version {decision.minimum} or later is needed.
					</AppText>
					<Button
						label="Open the store"
						onPress={() => openStore(decision.storeUrl)}
						testID="update-blocker-store"
					/>
				</View>
			</View>
		</Modal>
	);
}

/** "Update available" at the top of Library, hidden for 7 days on dismiss. */
export function UpdateBanner() {
	const decision = useGateDecision();
	if (decision.kind !== "banner") return null;
	return (
		<View style={styles.banner} testID="update-banner">
			<Pressable
				style={styles.bannerMain}
				onPress={() => openStore(decision.storeUrl)}
				accessibilityRole="button"
				accessibilityLabel={`Update available, version ${decision.latest}. Open the store`}
			>
				<AppText style={styles.bannerTitle}>Update available</AppText>
				<AppText variant="caption" tone="muted">
					Version {decision.latest} is out. Tap to open the store.
				</AppText>
			</Pressable>
			<Pressable
				onPress={() => useUpdateStore.getState().dismissBanner()}
				hitSlop={12}
				accessibilityRole="button"
				accessibilityLabel="Dismiss update banner"
				testID="update-banner-dismiss"
			>
				<Icon
					ios="xmark"
					android="close"
					size={18}
					color={colors.mutedForeground}
				/>
			</Pressable>
		</View>
	);
}

const styles = StyleSheet.create({
	block: {
		flex: 1,
		backgroundColor: colors.background,
		alignItems: "center",
		justifyContent: "center",
		paddingHorizontal: space.xl,
	},
	blockBody: { maxWidth: 420, gap: space.md, alignItems: "stretch" },
	center: { textAlign: "center" },
	banner: {
		flexDirection: "row",
		alignItems: "center",
		gap: space.md,
		borderWidth: StyleSheet.hairlineWidth * 2,
		borderColor: colors.border,
		backgroundColor: colors.card,
		borderRadius: radius.card,
		padding: space.md,
	},
	bannerMain: { flex: 1, gap: 2 },
	bannerTitle: { fontWeight: "500" },
});
