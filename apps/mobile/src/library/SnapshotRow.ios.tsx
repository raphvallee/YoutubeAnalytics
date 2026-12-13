/**
 * iOS snapshot row: swipe left for Rename / Delete (the iOS list idiom), and
 * long-press for the same actions in an action sheet.
 */

import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import ReanimatedSwipeable from "react-native-gesture-handler/ReanimatedSwipeable";

import { AppText } from "@/components/AppText";
import { ListRow } from "@/components/ListRow";
import { Menu } from "@/components/Menu";
import { colors, space } from "@/theme";

import type { SnapshotRowProps } from "./SnapshotRow";

export type { SnapshotRowProps } from "./SnapshotRow";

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
			<ReanimatedSwipeable
				friction={2}
				rightThreshold={40}
				renderRightActions={(_progress, _translation, methods) => (
					<View style={styles.actions}>
						<Pressable
							style={[styles.action, styles.rename]}
							onPress={() => {
								methods.close();
								onRename();
							}}
							accessibilityRole="button"
						>
							<AppText>Rename</AppText>
						</Pressable>
						<Pressable
							style={[styles.action, styles.delete]}
							onPress={() => {
								methods.close();
								onDelete();
							}}
							accessibilityRole="button"
						>
							<AppText>Delete</AppText>
						</Pressable>
					</View>
				)}
			>
				<View style={styles.surface}>
					<ListRow
						title={name}
						subtitle={subtitle}
						last={last}
						onLongPress={() => setOpen(true)}
						accessibilityLabel={`Snapshot ${name}, ${subtitle}. Swipe for rename and delete`}
						testID={testID}
					/>
				</View>
			</ReanimatedSwipeable>
			<Menu
				open={open}
				onClose={() => setOpen(false)}
				title={name}
				items={[
					{ label: "Rename", onPress: onRename },
					{ label: "Delete", onPress: onDelete, destructive: true },
				]}
			/>
		</View>
	);
}

const styles = StyleSheet.create({
	surface: { backgroundColor: colors.background },
	actions: { flexDirection: "row" },
	action: {
		justifyContent: "center",
		paddingHorizontal: space.lg,
	},
	rename: { backgroundColor: colors.secondary },
	delete: { backgroundColor: colors.destructive },
});
