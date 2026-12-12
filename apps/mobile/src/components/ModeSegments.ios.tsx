/** iOS side of `ModeSegments`: a SwiftUI segmented picker (`UISegmentedControl`). */

import { Host, Picker, Text } from "@expo/ui/swift-ui";
import { frame, pickerStyle, tag } from "@expo/ui/swift-ui/modifiers";

import { hapticChange } from "@/lib/haptics";

import type { ModeSegmentsProps } from "./ModeSegments";

export type { ModeSegmentsProps } from "./ModeSegments";

export function ModeSegments<T extends string>({
	value,
	options,
	onChange,
	fill = false,
}: ModeSegmentsProps<T>) {
	return (
		<Host
			matchContents={fill ? { vertical: true } : true}
			style={fill ? { alignSelf: "stretch" } : undefined}
			colorScheme="dark"
		>
			<Picker
				selection={value}
				onSelectionChange={(v) => {
					if (v !== value) hapticChange();
					onChange(v as T);
				}}
				modifiers={[
					pickerStyle("segmented"),
					fill
						? frame({ maxWidth: Number.POSITIVE_INFINITY })
						: frame({ width: 72 * options.length }),
				]}
			>
				{options.map((o) => (
					<Text key={o.value} modifiers={[tag(o.value)]}>
						{o.label}
					</Text>
				))}
			</Picker>
		</Host>
	);
}
