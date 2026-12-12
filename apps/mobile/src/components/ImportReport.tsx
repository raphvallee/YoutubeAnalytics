import { StyleSheet, View } from "react-native";

import type { ImportResult } from "@/import/store";
import { fonts, space } from "@/theme";

import { AppText } from "./AppText";
import { Card } from "./Card";

function Line({ label, value }: { label: string; value: number }) {
	return (
		<View style={styles.line}>
			<AppText tone="muted">{label}</AppText>
			<AppText variant="mono" style={styles.value}>
				{value.toLocaleString()}
			</AppText>
		</View>
	);
}

/** Post-import report, the same numbers as the web one. */
export function ImportReport({ result }: { result: ImportResult }) {
	const { summary, verdicts } = result;
	const skipped = verdicts.filter((v) => v.role === "unknown");
	return (
		<Card
			title={summary.replaced ? "Dataset replaced" : "Added to dataset"}
			testID="import-report"
		>
			<Line label="New streams" value={summary.insertedCount} />
			<Line label="Already imported" value={summary.overlapCount} />
			<Line label="Streams in dataset" value={summary.rowCount} />
			{summary.likesWritten > 0 ? (
				<Line label="Liked tracks added" value={summary.likesWritten} />
			) : null}
			{summary.originsWritten > 0 ? (
				<Line label="Artist origins added" value={summary.originsWritten} />
			) : null}
			{skipped.length > 0 ? (
				<View style={styles.skipped}>
					{skipped.map((v) => (
						<AppText key={v.name} variant="caption" tone="muted">
							<AppText variant="caption" style={styles.mono}>
								{v.name}
							</AppText>{" "}
							- {v.reason}
						</AppText>
					))}
				</View>
			) : null}
		</Card>
	);
}

const styles = StyleSheet.create({
	line: { flexDirection: "row", justifyContent: "space-between" },
	value: { fontFamily: fonts.monoMedium, fontVariant: ["tabular-nums"] },
	skipped: { gap: space.xs, paddingTop: space.xs },
	mono: { fontFamily: fonts.mono },
});
