/**
 * iOS side of `Menu`: the system action sheet. A pull-down `UIMenu` anchored
 * to the row needs the SwiftUI `ContextMenu` around the trigger, which is
 * M11 work (iOS testing starts there); the action sheet is native and keeps
 * every action reachable until then.
 */

import { useEffect } from "react";
import { ActionSheetIOS } from "react-native";

import type { MenuProps } from "./Menu";

export type { MenuItem, MenuProps } from "./Menu";

export function Menu({ open, onClose, items, title }: MenuProps) {
	useEffect(() => {
		if (!open) return;
		const labels = items.map((i) => (i.selected ? `${i.label} ✓` : i.label));
		const destructive = items.findIndex((i) => i.destructive);
		ActionSheetIOS.showActionSheetWithOptions(
			{
				title,
				options: [...labels, "Cancel"],
				cancelButtonIndex: labels.length,
				...(destructive >= 0 ? { destructiveButtonIndex: destructive } : {}),
			},
			(index) => {
				onClose();
				items[index]?.onPress();
			},
		);
	}, [open, items, onClose, title]);
	return null;
}
