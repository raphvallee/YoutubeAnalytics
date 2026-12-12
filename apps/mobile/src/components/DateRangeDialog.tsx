/**
 * Native date range picker (§3.4 "Custom date inputs"): the Material 3
 * `DateRangePickerDialog` from `@expo/ui` Jetpack Compose on Android. iOS is
 * in `DateRangeDialog.ios.tsx`.
 *
 * Days travel as `yyyy-MM-dd` strings, the shape the filter store keeps.
 * Compose reports the picked days as UTC midnights, so they are read back
 * in UTC (`pickerDay`).
 */

import { DateRangePickerDialog, Host } from "@expo/ui/jetpack-compose";

import { pickerDay } from "@/music/format";
import { colors } from "@/theme";

export interface DateRangeDialogProps {
	open: boolean;
	/** Initial selection as `yyyy-MM-dd`, or empty. */
	from: string;
	to: string;
	/** Selectable bounds (the dataset span), as `yyyy-MM-dd`. */
	min?: string;
	max?: string;
	onConfirm: (from: string, to: string) => void;
	onDismiss: () => void;
}

const utc = (day: string) => (day ? `${day}T00:00:00.000Z` : null);

export function DateRangeDialog({
	open,
	from,
	to,
	min,
	max,
	onConfirm,
	onDismiss,
}: DateRangeDialogProps) {
	if (!open) return null;
	return (
		<Host
			colorScheme="dark"
			style={{ position: "absolute", width: 1, height: 1 }}
		>
			<DateRangePickerDialog
				initialStartDate={utc(from)}
				initialEndDate={utc(to)}
				color={colors.primary}
				confirmButtonLabel="Apply"
				dismissButtonLabel="Cancel"
				selectableDates={{
					...(min ? { start: new Date(utc(min) as string) } : {}),
					...(max ? { end: new Date(utc(max) as string) } : {}),
				}}
				onDateRangeSelected={(range) => {
					if (range.start && range.end) {
						onConfirm(pickerDay(range.start), pickerDay(range.end));
					}
				}}
				onDismissRequest={onDismiss}
			/>
		</Host>
	);
}
