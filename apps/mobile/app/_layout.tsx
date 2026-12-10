import { Stack, ThemeProvider } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { StyleSheet } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { colors, navigationTheme } from "@/theme";
import { useBrandFonts } from "@/theme/fonts";

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
	const [fontsLoaded, fontError] = useBrandFonts();
	const ready = fontsLoaded || fontError !== null;

	useEffect(() => {
		if (ready) SplashScreen.hideAsync();
	}, [ready]);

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
				</Stack>
			</ThemeProvider>
		</GestureHandlerRootView>
	);
}

const styles = StyleSheet.create({
	root: { flex: 1, backgroundColor: colors.background },
});
