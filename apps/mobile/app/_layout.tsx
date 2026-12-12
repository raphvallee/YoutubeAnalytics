import { Stack, ThemeProvider } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { StyleSheet } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";

import { startLongTaskLog } from "@/engine/perf";
import { setQuickActions } from "@/navigation/quickActions";
import { LockScreen } from "@/privacy/LockScreen";
import { startPrivacyWatch, usePrivacyStore } from "@/privacy/store";
import { startBackupWatch } from "@/state/backup";
import { useDatasetStore } from "@/state/dataset";
import { resumePendingLookup } from "@/state/origins";
import { colors, navigationTheme } from "@/theme";
import { useBrandFonts } from "@/theme/fonts";
import { startUpdateChecks, useUpdateStore } from "@/update/store";
import { UpdateBlocker } from "@/update/UpdateViews";

// A cold start from a widget tap (`musalytics://on-this-day`) builds the
// initial state from the URL alone: without an anchor the sheet was the only
// screen, full height and under the status bar. The anchor puts the tabs
// below any deep-linked sheet or modal (Expo Router 58 `unstable_settings`).
export const unstable_settings = { anchor: "(tabs)" };

SplashScreen.preventAutoHideAsync();
// Start the engine and load the committed library while the splash screen is
// up: creating the worker runtime blocks the JS thread once (it evaluates the
// engine bundle), and nobody is looking yet. A lookup run the OS cut short
// (process killed, background time expired) resumes once the library is in.
void useDatasetStore
	.getState()
	.load()
	.then(() => resumePendingLookup())
	.catch(() => {});
// Privacy first: the splash stays up until we know whether to lock (§6.6).
void usePrivacyStore.getState().init();
void useUpdateStore.getState().init();

export default function RootLayout() {
	const [fontsLoaded, fontError] = useBrandFonts();
	const privacyReady = usePrivacyStore((s) => s.hydrated);
	const ready = (fontsLoaded || fontError !== null) && privacyReady;

	useEffect(() => {
		if (ready) SplashScreen.hideAsync();
	}, [ready]);

	// Update gate (§6.10), biometric re-lock and the backup copy all follow
	// the app between foreground and background.
	useEffect(() => {
		setQuickActions();
		const stops = [
			// Dev and perf builds only: logs JS-thread stalls over 50ms.
			startLongTaskLog(),
			startUpdateChecks(),
			startPrivacyWatch(),
			startBackupWatch(),
		];
		return () => {
			for (const stop of stops) stop();
		};
	}, []);

	if (!ready) return null;

	return (
		<GestureHandlerRootView style={styles.root}>
			<ThemeProvider value={navigationTheme}>
				<StatusBar style="light" />
				<Stack
					screenOptions={{
						headerShown: false,
						contentStyle: { backgroundColor: colors.background },
					}}
				>
					<Stack.Screen name="(tabs)" />
					<Stack.Screen
						name="settings"
						options={{
							presentation: "formSheet",
							sheetAllowedDetents: [0.7, 1],
							sheetGrabberVisible: true,
							sheetCornerRadius: 24,
							contentStyle: { backgroundColor: colors.card },
						}}
					/>
					<Stack.Screen
						name="snapshot-name"
						options={{
							presentation: "formSheet",
							sheetAllowedDetents: "fitToContents",
							sheetGrabberVisible: true,
							sheetCornerRadius: 24,
							contentStyle: { backgroundColor: colors.card },
						}}
					/>
					<Stack.Screen
						name="licenses"
						options={{
							presentation: "modal",
							headerShown: true,
							title: "Open-source licenses",
							headerStyle: { backgroundColor: colors.background },
							headerTintColor: colors.foreground,
						}}
					/>
					<Stack.Screen
						name="origins-notice"
						options={{
							presentation: "formSheet",
							sheetAllowedDetents: "fitToContents",
							sheetGrabberVisible: true,
							sheetCornerRadius: 24,
							contentStyle: { backgroundColor: colors.card },
						}}
					/>
					<Stack.Screen
						name="on-this-day"
						options={{
							presentation: "formSheet",
							sheetAllowedDetents: "fitToContents",
							sheetGrabberVisible: true,
							sheetCornerRadius: 24,
							contentStyle: { backgroundColor: colors.card },
						}}
					/>
					<Stack.Screen
						name="artist/[key]"
						options={{
							presentation: "formSheet",
							sheetAllowedDetents: [0.5, 1],
							sheetGrabberVisible: true,
							sheetCornerRadius: 24,
							contentStyle: { backgroundColor: colors.card },
						}}
					/>
					<Stack.Screen
						name="dev/components"
						options={{
							presentation: "modal",
							headerShown: true,
							title: "Components",
							headerStyle: { backgroundColor: colors.background },
							headerTintColor: colors.foreground,
						}}
					/>
					<Stack.Screen
						name="dev/charts"
						options={{
							presentation: "modal",
							headerShown: true,
							title: "Charts spike",
							headerStyle: { backgroundColor: colors.background },
							headerTintColor: colors.foreground,
						}}
					/>
					<Stack.Screen
						name="dev/engine"
						options={{
							presentation: "modal",
							headerShown: true,
							title: "Engine",
							headerStyle: { backgroundColor: colors.background },
							headerTintColor: colors.foreground,
						}}
					/>
				</Stack>
				<UpdateBlocker />
				<LockScreen />
			</ThemeProvider>
		</GestureHandlerRootView>
	);
}

const styles = StyleSheet.create({
	root: { flex: 1, backgroundColor: colors.background },
});
