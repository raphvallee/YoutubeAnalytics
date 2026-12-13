import { GeistMono_400Regular } from "@expo-google-fonts/geist-mono/400Regular";
import { GeistMono_500Medium } from "@expo-google-fonts/geist-mono/500Medium";
import { Geist_400Regular } from "@expo-google-fonts/geist/400Regular";
import { Geist_500Medium } from "@expo-google-fonts/geist/500Medium";
import { Geist_600SemiBold } from "@expo-google-fonts/geist/600SemiBold";
import { Geist_700Bold } from "@expo-google-fonts/geist/700Bold";
import { useFonts } from "expo-font";

import { fonts } from "./index";

/** Loads Geist and Geist Mono under the names in `fonts` (§3.3). */
export function useBrandFonts(): [loaded: boolean, error: Error | null] {
	return useFonts({
		[fonts.regular]: Geist_400Regular,
		[fonts.medium]: Geist_500Medium,
		[fonts.semibold]: Geist_600SemiBold,
		[fonts.bold]: Geist_700Bold,
		[fonts.mono]: GeistMono_400Regular,
		[fonts.monoMedium]: GeistMono_500Medium,
	});
}
