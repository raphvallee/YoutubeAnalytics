import { NativeTabs } from "expo-router/native-tabs";

import { useQuickActionNavigation } from "@/navigation/quickActions";
import { colors } from "@/theme";

/**
 * System tab bar (§3.4): Liquid Glass on iOS 26+, Material bottom navigation
 * on Android with the `#262626` pill indicator. Also where home-screen quick
 * actions / app shortcuts are routed (§5.1, §5.2).
 */
export default function TabsLayout() {
	// Inside the tabs, not the root layout: a quick action navigates, and the
	// navigator has to exist first.
	useQuickActionNavigation();
	return (
		<NativeTabs
			backgroundColor={colors.card}
			indicatorColor={colors.secondary}
			labelVisibilityMode="labeled"
			tintColor={colors.foreground}
			iconColor={{
				default: colors.mutedForeground,
				selected: colors.foreground,
			}}
			labelStyle={{
				default: { color: colors.mutedForeground },
				selected: { color: colors.foreground },
			}}
		>
			<NativeTabs.Trigger name="music">
				<NativeTabs.Trigger.Label>Music</NativeTabs.Trigger.Label>
				<NativeTabs.Trigger.Icon
					sf={{ default: "music.note", selected: "music.note" }}
					md="music_note"
				/>
			</NativeTabs.Trigger>
			<NativeTabs.Trigger name="videos">
				<NativeTabs.Trigger.Label>Videos</NativeTabs.Trigger.Label>
				<NativeTabs.Trigger.Icon
					sf={{ default: "play.rectangle", selected: "play.rectangle.fill" }}
					md="smart_display"
				/>
			</NativeTabs.Trigger>
			<NativeTabs.Trigger name="map">
				<NativeTabs.Trigger.Label>Map</NativeTabs.Trigger.Label>
				<NativeTabs.Trigger.Icon
					sf={{ default: "globe", selected: "globe" }}
					md="public"
				/>
			</NativeTabs.Trigger>
			<NativeTabs.Trigger name="library">
				<NativeTabs.Trigger.Label>Library</NativeTabs.Trigger.Label>
				<NativeTabs.Trigger.Icon
					sf={{ default: "books.vertical", selected: "books.vertical.fill" }}
					md="library_music"
				/>
			</NativeTabs.Trigger>
		</NativeTabs>
	);
}
