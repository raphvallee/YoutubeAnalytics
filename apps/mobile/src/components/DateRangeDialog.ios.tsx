/**
 * iOS side of `DateRangeDialog`: a page sheet with two SwiftUI date pickers
 * (`UIDatePicker` under the hood, §3.4). Built for M11; not tested on a
 * device yet (development happens on Windows, §0.9).
 */

import { DatePicker, Host, VStack } from "@expo/ui/swift-ui";
import { useState } from "react";
import { Modal, StyleSheet, View } from "react-native";

import { AppText } from "@/components/AppText";
import { Button } from "@/components/Button";
import { isoDay } from "@/music/format";
import { colors, space } from "@/theme";

import type { DateRangeDialogProps } from "./DateRangeDialog";

export type { DateRangeDialogProps } from "./DateRangeDialog";

const local = (day: string, fallback: Date) =>
	day ? new Date(`${day}T00:00:00`) : fallback;

export function DateRangeDialog({
	open,
	from,
	to,
	min,
	max,
	onConfirm,
	onDismiss,
}: DateRangeDialogProps) {
	const today = new Date();
	const [start, setStart] = useState(local(from, today));
	const [end, setEnd] = useState(local(to, today));
	const range = {
		...(min ? { start: local(min, today) } : {}),
		...(max ? { end: local(max, today) } : {}),
	};
	return (
		<Modal
			visible={open}
			presentationStyle="pageSheet"
			animationType="slide"
			onRequestClose={onDismiss}
		>
			<View style={styles.sheet}>
				<AppText variant="title">Custom range</AppText>
				<Host matchContents={{ vertical: true }} style={styles.host}>
					<VStack>
						<DatePicker
							title="From"
							selection={start}
							range={range}
							displayedComponents={["date"]}
							onDateChange={setStart}
						/>
						<DatePicker
							title="To"
							selection={end}
							range={range}
							displayedComponents={["date"]}
							onDateChange={setEnd}
						/>
					</VStack>
				</Host>
				<View style={styles.actions}>
					<Button label="Cancel" variant="secondary" grow onPress={onDismiss} />
					<Button
						label="Apply"
						grow
						onPress={() => {
							const [a, b] = start <= end ? [start, end] : [end, start];
							onConfirm(isoDay(a), isoDay(b));
						}}
					/>
				</View>
			</View>
		</Modal>
	);
}

const styles = StyleSheet.create({
	sheet: {
		flex: 1,
		backgroundColor: colors.card,
		padding: space.lg,
		gap: space.lg,
	},
	host: { width: "100%" },
	actions: { flexDirection: "row", gap: space.sm },
});
