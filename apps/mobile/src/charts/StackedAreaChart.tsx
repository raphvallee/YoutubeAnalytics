/**
 * Stacked area over time, the phone port of the web `StackedErasChart`
 * (Taste over time, Track eras, the artist sheet's top tracks over time).
 *
 * Bands are stacked in `seriesNames` order, colored by entity through the
 * shared core registry (`seriesColor`, Other = gray), so an artist keeps its
 * color across charts and filters exactly as on web. `expand` draws shares of
 * each month. Tap a legend chip to isolate a series (tap again to clear), and
 * long-press the plot to scrub.
 */

import type { StackRow } from "@musalytics/core/analytics/queries";
import { OTHER_COLOR, seriesColor } from "@musalytics/core/lib/palette";
import { memo, useMemo, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useDerivedValue } from "react-native-reanimated";
import { Line, Path, Skia, vec } from "react-native-skia";
import { AppText } from "@/components/AppText";
import { formatBucketKey, formatCount } from "@/music/format";
import { colors, space } from "@/theme";
import { ChartTooltip } from "./ChartTooltip";
import { niceMax, stackLayout, xAt, xLabelIndices } from "./geometry";
import { PLOT_LEFT, PlotFrame, plotSize, usePlotWidth } from "./PlotFrame";
import { useScrub } from "./useScrub";

export function colorFor(name: string): string {
	return name === "Other" ? OTHER_COLOR : seriesColor(name.toLowerCase());
}

/** x label text: the year at a year start, else the short month. */
export function xLabelText(key: string, yearStart: boolean): string {
	return yearStart ? key.slice(0, 4) : formatBucketKey(key);
}

