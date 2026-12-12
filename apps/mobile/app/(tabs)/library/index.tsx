import { progressText } from "@musalytics/core/ingestion/progressText";
import { getDocumentAsync } from "expo-document-picker";
import { Stack, useRouter } from "expo-router";
import { useCallback, useEffect } from "react";
import { ActivityIndicator, Platform, StyleSheet, View } from "react-native";
import { AppText } from "@/components/AppText";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { HeaderButton } from "@/components/HeaderButton";
import { ImportReport } from "@/components/ImportReport";
import { ImportReview } from "@/components/ImportReview";
import { ListRow } from "@/components/ListRow";
import { Screen } from "@/components/Screen";
import { TakeoutOnboarding } from "@/components/TakeoutOnboarding";
import { exampleBytes } from "@/import/example";
import { useIncomingFiles } from "@/import/incoming";
import type { PickedFile } from "@/import/sources";
import { pickedFromUri, useImportStore } from "@/import/useImport";
import { placedLine } from "@/map/points";
import { useDatasetStore } from "@/state/dataset";
import { useOriginsStore } from "@/state/origins";
import { colors, radius, space } from "@/theme";

const ZIP_TYPES = [
	"application/zip",
	"application/x-zip-compressed",
	"application/x-zip",
];

/**
 * Pick files with the system picker. No type filter for "Choose files":
 * classification decides what a file is, as on web. On Android the picked
 * `content://` URI is read in place (a multi-GB Takeout zip is never
 * copied); iOS gets a cache copy, which is what its picker can always read.
 */
async function pick(type: string | string[], multiple: boolean) {
	const result = await getDocumentAsync({
		type,
		multiple,
		copyToCacheDirectory: Platform.OS === "ios",
	});
	if (result.canceled) return [];
	return result.assets.map(
		(a): PickedFile => ({
			uri: a.uri,
			name: a.name,
			size: a.size ?? null,
			lastModified: a.lastModified ?? null,
		}),
	);
}

function formatDay(ts: number): string {
	return ts ? new Date(ts).toLocaleDateString() : "-";
}

/**
 * The "placed" counter (§2.6): it depends on the lookup, so while the lookup
 * is off the row says so and enables it on tap.
 */
function OriginsRow() {
	const router = useRouter();
	const enabled = useOriginsStore((s) => s.enabled);
	const cache = useOriginsStore((s) => s.cache);
	useEffect(() => {
		void useOriginsStore.getState().init();
	}, []);
	if (!enabled) {
		return (
			<ListRow
				title="Artist origins"
				subtitle="Lookup is off. Tap to enable artist origin lookup"
				onPress={() => {
					useOriginsStore.getState().setEnabled(true);
					router.navigate("/map");
				}}
				testID="library-origins"
				last
			/>
		);
	}
	return (
		<ListRow
			title="Artist origins"
			subtitle={placedLine(cache)}
			onPress={() => router.navigate("/map")}
			testID="library-origins"
			last
		/>
	);
}

