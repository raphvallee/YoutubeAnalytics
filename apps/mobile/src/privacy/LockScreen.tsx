/**
 * Full-screen cover while the biometric lock is engaged. It asks for
 * authentication as soon as it shows and each time the app comes back to
 * the foreground; the button retries after a cancel. A `Modal` (its own
 * window) so it also covers native form sheets such as Settings.
 */

import { useEffect } from "react";
import { AppState, Modal, StyleSheet, View } from "react-native";

import { AppText } from "@/components/AppText";
import { Button } from "@/components/Button";
import { Icon } from "@/components/Icon";
import { colors, space } from "@/theme";

import { usePrivacyStore } from "./store";

export function LockScreen() {
	const locked = usePrivacyStore((s) => s.locked);
	const authenticating = usePrivacyStore((s) => s.authenticating);

	useEffect(() => {
		if (!locked) return;
		if (AppState.currentState === "active") {
			void usePrivacyStore.getState().unlock();
		}
		const sub = AppState.addEventListener("change", (state) => {
			if (state === "active" && usePrivacyStore.getState().locked) {
				void usePrivacyStore.getState().unlock();
			}
		});
		return () => sub.remove();
	}, [locked]);

	if (!locked) return null;
	return (
		<Modal
			visible
			animationType="none"
			statusBarTranslucent
			navigationBarTranslucent
			onRequestClose={() => {}}
		>
			<View style={styles.cover} testID="lock-screen">
				<Icon ios="lock.fill" android="lock" size={40} />
				<AppText variant="title">Musalytics is locked</AppText>
				<AppText tone="muted" style={styles.center}>
					Unlock with your fingerprint, face or device PIN.
				</AppText>
				<Button
					label={authenticating ? "Waiting…" : "Unlock"}
					onPress={() => void usePrivacyStore.getState().unlock()}
					disabled={authenticating}
					testID="lock-unlock"
				/>
			</View>
		</Modal>
	);
}

const styles = StyleSheet.create({
	cover: {
		flex: 1,
		backgroundColor: colors.background,
		alignItems: "center",
		justifyContent: "center",
		gap: space.md,
		padding: space.xl,
	},
	center: { textAlign: "center" },
});
