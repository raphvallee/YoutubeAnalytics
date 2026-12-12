/**
 * The Library rows below the import card (docs/MOBILE.md §6.5), the mobile
 * homes of the web Import page's dataset card, `LikesUpload` and
 * `SnapshotManager`.
 */

import { formatDateTime } from "@musalytics/core/lib/format";
import type { DatasetMeta } from "@musalytics/core/model/types";
import { getDocumentAsync } from "expo-document-picker";
import { File } from "expo-file-system";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Alert, StyleSheet, View } from "react-native";

import { AppText } from "@/components/AppText";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { hapticWarning } from "@/lib/haptics";
import { formatCount } from "@/music/format";
import { useDatasetStore } from "@/state/dataset";
import { useSnapshotsStore } from "@/state/snapshots";
import { radius, space } from "@/theme";

import { parseLikesUploads } from "./library";
import { SnapshotRow } from "./SnapshotRow";

function formatDate(ts: number): string {
	return ts ? formatDateTime(ts) : "-";
}

function Stat({ label, value }: { label: string; value: string }) {
	// One element for screen readers: "Total streams, 9".
	return (
		<View
			style={styles.stat}
			accessible
			accessibilityLabel={`${label}, ${value}`}
		>
			<AppText variant="label" tone="muted">
				{label}
			</AppText>
			<AppText variant="mono" style={styles.statValue}>
				{value}
			</AppText>
		</View>
	);
}

function ErrorBox({ message, testID }: { message: string; testID?: string }) {
	return (
		<View style={styles.error} accessibilityRole="alert">
			<AppText variant="label" testID={testID}>
				{message}
			</AppText>
		</View>
	);
}

/** Web "Imported dataset" card: every meta field plus Clear data. */
export function DatasetCard({
	meta,
	busy,
}: {
	meta: DatasetMeta | null;
	busy: boolean;
}) {
	const [clearing, setClearing] = useState(false);
	if (!meta || meta.rowCount === 0) {
		return (
			<Card title="Imported dataset" testID="dataset-card">
				<AppText tone="muted">Nothing imported</AppText>
			</Card>
		);
	}
	const confirmClear = () => {
		hapticWarning();
		Alert.alert(
			"Delete the imported dataset?",
			`${formatCount(meta.rowCount)} streams are removed from this phone. Likes, snapshots and artist origins stay. This cannot be undone.`,
			[
				{ text: "Cancel", style: "cancel" },
				{
					text: "Clear data",
					style: "destructive",
					onPress: () => {
						setClearing(true);
						void useDatasetStore
							.getState()
							.clear()
							.finally(() => setClearing(false));
					},
				},
			],
		);
	};
	return (
		<Card title="Imported dataset" testID="dataset-card">
			<View style={styles.stats}>
				<Stat label="Total streams" value={formatCount(meta.rowCount)} />
				<Stat label="YouTube Music" value={formatCount(meta.musicCount)} />
				<Stat label="YouTube" value={formatCount(meta.youtubeCount)} />
				<Stat
					label="Unattributed music"
					value={formatCount(meta.unattributedMusic)}
				/>
				<Stat
					label="Duplicates skipped"
					value={formatCount(meta.duplicateCount)}
				/>
				<Stat label="Dropped rows" value={formatCount(meta.droppedCount)} />
				<Stat label="Files imported" value={String(meta.fileCount)} />
				<Stat
					label="Date range"
					value={`${formatDate(meta.minTs)} - ${formatDate(meta.maxTs)}`}
				/>
				<Stat label="Imported" value={formatDate(meta.importedAt)} />
			</View>
			<Button
				label={clearing ? "Clearing…" : "Clear data"}
				variant="secondary"
				onPress={confirmClear}
				disabled={busy || clearing}
				testID="dataset-clear"
			/>
		</Card>
	);
}

