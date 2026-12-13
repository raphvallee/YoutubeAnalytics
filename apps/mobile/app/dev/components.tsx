import { Redirect, useRouter } from "expo-router";
import { useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";

import { Card } from "@/components/Card";
import { EmptyState } from "@/components/EmptyState";
import { Icon } from "@/components/Icon";
import { ListRow } from "@/components/ListRow";
import { Pill } from "@/components/Pill";
import { Screen } from "@/components/Screen";
import { Skeleton } from "@/components/Skeleton";
import { StatTile } from "@/components/StatTile";
import { space } from "@/theme";

const PRESETS = ["All time", "7 days", "30 days", "365 days", "2026", "2025"];
const ROWS = [
	{ name: "Billie Eilish", plays: 1284, sub: "est. 74h 54m" },
	{ name: "Future", plays: 1102, sub: "est. 64h 17m" },
	{ name: "Arctic Monkeys", plays: 846, sub: "est. 49h 21m" },
];

/** Dev-only gallery of the brand components with synthetic numbers. */
export default function ComponentsGallery() {
	const [preset, setPreset] = useState(0);
	const router = useRouter();
	if (!__DEV__) return <Redirect href="/music" />;
	return (
		<Screen>
			<ScrollView horizontal showsHorizontalScrollIndicator={false}>
				<View style={styles.pills}>
					{PRESETS.map((p, i) => (
						<Pill
							key={p}
							label={p}
							selected={i === preset}
							onPress={() => setPreset(i)}
						/>
					))}
				</View>
			</ScrollView>
			<View style={styles.grid}>
				<StatTile label="Music plays" value="39,744" />
				<StatTile label="Artists" value="3,255" />
				<StatTile label="Unique tracks" value="12,418" />
				<StatTile
					label="Est. listening"
					value="2318h 24m"
					hint="plays x 3.5 min"
				/>
			</View>
			<Card
				title="Favorite artists"
				subtitle="All time"
				action={<Icon ios="square.and.arrow.up" android="share" size={18} />}
			>
				{ROWS.map((r, i) => (
					<ListRow
						key={r.name}
						rank={i + 1}
						title={r.name}
						subtitle={r.sub}
						value={r.plays.toLocaleString("en-US")}
						share={r.plays / 1284}
						onPress={() =>
							router.push({
								pathname: "/artist/[key]",
								params: { key: r.name },
							})
						}
						last={i === ROWS.length - 1}
					/>
				))}
			</Card>
			<Card title="Loading">
				<Skeleton height={20} width="60%" />
				<Skeleton height={120} />
			</Card>
			<EmptyState
				icon={<Icon ios="calendar" android="calendar_month" />}
				title="No plays in this range"
				message="Your data ends Sep 5, 2026."
			/>
		</Screen>
	);
}

const styles = StyleSheet.create({
	pills: { flexDirection: "row", gap: space.xs },
	grid: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
});
