import type { Stack } from "expo-router";
import type { ComponentProps } from "react";
import { Platform } from "react-native";

import { colors, fonts } from "@/theme";

type StackOptions = NonNullable<ComponentProps<typeof Stack.Screen>["options"]>;

/**
 * Native header for the four tab stacks: system chrome on the brand canvas,
 * large titles on iOS (in Geist, §3.3), the Material top app bar on Android.
 */
export const tabStackOptions = {
	headerLargeTitle: Platform.OS === "ios",
	headerLargeTitleShadowVisible: false,
	headerShadowVisible: false,
	headerStyle: { backgroundColor: colors.background },
	headerLargeTitleStyle: { fontFamily: fonts.semibold },
	headerTintColor: colors.foreground,
	contentStyle: { backgroundColor: colors.background },
} satisfies StackOptions;