/** Web `LikesUpload`: optional liked playlist, upload replaces, clear empties. */
export function LikesCard() {
	const count = useDatasetStore((s) => s.likesCount);
	const [error, setError] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);

	const upload = async () => {
		const picked = await getDocumentAsync({
			type: [
				"text/csv",
				"text/comma-separated-values",
				"application/json",
				"*/*",
			],
			multiple: true,
			copyToCacheDirectory: true,
		});
		if (picked.canceled || picked.assets.length === 0) return;
		setError(null);
		setBusy(true);
		try {
			const texts = await Promise.all(
				picked.assets.map(async (a) => ({
					name: a.name,
					text: await new File(a.uri).text(),
				})),
			);
			await useDatasetStore.getState().setLikes(parseLikesUploads(texts));
		} catch (err) {
			setError(err instanceof Error ? err.message : String(err));
		} finally {
			setBusy(false);
		}
	};

	return (
		<Card
			title="Liked playlist (optional)"
			subtitle={`To add explicit likes to artist rankings, upload your "Liked music" or "Liked videos" playlist export from Takeout (playlists/….csv).`}
			testID="likes-card"
		>
			<AppText
				tone="muted"
				testID="likes-count"
				accessibilityLiveRegion="polite"
			>
				{count > 0
					? `${formatCount(count)} liked tracks stored.`
					: "No likes uploaded yet."}
			</AppText>
			<View style={styles.buttons}>
				<Button
					label="Upload playlist export"
					onPress={() => void upload()}
					disabled={busy}
					grow
					testID="likes-upload"
				/>
				<Button
					label="Clear likes"
					variant="secondary"
					onPress={() => {
						setError(null);
						void useDatasetStore.getState().setLikes([]);
					}}
					disabled={busy || count === 0}
					testID="likes-clear"
				/>
			</View>
			{error ? <ErrorBox message={error} testID="likes-error" /> : null}
		</Card>
	);
}

/** Web `SnapshotManager`: save under a name, rename, delete. */
export function SnapshotsCard({ hasDataset }: { hasDataset: boolean }) {
	const router = useRouter();
	const list = useSnapshotsStore((s) => s.list);
	// A replace-import saves a snapshot first; re-read after every commit.
	const generation = useDatasetStore((s) => s.packGeneration);
	useEffect(() => {
		void generation;
		void useSnapshotsStore.getState().reload();
	}, [generation]);

	const confirmDelete = (id: string, name: string) =>
		Alert.alert(`Delete "${name}"?`, "The snapshot file is removed.", [
			{ text: "Cancel", style: "cancel" },
			{
				text: "Delete",
				style: "destructive",
				onPress: () => void useSnapshotsStore.getState().remove(id),
			},
		]);

	return (
		<Card
			title="Snapshots (compare)"
			subtitle="Freeze the current dataset under a name to overlay it on the Music tab after a new import. One is saved before every replace."
			testID="snapshots-card"
		>
			<Button
				label="Save snapshot"
				variant="secondary"
				onPress={() => router.push("/snapshot-name")}
				disabled={!hasDataset}
				testID="snapshot-save"
			/>
			{list.length > 0 ? (
				<View>
					{list.map((s, i) => (
						<SnapshotRow
							key={s.id}
							name={s.name}
							subtitle={`${formatCount(s.row_count)} rows · ${formatDateTime(s.created_at)}`}
							last={i === list.length - 1}
							onRename={() =>
								router.push({
									pathname: "/snapshot-name",
									params: { id: s.id },
								})
							}
							onDelete={() => confirmDelete(s.id, s.name)}
							testID={`snapshot-row-${i}`}
						/>
					))}
				</View>
			) : (
				<AppText variant="label" tone="muted">
					No snapshots yet.
				</AppText>
			)}
		</Card>
	);
}

const styles = StyleSheet.create({
	stats: { gap: 2 },
	stat: {
		flexDirection: "row",
		justifyContent: "space-between",
		gap: space.md,
	},
	statValue: { flexShrink: 1, textAlign: "right" },
	buttons: { flexDirection: "row", gap: space.sm },
	error: {
		borderWidth: StyleSheet.hairlineWidth * 2,
		borderColor: "rgba(255, 100, 103, 0.5)",
		backgroundColor: "rgba(255, 100, 103, 0.1)",
		borderRadius: radius.control,
		padding: space.md,
	},
});
