/**
 * Name a new snapshot, or rename one (`?id=`). A sheet with a text field,
 * because Android has no native prompt dialog (`Alert.prompt` is iOS-only).
 */

import { formatDateTime } from "@musalytics/core/lib/format";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { StyleSheet, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AppText } from "@/components/AppText";
import { Button } from "@/components/Button";
import { defaultSnapshotName } from "@/library/library";
import { useSnapshotsStore } from "@/state/snapshots";
import { colors, fonts, radius, space } from "@/theme";

export default function SnapshotNameSheet() {
	const router = useRouter();
	const insets = useSafeAreaInsets();
	const { id } = useLocalSearchParams<{ id?: string }>();
	const existing = useSnapshotsStore((s) =>
		id ? s.list.find((x) => x.id === id) : undefined,
	);
	const [placeholder] = useState(() =>
		defaultSnapshotName(formatDateTime, Date.now()),
	);
	const [name, setName] = useState(existing?.name ?? "");
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string | null>(null);

	const submit = async () => {
		setBusy(true);
		setError(null);
		try {
			const store = useSnapshotsStore.getState();
			const value = name.trim() || placeholder;
			if (id) {
				await store.rename(id, value);
			} else if (!(await store.save(value))) {
				setError("There is no dataset to save yet.");
				return;
			}
			router.back();
		} catch (err) {
			setError(err instanceof Error ? err.message : String(err));
		} finally {
			setBusy(false);
		}
	};

	return (
		<View
			style={[styles.sheet, { paddingBottom: insets.bottom + space.lg }]}
			testID="snapshot-name-sheet"
		>
			<AppText variant="cardTitle" accessibilityRole="header">
				{id ? "Rename snapshot" : "Save snapshot"}
			</AppText>
			<TextInput
				value={name}
				onChangeText={setName}
				placeholder={placeholder}
				placeholderTextColor={colors.mutedForeground}
				autoFocus
				returnKeyType="done"
				onSubmitEditing={() => void submit()}
				accessibilityLabel="Snapshot name"
				style={styles.input}
				testID="snapshot-name-input"
			/>
			{error ? (
				<AppText variant="label" tone="destructive">
					{error}
				</AppText>
			) : null}
			<Button
				label={id ? "Rename" : "Save"}
				onPress={() => void submit()}
				disabled={busy}
				testID="snapshot-name-submit"
			/>
		</View>
	);
}

const styles = StyleSheet.create({
	sheet: {
		padding: space.lg,
		gap: space.md,
		backgroundColor: colors.card,
	},
	input: {
		borderWidth: StyleSheet.hairlineWidth * 2,
		borderColor: colors.border,
		borderRadius: radius.control,
		paddingHorizontal: space.md,
		paddingVertical: space.sm,
		color: colors.foreground,
		fontFamily: fonts.regular,
		fontSize: 16,
	},
});
