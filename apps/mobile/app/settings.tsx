import {
	formatBytes,
	formatDateTime,
	formatDuration,
} from "@musalytics/core/lib/format";
import { ORIGIN_TTL_MONTHS } from "@musalytics/core/origins/origins";
import { getDocumentAsync } from "expo-document-picker";
import { useFocusEffect, useRouter } from "expo-router";
import { openBrowserAsync } from "expo-web-browser";
import { type ReactNode, useCallback, useEffect, useState } from "react";
import {
	Alert,
	Platform,
	ScrollView,
	StyleSheet,
	Switch,
	TextInput,
	View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AppText } from "@/components/AppText";
import { ListRow } from "@/components/ListRow";
import { Menu } from "@/components/Menu";
import { pickedFromUri, useImportStore } from "@/import/useImport";
import { ExportLibraryRow } from "@/library/ExportLibraryRow";
import { formatCount } from "@/music/format";
import { CONTACT_URL } from "@/origins/http";
import { usePrivacyStore } from "@/privacy/store";
import {
	datasetYears,
	parseWidgetRange,
	WIDGET_RANGE_KEY,
	type WidgetRange,
	widgetRangeLabel,
} from "@/settings/widgetRange";
import { useBackupStore } from "@/state/backup";
import { useDatasetStore } from "@/state/dataset";
import { useOriginsStore } from "@/state/origins";
import { getPrefs } from "@/state/prefs";
import { appDataBytes } from "@/storage/backupNative";
import {
	colors,
	fonts,
	maxContentWidth,
	palette,
	radius,
	space,
} from "@/theme";
import { statusLine } from "@/update/gate";
import { INSTALLED_VERSION, useUpdateStore } from "@/update/store";
import { refreshWidgets } from "@/widgets/refresh";

/**
 * Pick a library file and stage it on the Library tab, where the usual
 * review (Add / Replace, snapshot before replace) takes over.
 */
async function pickLibraryFile(): Promise<boolean> {
	const result = await getDocumentAsync({
		type: ["application/zip", "application/x-zip-compressed", "*/*"],
		copyToCacheDirectory: Platform.OS === "ios",
	});
	const asset = result.canceled ? undefined : result.assets[0];
	if (!asset) return false;
	const picked = pickedFromUri(asset.uri);
	await useImportStore.getState().stage([
		{
			...picked,
			name: asset.name || picked.name,
			size: asset.size ?? picked.size,
			lastModified: asset.lastModified ?? null,
		},
	]);
	return true;
}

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

function useAppDataSize(): number | null {
	const [bytes, setBytes] = useState<number | null>(null);
	useFocusEffect(
		useCallback(() => {
			try {
				setBytes(appDataBytes());
			} catch {
				setBytes(null);
			}
		}, []),
	);
	return bytes;
}

function WidgetRangeRow() {
	const meta = useDatasetStore((s) => s.meta);
	const [range, setRange] = useState<WidgetRange>("all");
	const [open, setOpen] = useState(false);
	useEffect(() => {
		void getPrefs().then((p) =>
			setRange(parseWidgetRange(p.get(WIDGET_RANGE_KEY))),
		);
	}, []);
	const choose = (next: WidgetRange) => {
		setRange(next);
		// The prefs map updates at once, so the refresh reads the new range.
		void getPrefs().then((p) => {
			p.set(WIDGET_RANGE_KEY, next === "all" ? null : next);
			void refreshWidgets();
		});
	};
	const years = meta ? datasetYears(meta.minTs, meta.maxTs) : [];
	return (
		<View>
			<ListRow
				title="Data range"
				subtitle="Top artists widget: all time or one year of your data"
				value={widgetRangeLabel(range)}
				onPress={() => setOpen(true)}
				testID="widget-range"
				last
			/>
			<Menu
				open={open}
				onClose={() => setOpen(false)}
				title="Widget data range"
				anchor={{ right: 0, bottom: 0 }}
				items={[
					{
						label: "All time",
						selected: range === "all",
						onPress: () => choose("all"),
					},
					...years.map((y) => ({
						label: String(y),
						selected: range === String(y),
						onPress: () => choose(String(y) as WidgetRange),
					})),
				]}
			/>
		</View>
	);
}

