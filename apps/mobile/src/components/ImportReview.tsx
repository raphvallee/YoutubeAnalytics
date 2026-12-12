import type { FileRole } from "@musalytics/core/ingestion/detect";
import { formatBytes } from "@musalytics/core/lib/format";
import { Pressable, StyleSheet, View } from "react-native";

import type { ImportMode } from "@/engine/worker/importRun";
import { type StagedRow, tallyText } from "@/import/staging";
import { colors, fonts, radius, space } from "@/theme";

import { AppText } from "./AppText";
import { Button } from "./Button";
import { Card } from "./Card";
import { Icon } from "./Icon";
import { SegmentedControl } from "./SegmentedControl";

const ROLE_LABEL: Record<FileRole, string> = {
	"watch-history": "History",
	playlist: "Playlist",
	library: "Library",
	unknown: "Skipped",
};

export type ImportReviewProps = {
	rows: StagedRow[];
	mode: ImportMode;
	onModeChange: (mode: ImportMode) => void;
	onRemove: (key: string) => void;
	/** null on a first import: there is nothing to add to or replace yet. */
	existing: { rowCount: number } | null;
	onConfirm: () => void;
	onCancel: () => void;
	onAddMore: () => void;
	busy: boolean;
	notice: string | null;
};

/**
 * Preflight, as on the web `ImportReview`: what each file is before anything
 * is written, so "wrong file" and "will this wipe my data" are answered
 * before the import. The list accumulates across picks.
 */
export function ImportReview({
	rows,
	mode,
	onModeChange,
	onRemove,
	existing,
	onConfirm,
	onCancel,
	onAddMore,
	busy,
	notice,
}: ImportReviewProps) {
	const { checking, nothingUsable, text } = tallyText(rows);
	return (
		<Card title="Ready to import" subtitle={text} testID="import-review">
			<AppText variant="caption" tone="muted">
				Add more files to this batch - the list does not reset.
			</AppText>
			<View style={styles.list}>
				{rows.map((row, i) => (
					<StagedRowView
						key={row.key}
						row={row}
						last={i === rows.length - 1}
						busy={busy}
						onRemove={() => onRemove(row.key)}
					/>
				))}
			</View>
			{notice ? (
				<View style={styles.notice} accessibilityRole="text">
					<AppText variant="caption" tone="muted" testID="import-notice">
						{notice}
					</AppText>
				</View>
			) : null}
			{existing ? (
				<SegmentedControl<ImportMode>
					value={mode}
					onChange={onModeChange}
					disabled={busy}
					accessibilityLabel="What to do with the data already imported"
					options={[
						{
							value: "add",
							title: "Add to imported data",
							subtitle: `Keeps the ${existing.rowCount.toLocaleString()} streams you already have`,
							testID: "import-mode-add",
						},
						{
							value: "replace",
							title: "Replace everything",
							subtitle:
								"Discards the current dataset (a snapshot is saved first)",
							destructive: true,
							testID: "import-mode-replace",
						},
					]}
				/>
			) : null}
			<AppText variant="caption" tone="muted">
				{nothingUsable
					? "None of these files look like a Takeout export or a Musalytics library. Import is disabled so your current data stays untouched."
					: existing
						? mode === "add"
							? "Rows already in the library are matched by time + video id, so re-importing the same export changes nothing."
							: "The current dataset is discarded, but only after a snapshot is saved - you can restore it from Snapshots."
						: "Nothing is imported yet, so this becomes your library."}
			</AppText>
			<View style={styles.actions}>
				<Button
					label="Import"
					onPress={onConfirm}
					disabled={busy || checking || nothingUsable}
					testID="import-confirm"
					grow
				/>
				<Button
					label="Add files"
					variant="secondary"
					onPress={onAddMore}
					disabled={busy}
					testID="import-add-more"
				/>
				<Button
					label="Cancel"
					variant="secondary"
					onPress={onCancel}
					disabled={busy}
					testID="import-cancel"
				/>
			</View>
		</Card>
	);
}

