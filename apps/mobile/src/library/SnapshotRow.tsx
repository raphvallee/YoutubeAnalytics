/**
 * One snapshot in the Library list. Android: long-press opens the Material
 * menu (Rename, Delete). iOS: `SnapshotRow.ios.tsx` adds swipe actions.
 */

import * as Haptics from "expo-haptics";
import { useState } from "react";
import { View } from "react-native";
import { ListRow } from "@/components/ListRow";
import { Menu } from "@/components/Menu";

export interface SnapshotRowProps {
	name: string;
	subtitle: string;
	last: boolean;
	onRename: () => void;
	onDelete: () => void;
	testID?: string;
}

export function SnapshotRow({
	name,
	subtitle,
	last,
	onRename,
	onDelete,
	testID,
}: SnapshotRowProps) {
	const [open, setOpen] = useState(false);
	return (
		<View>
			<ListRow
				title={name}
				subtitle={subtitle}
				last={last}
				onLongPress={() => {
					void Haptics.performAndroidHapticsAsync(
						Haptics.AndroidHaptics.Long_Press,
					).catch(() => {});
					setOpen(true);
				}}
				accessibilityLabel={`Snapshot ${name}, ${subtitle}. Long-press for rename and delete`}
				testID={testID}
			/>
			<Menu
				open={open}
				onClose={() => setOpen(false)}
				title={name}
				anchor={{ left: 24, bottom: 0 }}
				items={[
					{ label: "Rename", onPress: onRename },
					{ label: "Delete", onPress: onDelete, destructive: true },
				]}
			/>
		</View>
	);
}
