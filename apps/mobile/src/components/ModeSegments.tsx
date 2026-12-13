/**
 * Small exclusive mode switch in a card header (Absolute / Share, §3.4):
 * Material 3 segmented buttons from `@expo/ui` on Android, the system
 * segmented control on iOS (`ModeSegments.ios.tsx`).
 */

import {
	Host,
	SegmentedButton,
	SingleChoiceSegmentedButtonRow,
	Text,
} from "@expo/ui/jetpack-compose";
import { fillMaxWidth } from "@expo/ui/jetpack-compose/modifiers";
import { StyleSheet } from "react-native";

import { hapticChange } from "@/lib/haptics";
import { colors } from "@/theme";

export interface ModeSegmentsProps<T extends string> {
	value: T;
	options: { value: T; label: string }[];
	onChange: (value: T) => void;
	accessibilityLabel: string;
	/** Stretch to the row's width (segments share it equally). */
	fill?: boolean;
}

export function ModeSegments<T extends string>({
	value,
	options,
	onChange,
	fill = false,
}: ModeSegmentsProps<T>) {
	return (
		<Host
			matchContents={fill ? { vertical: true } : true}
			style={fill ? styles.fill : undefined}
			colorScheme="dark"
		>
			<SingleChoiceSegmentedButtonRow
				modifiers={fill ? [fillMaxWidth()] : undefined}
			>
				{options.map((o) => (
					<SegmentedButton
						key={o.value}
						selected={o.value === value}
						onClick={() => {
							if (o.value !== value) hapticChange();
							onChange(o.value);
						}}
						colors={{
							activeContainerColor: colors.primary,
							activeContentColor: colors.primaryForeground,
							activeBorderColor: colors.primary,
							inactiveContainerColor: colors.background,
							inactiveContentColor: colors.foreground,
							inactiveBorderColor: colors.input,
						}}
					>
						<SegmentedButton.Label>
							<Text>{o.label}</Text>
						</SegmentedButton.Label>
					</SegmentedButton>
				))}
			</SingleChoiceSegmentedButtonRow>
		</Host>
	);
}

const styles = StyleSheet.create({ fill: { alignSelf: "stretch" } });
