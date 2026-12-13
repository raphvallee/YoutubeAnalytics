/**
 * "Export library" (docs/MOBILE.md §6.5, §6.9): the Library tab row and the
 * Settings › Storage row. Builds the library file and opens the share sheet.
 */

import { formatBytes } from "@musalytics/core/lib/format";
import { useState } from "react";
import { ActivityIndicator, Alert } from "react-native";

import { ListRow } from "@/components/ListRow";
import { useDatasetStore } from "@/state/dataset";
import { colors } from "@/theme";

import { shareLibraryFile } from "./exportLibrary";

export function ExportLibraryRow({
	last = false,
	testID = "library-export",
}: {
	last?: boolean;
	testID?: string;
}) {
	const meta = useDatasetStore((s) => s.meta);
	const likesCount = useDatasetStore((s) => s.likesCount);
	const [busy, setBusy] = useState(false);
	const [done, setDone] = useState<string | null>(null);
	const empty = meta === null && likesCount === 0;

	const run = async () => {
		setBusy(true);
		try {
			const exported = await shareLibraryFile();
			setDone(`${exported.file.name} · ${formatBytes(exported.bytes)}`);
		} catch (err) {
			Alert.alert(
				"Could not export the library",
				err instanceof Error ? err.message : String(err),
			);
		} finally {
			setBusy(false);
		}
	};

	return (
		<ListRow
			title="Export library"
			subtitle={
				empty
					? "Nothing to export yet"
					: busy
						? "Preparing the file…"
						: (done ?? "Streams, likes and artist origins in one file")
			}
			trailing={busy ? <ActivityIndicator color={colors.foreground} /> : null}
			onPress={empty || busy ? undefined : () => void run()}
			testID={testID}
			last={last}
		/>
	);
}
