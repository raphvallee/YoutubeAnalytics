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
import { colors } from "@/theme";

export interface ModeSegmentsProps<T extends string> {
	value: T;
	options: { value: T; label: string }[];
	onChange: (value: T) => void;
	accessibilityLabel: string;
}

export function ModeSegments<T extends string>({
	value,
	options,
	onChange,
}: ModeSegmentsProps<T>) {
	return (
		<Host matchContents colorScheme="dark">
			<SingleChoiceSegmentedButtonRow>
				{options.map((o) => (
					<SegmentedButton
						key={o.value}
						selected={o.value === value}
						onClick={() => onChange(o.value)}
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
