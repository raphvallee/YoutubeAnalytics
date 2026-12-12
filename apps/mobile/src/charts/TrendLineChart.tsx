/**
 * Compare trend (web `TrendLineChart` in compare mode): total music plays per
 * bucket for the current dataset (blue) and the snapshot (gray, dashed).
 * Long-press to scrub.
 */

import type { SeriesPoint } from "@musalytics/core/analytics/queries";
import { OTHER_COLOR } from "@musalytics/core/lib/palette";
import { memo, useMemo } from "react";
import { StyleSheet, View } from "react-native";
import { useDerivedValue } from "react-native-reanimated";
import { DashPathEffect, Line, Path, Skia, vec } from "react-native-skia";

import { AppText } from "@/components/AppText";
import { formatBucketKey, formatCount } from "@/music/format";
import { colors, palette, space } from "@/theme";

import { ChartTooltip } from "./ChartTooltip";
import { niceMax, xAt, xLabelIndices } from "./geometry";
import { PLOT_LEFT, PlotFrame, plotSize, usePlotWidth } from "./PlotFrame";
import { xLabelText } from "./StackedAreaChart";
import { useScrub } from "./useScrub";

const BLUE = palette.series[0];

/** What a line needs: a bucket key and its count (music and video trends). */
type TrendPoint = Pick<SeriesPoint, "key" | "plays">;

export const TrendLineChart = memo(function TrendLineChart({
	data,
	compareData,
	compareLabel = "Snapshot",
	seriesLabel = "Current",
	height = 180,
	accessibilityLabel,
}: {
	data: TrendPoint[];
	compareData?: TrendPoint[];
	compareLabel?: string;
	/** Tooltip name of the main line ("Views" on the Videos tab). */
	seriesLabel?: string;
	height?: number;
	accessibilityLabel: string;
}) {
	const [width, onLayout] = usePlotWidth();
	const plot = plotSize(width, height);
	const n = data.length;
	const snapByKey = useMemo(
		() => new Map((compareData ?? []).map((p) => [p.key, p.plays])),
		[compareData],
	);
	const yMax = niceMax(
		Math.max(
			0,
			...data.map((p) => p.plays),
			...(compareData ?? []).map((p) => p.plays),
		),
	);

	const paths = useMemo(() => {
		if (plot.width <= 0 || n === 0) return null;
		const y = (v: number) => plot.height - (v / yMax) * plot.height;
		const line = (values: number[]) => {
			const path = Skia.PathBuilder.Make();
			values.forEach((v, i) => {
				const x = xAt(i, n, plot.width);
				if (i === 0) path.moveTo(x, y(v));
				else path.lineTo(x, y(v));
			});
			return path.detach();
		};
		return {
			current: line(data.map((p) => p.plays)),
			snapshot: compareData
				? line(data.map((p) => snapByKey.get(p.key) ?? 0))
				: null,
		};
	}, [data, compareData, snapByKey, n, plot.width, plot.height, yMax]);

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
	const keys = useMemo(() => data.map((p) => p.key), [data]);
	// One label per ~80pt, so week labels ("W22 2025") never collide.
	const maxLabels = Math.max(2, Math.min(5, Math.floor(plot.width / 80)));
	const labelIdx = useMemo(
		() => xLabelIndices(keys, maxLabels),
		[keys, maxLabels],
	);
	const multiYear = new Set(keys.map((k) => k.slice(0, 4))).size > 1;
	const i = scrub.index;

	return (
		<View style={styles.wrap}>
			<PlotFrame
				width={width}
				onLayout={onLayout}
				height={height}
				yMax={yMax}
				gesture={scrub.gesture}
				accessibilityLabel={accessibilityLabel}
				xLabels={(p) =>
					labelIdx.map((idx) => ({
						x: xAt(idx, n, p.width),
						text: xLabelText(
							keys[idx] ?? "",
							multiYear &&
								(idx === 0 ||
									keys[idx - 1]?.slice(0, 4) !== keys[idx]?.slice(0, 4)),
						),
					}))
				}
				overlay={(p) =>
					i === null ? null : (
						<ChartTooltip
							title={formatBucketKey(keys[i] ?? "")}
							rows={[
								{
									label: seriesLabel,
									value: formatCount(data[i]?.plays ?? 0),
									color: BLUE,
								},
								...(compareData
									? [
											{
												label: compareLabel,
												value: formatCount(snapByKey.get(keys[i] ?? "") ?? 0),
												color: OTHER_COLOR,
											},
										]
									: []),
							]}
							x={xAt(i, n, p.width)}
							plotWidth={p.width}
							left={PLOT_LEFT}
						/>
					)
				}
			>
				{() => (
					<>
						{paths?.snapshot ? (
							<Path
								path={paths.snapshot}
								style="stroke"
								strokeWidth={2}
								color={OTHER_COLOR}
							>
								<DashPathEffect intervals={[4, 3]} />
							</Path>
						) : null}
						{paths ? (
							<Path
								path={paths.current}
								style="stroke"
								strokeWidth={2}
								color={BLUE}
							/>
						) : null}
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
			{compareData ? (
				<View style={styles.legend}>
					<View style={styles.item}>
						<View style={[styles.swatch, { backgroundColor: BLUE }]} />
						<AppText variant="caption" tone="muted">
							Current
						</AppText>
					</View>
					<View style={styles.item}>
						<View style={[styles.swatch, { backgroundColor: OTHER_COLOR }]} />
						<AppText variant="caption" tone="muted" numberOfLines={1}>
							{compareLabel}
						</AppText>
					</View>
				</View>
			) : null}
		</View>
	);
});

const styles = StyleSheet.create({
	wrap: { gap: space.sm },
	legend: { flexDirection: "row", gap: space.md },
	item: { flexDirection: "row", alignItems: "center", gap: 6, flexShrink: 1 },
	swatch: { width: 10, height: 3, borderRadius: 2 },
});