export default function LibraryScreen() {
	const router = useRouter();
	const meta = useDatasetStore((s) => s.meta);
	const datasetStatus = useDatasetStore((s) => s.status);
	const likesCount = useDatasetStore((s) => s.likesCount);
	const rows = useImportStore((s) => s.rows);
	const mode = useImportStore((s) => s.mode);
	const importing = useImportStore((s) => s.importing);
	const progress = useImportStore((s) => s.progress);
	const notice = useImportStore((s) => s.notice);
	const error = useImportStore((s) => s.error);
	const result = useImportStore((s) => s.result);
	const incoming = useIncomingFiles((s) => s.uris);

	useEffect(() => {
		void useImportStore.getState().init();
	}, []);

	// "Open with" / "Open in": stage whatever the OS handed over.
	useEffect(() => {
		if (incoming.length === 0) return;
		const uris = useIncomingFiles.getState().take();
		void useImportStore.getState().stage(uris.map(pickedFromUri));
	}, [incoming]);

	const chooseFiles = useCallback(async () => {
		const files = await pick("*/*", true);
		if (files.length > 0) await useImportStore.getState().stage(files);
	}, []);

	const chooseZip = useCallback(async () => {
		const files = await pick(ZIP_TYPES, false);
		if (files.length > 0) await useImportStore.getState().stage(files);
	}, []);

	const loadExample = useCallback(() => {
		void useImportStore.getState().importExample(exampleBytes());
	}, []);

	const rowCount = meta?.rowCount ?? 0;
	const progressCopy = progress ? progressText(progress) : null;
	const showOnboarding =
		datasetStatus !== "loading" &&
		rowCount === 0 &&
		rows.length === 0 &&
		!importing &&
		result === null;

	return (
		<Screen testID="library-screen">
			<Stack.Screen
				options={{
					headerRight: () => (
						<HeaderButton
							ios="gearshape"
							android="settings"
							label="Settings"
							onPress={() => router.push("/settings")}
						/>
					),
				}}
			/>
			{showOnboarding ? (
				<TakeoutOnboarding
					onChooseFiles={() => void chooseFiles()}
					onLoadExample={loadExample}
				/>
			) : (
				<Card
					title="Import"
					subtitle="Files are identified by their contents and read on this phone. Nothing is uploaded."
				>
					<View style={styles.buttons}>
						<Button
							label="Choose files"
							onPress={() => void chooseFiles()}
							disabled={importing}
							testID="import-choose-files"
							grow
						/>
						<Button
							label="Import Takeout .zip"
							variant="secondary"
							onPress={() => void chooseZip()}
							disabled={importing}
							testID="import-choose-zip"
							grow
						/>
					</View>
					<Button
						label="Load example"
						variant="secondary"
						onPress={loadExample}
						disabled={importing}
						testID="import-load-example"
					/>
				</Card>
			)}

			{importing ? (
				<View style={styles.progress} testID="import-progress">
					<ActivityIndicator color={colors.foreground} />
					<View style={styles.progressText}>
						<AppText style={styles.progressTitle}>
							{progressCopy?.title ?? "Preparing…"}
						</AppText>
						{progressCopy?.detail ? (
							<AppText variant="label" tone="muted">
								{progressCopy.detail}
							</AppText>
						) : null}
					</View>
				</View>
			) : null}

			{rows.length > 0 ? (
				<ImportReview
					rows={rows}
					mode={mode}
					onModeChange={(m) => useImportStore.getState().setMode(m)}
					onRemove={(key) => useImportStore.getState().remove(key)}
					existing={rowCount > 0 ? { rowCount } : null}
					onConfirm={() => void useImportStore.getState().importStaged()}
					onCancel={() => useImportStore.getState().clearStaged()}
					onAddMore={() => void chooseFiles()}
					busy={importing}
					notice={notice}
				/>
			) : notice ? (
				<AppText variant="label" tone="muted" testID="import-notice">
					{notice}
				</AppText>
			) : null}

			{error ? (
				<View style={styles.error} accessibilityRole="alert">
					<AppText variant="label" testID="import-error">
						{error}
					</AppText>
				</View>
			) : null}

			{result ? <ImportReport result={result} /> : null}

			<Card title="On this phone">
				<ListRow
					title="Imported dataset"
					subtitle={
						meta && rowCount > 0
							? `${rowCount.toLocaleString()} streams · ${meta.musicCount.toLocaleString()} music · ${meta.youtubeCount.toLocaleString()} YouTube`
							: "Nothing imported"
					}
				/>
				{meta && rowCount > 0 ? (
					<ListRow
						title="Date range"
						subtitle={`${formatDay(meta.minTs)} - ${formatDay(meta.maxTs)} · ${meta.fileCount} file${meta.fileCount === 1 ? "" : "s"} imported`}
					/>
				) : null}
				<ListRow
					title="Liked playlist"
					subtitle={
						likesCount > 0
							? `${likesCount.toLocaleString()} liked tracks`
							: "None"
					}
				/>
				<ListRow
					title="Snapshots"
					subtitle="One is saved before every replace"
				/>
				<OriginsRow />
			</Card>
		</Screen>
	);
}

const styles = StyleSheet.create({
	buttons: { flexDirection: "row", gap: space.sm },
	progress: {
		flexDirection: "row",
		alignItems: "center",
		gap: space.md,
		borderWidth: StyleSheet.hairlineWidth * 2,
		borderColor: colors.border,
		borderStyle: "dashed",
		borderRadius: radius.card,
		padding: space.lg,
	},
	progressText: { flex: 1, gap: 2 },
	progressTitle: { fontWeight: "500" },
	error: {
		borderWidth: StyleSheet.hairlineWidth * 2,
		borderColor: "rgba(255, 100, 103, 0.5)",
		backgroundColor: "rgba(255, 100, 103, 0.1)",
		borderRadius: radius.control,
		padding: space.md,
	},
});