/**
 * Settings sheet (§6.6): Artist origins (M7), Privacy, Storage, Widgets and
 * About (M8).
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
	const privacy = usePrivacyStore();
	const backup = useBackupStore();
	const update = useUpdateStore();
	const dataBytes = useAppDataSize();
	const importLibraryFile = async () => {
		// Back to the Library tab first, so the staged row is in view.
		if (await pickLibraryFile()) router.back();
	};
	const [urlDraft, setUrlDraft] = useState<string | null>(null);
	useEffect(() => {
		void usePrivacyStore.getState().init();
		void useBackupStore.getState().init();
		void useUpdateStore.getState().init();
	}, []);
	const updateStatus = statusLine({
		installed: INSTALLED_VERSION,
		enabled: update.enabled,
		cache: update.cache,
		checking: update.checking,
		formatTime: formatDateTime,
	});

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
				<Group
					title="Privacy"
					footer={
						Platform.OS === "android"
							? "Hide in app switcher blanks the app in Recents and also blocks screenshots and screen recording."
							: "Hide in app switcher blurs the app in the app switcher."
					}
				>
					<ListRow
						title={
							Platform.OS === "ios"
								? "Face ID / Touch ID lock"
								: "Biometric lock"
						}
						subtitle="Ask to unlock on launch and after a minute in the background"
						trailing={
							<BrandSwitch
								label="Biometric lock"
								value={privacy.lockEnabled}
								onValueChange={(on) => {
									void privacy.setLockEnabled(on).then((reason) => {
										if (reason) Alert.alert("Lock unavailable", reason);
									});
								}}
							/>
						}
						testID="privacy-lock"
					/>
					<ListRow
						title="Hide in app switcher"
						trailing={
							<BrandSwitch
								label="Hide in app switcher"
								value={privacy.hideInSwitcher}
								onValueChange={(on) => privacy.setHideInSwitcher(on)}
							/>
						}
						testID="privacy-hide"
						last
					/>
				</Group>
				<Group
					title="Storage"
					footer={`Off by default. When on, a copy of your settings, likes and artist origins goes into the ${Platform.OS === "ios" ? "iCloud" : "Google"} device backup. Stream history never does (it can exceed the backup quota): use Export library to move it to another device.${backup.error ? ` Last backup copy failed: ${backup.error}` : ""}`}
				>
					<ListRow
						title="App data"
						value={dataBytes === null ? "-" : formatBytes(dataBytes)}
						testID="storage-size"
					/>
					<ListRow
						title="Include in device backup"
						trailing={
							<BrandSwitch
								label="Include in device backup"
								value={backup.enabled}
								onValueChange={(on) => void backup.setEnabled(on)}
							/>
						}
						testID="storage-backup"
					/>
					<ExportLibraryRow testID="settings-export" />
					<ListRow
						title="Import a library file"
						subtitle="Add or replace, from a Musalytics export"
						onPress={() => void importLibraryFile()}
						testID="settings-import"
						last
					/>
				</Group>
				<Group title="Widgets">
					<WidgetRangeRow />
				</Group>
				<Group
					title="About"
					footer="The update check reads one small file from the Musalytics website, at most once a day. Nothing about you or your library is sent."
				>
					<ListRow title="Version" value={INSTALLED_VERSION} />
					<ListRow
						title="Update status"
						subtitle={updateStatus}
						onPress={update.enabled ? () => void update.check(true) : undefined}
						accessibilityLabel={`Update status: ${updateStatus}. Tap to check now`}
						testID="update-status"
					/>
					<ListRow
						title="Check for updates"
						trailing={
							<BrandSwitch
								label="Check for updates"
								value={update.enabled}
								onValueChange={(on) => update.setEnabled(on)}
							/>
						}
						testID="update-switch"
					/>
					<ListRow
						title="Source code on GitHub"
						onPress={() => void openBrowserAsync(CONTACT_URL)}
						testID="about-github"
					/>
					<ListRow
						title="Open-source licenses"
						onPress={() => router.push("/licenses")}
						testID="about-licenses"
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
						/>
						<View style={styles.devField}>
							<AppText variant="label" tone="muted">
								version.json URL (empty = the website)
							</AppText>
							<TextInput
								value={urlDraft ?? update.urlOverride ?? ""}
								onChangeText={setUrlDraft}
								onEndEditing={() => {
									if (urlDraft !== null) update.setUrlOverride(urlDraft);
									setUrlDraft(null);
								}}
								placeholder="http://localhost:8099/version.json"
								placeholderTextColor={colors.mutedForeground}
								autoCapitalize="none"
								autoCorrect={false}
								style={styles.devInput}
								testID="dev-update-url"
							/>
						</View>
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
	devField: { paddingVertical: space.sm, gap: space.xs },
	devInput: {
		borderWidth: StyleSheet.hairlineWidth * 2,
		borderColor: colors.border,
		borderRadius: radius.control,
		paddingHorizontal: space.sm,
		paddingVertical: space.xs,
		color: colors.foreground,
		fontFamily: fonts.mono,
		fontSize: 13,
	},
});
