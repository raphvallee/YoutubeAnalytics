import type {
	OnThisDayWidgetDay,
	WidgetPayloads,
} from "@musalytics/core/analytics/widgets";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AppText } from "@/components/AppText";
import { ListRow } from "@/components/ListRow";
import { Skeleton } from "@/components/Skeleton";
import { callEngine } from "@/engine/runtime";
import { useDatasetStore } from "@/state/dataset";
import { colors, space } from "@/theme";

interface Today {
	day: OnThisDayWidgetDay | null;
	dataUntil: string;
}

/**
 * "On this day" sheet (docs/MOBILE.md §6.8): where the On this day widget
 * and quick action land. Same content as the widget, computed by the same
 * worker call; a row opens the artist sheet.
 */
export default function OnThisDaySheet() {
	const router = useRouter();
	const insets = useSafeAreaInsets();
	const status = useDatasetStore((s) => s.status);
	const generation = useDatasetStore((s) => s.packGeneration);
	const [today, setToday] = useState<Today | null>(null);

	// biome-ignore lint/correctness/useExhaustiveDependencies: a new pack generation means a new answer.
	useEffect(() => {
		if (status !== "ready" && status !== "empty") return;
		let live = true;
		void callEngine<{ payloads: WidgetPayloads }>({
			op: "widgetPayloads",
			now: Date.now(),
			year: null,
		}).then(({ payloads }) => {
			if (!live) return;
			setToday({
				day: payloads.onThisDay.days[0] ?? null,
				dataUntil: payloads.onThisDay.dataUntil,
			});
		});
		return () => {
			live = false;
		};
	}, [status, generation]);

	const lines = today?.day?.lines ?? [];
	return (
		<View
			style={[styles.sheet, { paddingBottom: insets.bottom + space.lg }]}
			testID="on-this-day"
		>
			<AppText variant="label" tone="muted">
				On this day
			</AppText>
			<AppText variant="title" accessibilityRole="header">
				{today?.day?.label ?? " "}
			</AppText>
			{today === null ? (
				<Skeleton height={120} />
			) : status === "empty" ? (
				<AppText tone="muted">
					Import your Takeout history to see what you played on this day in
					earlier years.
				</AppText>
			) : lines.length === 0 ? (
				<AppText tone="muted">No music on this day in earlier years.</AppText>
			) : (
				<View style={styles.list}>
					{lines.map((line, i) => (
						<ListRow
							key={`${line.year}|${line.text}`}
							title={line.text}
							subtitle={String(line.year)}
							value={line.plays}
							last={i === lines.length - 1}
							testID={`on-this-day-row-${i}`}
							onPress={
								line.artistKey
									? () =>
											router.push({
												pathname: "/artist/[key]",
												params: {
													key: line.artistKey,
													name: line.artist ?? line.artistKey,
												},
											})
									: undefined
							}
						/>
					))}
				</View>
			)}
			{today?.dataUntil ? (
				<AppText variant="caption" tone="muted">
					Data until {today.dataUntil}
				</AppText>
			) : null}
		</View>
	);
}

const styles = StyleSheet.create({
	sheet: {
		backgroundColor: colors.card,
		paddingHorizontal: space.lg,
		paddingTop: space.xl,
		gap: space.sm,
	},
	list: { marginTop: space.sm },
});
