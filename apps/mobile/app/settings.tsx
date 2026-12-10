import { formatDuration } from "@musalytics/core/lib/format";
import Constants from "expo-constants";
import { useRouter } from "expo-router";
import { type ReactNode, useState } from "react";
import { ScrollView, StyleSheet, Switch, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AppText } from "@/components/AppText";
import { ListRow } from "@/components/ListRow";
import { colors, maxContentWidth, palette, radius, space } from "@/theme";

function Group({
	title,
	footer,
	children,
}: {
	title: string;
	footer?: string;
	children: ReactNode;
}) {
	return (
		<View style={styles.groupWrap}>
			<AppText variant="label" tone="muted" style={styles.groupTitle}>
				{title}
			</AppText>
			<View style={styles.group}>{children}</View>
			{footer ? (
				<AppText variant="caption" tone="muted" style={styles.groupFooter}>
					{footer}
				</AppText>
			) : null}
		</View>
	);
}

function BrandSwitch({
	value,
	onValueChange,
	label,
}: {
	value: boolean;
	onValueChange: (v: boolean) => void;
	label: string;
}) {
	return (
		<Switch
			value={value}
			onValueChange={onValueChange}
			accessibilityLabel={label}
			trackColor={{ true: palette.series[0], false: colors.secondary }}
			thumbColor={colors.foreground}
		/>
	);
}

/**
 * Settings sheet (§6.6). The switches are local state for now: preferences
 * move into the SQLite `settings` table in M3 and get wired in M8.
 */
export default function SettingsScreen() {
	const insets = useSafeAreaInsets();
	const router = useRouter();
	const [originLookup, setOriginLookup] = useState(true);
	const [checkUpdates, setCheckUpdates] = useState(true);
	const version = Constants.expoConfig?.version ?? "dev";

	return (
		<ScrollView
			style={styles.scroll}
			contentContainerStyle={[
				styles.content,
				{ paddingBottom: insets.bottom + space.xl },
			]}
			testID="settings-screen"
		>
			<View style={styles.column}>
				<AppText variant="title" accessibilityRole="header">
					Settings
				</AppText>
				<Group
					title="Artist origins"
					footer="Sends artist names to MusicBrainz and place names to Open-Meteo. Nothing else leaves the phone."
				>
					<ListRow
						title="Look up artist origins"
						trailing={
							<BrandSwitch
								label="Look up artist origins"
								value={originLookup}
								onValueChange={setOriginLookup}
							/>
						}
						last
					/>
				</Group>
				<Group title="Privacy">
					<ListRow
						title="Biometric lock"
						subtitle="Coming in a later version"
					/>
					<ListRow
						title="Hide in app switcher"
						subtitle="Coming in a later version"
						last
					/>
				</Group>
				<Group title="Storage">
					<ListRow title="App data" value="0 B" />
					<ListRow title="Export library" subtitle="Coming soon" last />
				</Group>
				<Group title="About">
					<ListRow title="Version" value={version} />
					<ListRow
						title="Check for updates"
						trailing={
							<BrandSwitch
								label="Check for updates"
								value={checkUpdates}
								onValueChange={setCheckUpdates}
							/>
						}
						last
					/>
				</Group>
				{__DEV__ ? (
					<Group
						title="Developer"
						footer={`Core check: formatDuration(83640) = ${formatDuration(83640)}`}
					>
						<ListRow
							title="Components"
							onPress={() => router.push("/dev/components")}
						/>
						<ListRow
							title="Charts spike"
							onPress={() => router.push("/dev/charts")}
						/>
						<ListRow
							title="Engine"
							onPress={() => router.push("/dev/engine")}
							last
						/>
					</Group>
				) : null}
			</View>
		</ScrollView>
	);
}

const styles = StyleSheet.create({
	scroll: { flex: 1, backgroundColor: colors.card },
	content: { alignItems: "center", paddingTop: space.xl },
	column: {
		width: "100%",
		maxWidth: maxContentWidth,
		paddingHorizontal: space.lg,
		gap: space.lg,
	},
	groupWrap: { gap: space.xs },
	groupTitle: { marginLeft: space.md },
	group: {
		backgroundColor: colors.background,
		borderRadius: radius.card,
		paddingHorizontal: space.md,
	},
	groupFooter: { marginHorizontal: space.md },
});
