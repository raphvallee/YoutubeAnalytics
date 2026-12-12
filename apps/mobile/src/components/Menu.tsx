/**
 * Native menu anchored to a spot in the layout (§3.4: "Sort by" menu,
 * long-press context menus, the share menu on card headers).
 *
 * Android: a Material 3 dropdown from `@expo/ui` Jetpack Compose. The menu
 * anchors to an invisible one-point Compose box placed where `anchor` says,
 * so the React Native view that opens it (a button, a list row) stays a plain
 * RN view. The Compose host mounts only while the menu is open.
 * iOS: see `Menu.ios.tsx`.
 */

import {
	Box,
	DropdownMenu,
	DropdownMenuItem,
	Host,
	Icon,
	Text,
} from "@expo/ui/jetpack-compose";
import type { ImageSourcePropType, ViewStyle } from "react-native";
import { StyleSheet, View } from "react-native";

import { colors } from "@/theme";
import { uiIcons } from "@/theme/uiIcons";

export interface MenuItem {
	label: string;
	onPress: () => void;
	/** A check mark marks the current choice (sort order, compare). */
	selected?: boolean;
	destructive?: boolean;
	/** Android image icon (see `uiIcons`). */
	icon?: ImageSourcePropType;
}

export interface MenuProps {
	open: boolean;
	onClose: () => void;
	items: MenuItem[];
	/** Where the menu hangs from, inside the nearest positioned parent. */
	anchor?: Pick<ViewStyle, "top" | "bottom" | "left" | "right">;
	/** iOS action sheet title. */
	title?: string;
}

const CHECK = uiIcons.check;

export function Menu({ open, onClose, items, anchor }: MenuProps) {
	if (!open) return null;
	return (
		<View
			pointerEvents="none"
			style={[styles.anchor, anchor ?? { right: 0, top: 0 }]}
		>
			<Host colorScheme="dark" style={styles.host}>
				<DropdownMenu expanded onDismissRequest={onClose} color={colors.card}>
					<DropdownMenu.Trigger>
						<Box />
					</DropdownMenu.Trigger>
					<DropdownMenu.Items>
						{items.map((item) => (
							<DropdownMenuItem
								key={item.label}
								elementColors={{
									textColor: item.destructive
										? colors.destructive
										: colors.foreground,
									leadingIconColor: colors.foreground,
									trailingIconColor: colors.foreground,
								}}
								onClick={() => {
									onClose();
									item.onPress();
								}}
							>
								<DropdownMenuItem.Text>
									<Text>{item.label}</Text>
								</DropdownMenuItem.Text>
								{item.icon ? (
									<DropdownMenuItem.LeadingIcon>
										<Icon source={item.icon} size={20} />
									</DropdownMenuItem.LeadingIcon>
								) : null}
								{item.selected ? (
									<DropdownMenuItem.TrailingIcon>
										<Icon source={CHECK} size={20} />
									</DropdownMenuItem.TrailingIcon>
								) : null}
							</DropdownMenuItem>
						))}
					</DropdownMenu.Items>
				</DropdownMenu>
			</Host>
		</View>
	);
}

const styles = StyleSheet.create({
	anchor: { position: "absolute", width: 1, height: 1 },
	host: { width: 1, height: 1 },
});
