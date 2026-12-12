import { formatDateTime, formatDuration } from "@musalytics/core/lib/format";
import { ORIGIN_TTL_MONTHS } from "@musalytics/core/origins/origins";
import Constants from "expo-constants";
import { useRouter } from "expo-router";
import { type ReactNode, useEffect, useState } from "react";
import {
	Alert,
	Platform,
	ScrollView,
	StyleSheet,
	Switch,
	View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AppText } from "@/components/AppText";
import { ListRow } from "@/components/ListRow";
import { formatCount } from "@/music/format";
import { useOriginsStore } from "@/state/origins";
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
 * Settings sheet (§6.6). Artist origins is wired (M7: switch persisted in
 * Prefs, status, run / stop, clear cache); the other groups are wired in M8.
 */
export default function SettingsScreen() {
	const insets = useSafeAreaInsets();
	const router = useRouter();
	const origins = useOriginsStore();
	useEffect(() => {
		void useOriginsStore.getState().init();
	}, []);
	const placed = origins.cache.filter((c) => c.precision !== "miss").length;
	const latest = origins.cache.reduce((m, c) => Math.max(m, c.resolvedAt), 0);
	const originStatus = origins.running
		? `${formatCount(origins.progress.done)} of ${formatCount(origins.progress.total)}, running${Platform.OS === "android" ? " in the background" : ""}`
		: `${formatCount(placed)} of ${formatCount(origins.cache.length)} artists placed${origins.error ? ` · stopped: ${origins.error}` : ""}${__DEV__ ? ` · ${origins.requests} requests this run` : ""}`;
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
					footer={`On by default, the map needs it. Looks up where artists are from via musicbrainz.org and geocoding-api.open-meteo.com, one request per second. Only artist and place names are sent. Results are refreshed after ${ORIGIN_TTL_MONTHS} months.`}
				>
					<ListRow
						title="Resolve artist origins automatically"
						trailing={
							<BrandSwitch
								label="Resolve artist origins automatically"
								value={origins.enabled}
								onValueChange={(on) => {
									origins.setEnabled(on);
									if (on) void origins.start();
								}}
							/>
						}
					/>
					{origins.enabled ? (
						<>
							<ListRow
								title="Status"
								subtitle={originStatus}
								testID="origins-status"
							/>
							<ListRow
								title={origins.running ? "Stop lookup" : "Run now"}
								subtitle={
									origins.running
										? "Artists already placed stay on the map"
										: "Look up artists that are not cached yet"
								}
								onPress={() =>
									origins.running ? origins.cancel() : void origins.start()
								}
								testID="origins-run"
							/>
						</>
					) : null}
					<ListRow
						title="Clear cache"
						subtitle={
							latest > 0
								? `Last updated ${formatDateTime(latest)}`
								: "Nothing cached yet"
						}
						onPress={
							origins.cache.length > 0
								? () =>
										Alert.alert(
											"Clear the origin cache?",
											`${formatCount(origins.cache.length)} looked-up artists are removed from this phone. The map fills again on the next lookup.`,
											[
												{ text: "Cancel", style: "cancel" },
												{
													text: "Clear",
													style: "destructive",
													onPress: () => void origins.clearCache(),
												},
											],
										)
								: undefined
						}
						testID="origins-clear"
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