function StagedRowView({
	row,
	last,
	busy,
	onRemove,
}: {
	row: StagedRow;
	last: boolean;
	busy: boolean;
	onRemove: () => void;
}) {
	const { verdict, label } = row;
	const role = verdict?.role ?? null;
	const renamed = label !== row.name;
	return (
		<View
			style={[styles.row, !last && styles.divider]}
			testID={`staged-${label}`}
		>
			<View
				style={[
					styles.badge,
					(role === "watch-history" || role === "library") &&
						styles.badgeHistory,
					role === "playlist" && styles.badgePlaylist,
					role === "unknown" && styles.badgeSkipped,
				]}
			>
				<AppText
					variant="mono"
					style={[styles.badgeText, role === "unknown" && styles.mutedText]}
				>
					{role === null ? "Checking" : ROLE_LABEL[role]}
				</AppText>
			</View>
			<View style={styles.main}>
				<AppText numberOfLines={1} style={styles.name}>
					{label}
				</AppText>
				{renamed ? (
					<AppText variant="caption" tone="muted">
						on disk as {row.name}
					</AppText>
				) : null}
				{row.archiveName ? (
					<AppText variant="caption" tone="muted" numberOfLines={1}>
						in {row.archiveName}
					</AppText>
				) : null}
				<AppText variant="label" tone="muted">
					{verdict?.reason ?? "Reading the start of the file..."}
				</AppText>
			</View>
			<AppText variant="mono" tone="muted" style={styles.size}>
				{verdict ? formatBytes(verdict.size) : ""}
			</AppText>
			<Pressable
				onPress={onRemove}
				disabled={busy}
				hitSlop={8}
				accessibilityRole="button"
				accessibilityLabel={`Remove ${label} from this batch`}
				style={({ pressed }) => [styles.remove, pressed && styles.pressed]}
			>
				<Icon
					ios="xmark"
					android="close"
					size={16}
					color={colors.mutedForeground}
				/>
			</Pressable>
		</View>
	);
}

const styles = StyleSheet.create({
	list: {
		borderWidth: StyleSheet.hairlineWidth * 2,
		borderColor: colors.border,
		borderRadius: radius.control,
		paddingHorizontal: space.sm,
	},
	row: {
		flexDirection: "row",
		alignItems: "flex-start",
		gap: space.sm,
		paddingVertical: space.sm,
	},
	divider: {
		borderBottomWidth: StyleSheet.hairlineWidth,
		borderBottomColor: colors.border,
	},
	badge: {
		marginTop: 2,
		paddingHorizontal: 6,
		paddingVertical: 2,
		borderRadius: 4,
		borderWidth: StyleSheet.hairlineWidth * 2,
		borderColor: colors.border,
	},
	badgeHistory: {
		borderColor: "rgba(229, 229, 229, 0.4)",
		backgroundColor: "rgba(229, 229, 229, 0.1)",
	},
	badgePlaylist: { backgroundColor: "rgba(38, 38, 38, 0.6)" },
	badgeSkipped: {
		borderColor: "rgba(255, 100, 103, 0.4)",
		backgroundColor: "rgba(255, 100, 103, 0.1)",
	},
	badgeText: { fontSize: 11, lineHeight: 14 },
	mutedText: { color: colors.mutedForeground },
	main: { flex: 1, gap: 2 },
	name: { fontFamily: fonts.medium },
	size: { fontSize: 11, marginTop: 2 },
	remove: { padding: 2, marginTop: 1, borderRadius: 4 },
	pressed: { backgroundColor: colors.accent },
	notice: {
		borderWidth: StyleSheet.hairlineWidth * 2,
		borderColor: colors.border,
		backgroundColor: "rgba(38, 38, 38, 0.4)",
		borderRadius: radius.control,
		paddingHorizontal: space.md,
		paddingVertical: space.sm,
	},
	actions: { flexDirection: "row", gap: space.sm },
});