export const StackedAreaChart = memo(function StackedAreaChart({
	rows,
	seriesNames,
	expand = false,
	height = 200,
	showLegend = true,
	testID,
}: {
	rows: StackRow[];
	seriesNames: string[];
	expand?: boolean;
	height?: number;
	showLegend?: boolean;
	testID?: string;
}) {
	const [width, onLayout] = usePlotWidth();
	const plot = plotSize(width, height);
	const [isolated, setIsolated] = useState<string | null>(null);
	const layout = useMemo(
		() => stackLayout(rows, seriesNames, expand),
		[rows, seriesNames, expand],
	);
	const yMax = expand ? 1 : niceMax(layout.max);
	const n = rows.length;
	const colorsByName = useMemo(() => seriesNames.map(colorFor), [seriesNames]);

	const paths = useMemo(() => {
		if (plot.width <= 0 || n === 0) return [];
		const y = (v: number) => plot.height - (v / yMax) * plot.height;
		return layout.tops.map((top, s) => {
			const below = s > 0 ? layout.tops[s - 1] : undefined;
			const path = Skia.PathBuilder.Make();
			for (let i = 0; i < n; i++) {
				const x = xAt(i, n, plot.width);
				const v = y(top[i] ?? 0);
				if (i === 0) path.moveTo(x, v);
				else path.lineTo(x, v);
			}
			for (let i = n - 1; i >= 0; i--) {
				path.lineTo(xAt(i, n, plot.width), y(below?.[i] ?? 0));
			}
			path.close();
			const edge = Skia.PathBuilder.Make();
			for (let i = 0; i < n; i++) {
				const x = xAt(i, n, plot.width);
				const v = y(top[i] ?? 0);
				if (i === 0) edge.moveTo(x, v);
				else edge.lineTo(x, v);
			}
			return { fill: path.detach(), edge: edge.detach() };
		});
	}, [layout, n, plot.width, plot.height, yMax]);

	const scrub = useScrub({ count: n, width: plot.width, left: PLOT_LEFT });
	// Worklets copy what they capture: take the shared value, not the gestures.
	const scrubAt = scrub.shared;
	const lineOpacity = useDerivedValue(() => (scrubAt.value < 0 ? 0 : 1));
	const lineTop = useDerivedValue(() =>
		vec(scrubAt.value < 0 ? -10 : xAt(scrubAt.value, n, plot.width), 0),
	);
	const lineBottom = useDerivedValue(() =>
		vec(
			scrubAt.value < 0 ? -10 : xAt(scrubAt.value, n, plot.width),
			plot.height,
		),
	);

	const keys = useMemo(() => rows.map((r) => r.key), [rows]);
	const labelIdx = useMemo(() => xLabelIndices(keys, 5), [keys]);
	const yearStarts = useMemo(
		() =>
			new Set(
				keys.flatMap((k, i) =>
					i === 0 || k.slice(0, 4) !== keys[i - 1]?.slice(0, 4) ? [i] : [],
				),
			),
		[keys],
	);
	const multiYear = yearStarts.size > 1;

	const tooltip = (() => {
		const i = scrub.index;
		if (i === null) return null;
		const total = layout.totals[i] ?? 0;
		const lines = seriesNames
			.map((name, s) => ({
				label: name,
				raw: layout.values[s]?.[i] ?? 0,
				color: colorsByName[s],
			}))
			.filter((r) => r.raw > 0 && (isolated === null || r.label === isolated))
			.reverse()
			.map((r) => ({
				label: r.label,
				color: r.color,
				value: expand
					? `${total > 0 ? Math.round((r.raw / total) * 100) : 0}%`
					: formatCount(r.raw),
			}));
		lines.push({
			label: expand ? "Plays" : "Total",
			color: undefined,
			value: formatCount(total),
		});
		return { title: formatBucketKey(keys[i] ?? ""), rows: lines, i };
	})();

	return (
		<View style={styles.wrap} testID={testID}>
			<PlotFrame
				width={width}
				onLayout={onLayout}
				height={height}
				yMax={yMax}
				share={expand}
				gesture={scrub.gesture}
				accessibilityLabel={`Stacked area chart over time: ${seriesNames.join(", ") || "no series"}${expand ? " (share of listening)" : ""}`}
				xLabels={(p) =>
					labelIdx.map((i) => ({
						x: xAt(i, n, p.width),
						text: xLabelText(keys[i] ?? "", multiYear && yearStarts.has(i)),
					}))
				}
				overlay={(p) =>
					tooltip ? (
						<ChartTooltip
							title={tooltip.title}
							rows={tooltip.rows}
							x={xAt(tooltip.i, n, p.width)}
							plotWidth={p.width}
							left={PLOT_LEFT}
						/>
					) : null
				}
			>
				{() => (
					<>
						{paths.map((p, s) => {
							const name = seriesNames[s] ?? "";
							const dim = isolated !== null && isolated !== name;
							const color = colorsByName[s] ?? OTHER_COLOR;
							return (
								<Path
									key={name}
									path={p.fill}
									color={color}
									opacity={dim ? 0.06 : isolated === name ? 0.8 : 0.55}
								/>
							);
						})}
						{paths.map((p, s) => {
							const name = seriesNames[s] ?? "";
							if (isolated !== null && isolated !== name) return null;
							return (
								<Path
									key={`${name}-edge`}
									path={p.edge}
									style="stroke"
									strokeWidth={isolated === name ? 2 : 1}
									color={colorsByName[s] ?? OTHER_COLOR}
								/>
							);
						})}
						<Line
							p1={lineTop}
							p2={lineBottom}
							color={colors.foreground}
							strokeWidth={1}
							opacity={lineOpacity}
						/>
					</>
				)}
			</PlotFrame>
			{showLegend && seriesNames.length >= 2 ? (
				<View style={styles.legend} accessibilityRole="list">
					{seriesNames.map((name, s) => {
						const on = isolated === name;
						const dim = isolated !== null && !on;
						return (
							<Pressable
								key={name}
								onPress={() => setIsolated(on ? null : name)}
								accessibilityRole="button"
								accessibilityState={{ selected: on }}
								accessibilityLabel={on ? `Show all series` : `Isolate ${name}`}
								hitSlop={4}
								style={[styles.chip, on && styles.chipOn, dim && styles.dim]}
							>
								<View
									style={[styles.swatch, { backgroundColor: colorsByName[s] }]}
								/>
								<AppText
									variant="caption"
									tone={on ? "default" : "muted"}
									numberOfLines={1}
								>
									{name}
								</AppText>
							</Pressable>
						);
					})}
				</View>
			) : null}
		</View>
	);
});

const styles = StyleSheet.create({
	wrap: { gap: space.sm },
	legend: {
		flexDirection: "row",
		flexWrap: "wrap",
		columnGap: space.md,
		rowGap: 6,
	},
	chip: {
		flexDirection: "row",
		alignItems: "center",
		gap: 6,
		maxWidth: "100%",
		paddingVertical: 2,
		paddingHorizontal: 4,
		borderRadius: 6,
	},
	chipOn: { backgroundColor: colors.accent },
	dim: { opacity: 0.4 },
	swatch: { width: 8, height: 8, borderRadius: 2 },
});
