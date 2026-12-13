/**
 * Single-series bar chart (web `BarsChart`): hours of the day, weekdays. One
 * hue; a bar may carry its own color (the peak hour in orange). No legend.
 * Long-press to scrub; the tooltip skips empty bars, as on web.
 */

import { memo, useCallback, useMemo } from "react";
import { View } from "react-native";
import { useDerivedValue } from "react-native-reanimated";
import { Rect, RoundedRect } from "react-native-skia";

import { formatCount } from "@/music/format";
import { palette } from "@/theme";
import type { BarDatum } from "@/videos/format";

import { ChartTooltip } from "./ChartTooltip";
import { niceMax } from "./geometry";
import { PLOT_LEFT, PlotFrame, plotSize, usePlotWidth } from "./PlotFrame";
import { useScrub } from "./useScrub";

const BLUE = palette.series[0];
/** Web `maxBarSize`. */
const MAX_BAR = 28;

/** Bar band index under a plot x. */
export function bandAt(x: number, n: number, width: number): number {
	"worklet";
	if (n <= 0 || width <= 0) return 0;
	return Math.max(0, Math.min(n - 1, Math.floor((x / width) * n)));
}

export const BarsChart = memo(function BarsChart({
	data,
	height = 200,
	labelEvery = 1,
	accessibilityLabel,
	testID,
}: {
	data: BarDatum[];
	height?: number;
	/** Show every n-th x label (24 hours do not fit at phone width). */
	labelEvery?: number;
	accessibilityLabel: string;
	testID?: string;
}) {
	const [width, onLayout] = usePlotWidth();
	const plot = plotSize(width, height);
	const n = data.length;
	const yMax = niceMax(Math.max(0, ...data.map((d) => d.value)));
	const band = n > 0 ? plot.width / n : 0;
	const barWidth = Math.min(MAX_BAR, band * 0.7);

	const toIndex = useCallback(
		(x: number) => {
			"worklet";
			return bandAt(x, n, plot.width);
		},
		[n, plot.width],
	);
	const scrub = useScrub({
		count: n,
		width: plot.width,
		left: PLOT_LEFT,
		toIndex,
	});
	const scrubAt = scrub.shared;
	const cursorX = useDerivedValue(() =>
		scrubAt.value < 0 ? -100 : scrubAt.value * band,
	);
	const bars = useMemo(
		() =>
			data.map((d, i) => {
				const h = yMax > 0 ? (d.value / yMax) * plot.height : 0;
				return {
					key: d.label,
					x: i * band + (band - barWidth) / 2,
					y: plot.height - h,
					h,
					color: d.color ?? BLUE,
				};
			}),
		[data, yMax, plot.height, band, barWidth],
	);

	const i = scrub.index;
	const active = i !== null ? data[i] : undefined;

	return (
		<View>
			<PlotFrame
				width={width}
				onLayout={onLayout}
				height={height}
				yMax={yMax}
				gesture={scrub.gesture}
				accessibilityLabel={accessibilityLabel}
				testID={testID}
				xLabels={() =>
					data.flatMap((d, idx) =>
						idx % labelEvery === 0 || idx === n - 1
							? [{ x: idx * band + band / 2, text: d.label }]
							: [],
					)
				}
				overlay={(p) =>
					i === null || !active || active.value === 0 ? null : (
						<ChartTooltip
							title={active.label}
							rows={[
								{
									label: "Views",
									value: formatCount(active.value),
									color: active.color ?? BLUE,
								},
							]}
							x={i * band + band / 2}
							plotWidth={p.width}
							left={PLOT_LEFT}
						/>
					)
				}
			>
				{() => (
					<>
						<Rect
							x={cursorX}
							y={0}
							width={band}
							height={plot.height}
							color="rgba(255,255,255,0.04)"
						/>
						{bars.map((b) =>
							b.h <= 0 ? null : (
								<RoundedRect
									key={b.key}
									rect={{
										rect: { x: b.x, y: b.y, width: barWidth, height: b.h },
										topLeft: { x: 3, y: 3 },
										topRight: { x: 3, y: 3 },
										bottomRight: { x: 0, y: 0 },
										bottomLeft: { x: 0, y: 0 },
									}}
									color={b.color}
								/>
							),
						)}
					</>
				)}
			</PlotFrame>
		</View>
	);
});
