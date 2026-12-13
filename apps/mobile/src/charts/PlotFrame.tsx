import { type ReactNode, useCallback, useState } from "react";
import { type LayoutChangeEvent, StyleSheet, View } from "react-native";
import {
	GestureDetector,
	type GestureType,
	type LegacyComposedGesture,
} from "react-native-gesture-handler";
import { Canvas, Group, Line, vec } from "react-native-skia";

import { AppText } from "@/components/AppText";
import { palette } from "@/theme";

import { tickLabel, ticks } from "./geometry";

/** Space for the y labels on the left and the x labels underneath. */
export const PLOT_LEFT = 40;
const PLOT_RIGHT = 6;
const PLOT_TOP = 6;
const PLOT_BOTTOM = 18;
const X_LABEL_WIDTH = 60;

export interface PlotSize {
	width: number;
	height: number;
}

/** Container width, measured once per layout change. */
export function usePlotWidth(): [number, (e: LayoutChangeEvent) => void] {
	const [width, setWidth] = useState(0);
	const onLayout = useCallback((e: LayoutChangeEvent) => {
		setWidth(Math.round(e.nativeEvent.layout.width));
	}, []);
	return [width, onLayout];
}

/** Plot area inside a frame of `width` x `height`. */
export function plotSize(width: number, height: number): PlotSize {
	return {
		width: Math.max(0, width - PLOT_LEFT - PLOT_RIGHT),
		height: height - PLOT_TOP - PLOT_BOTTOM,
	};
}

/**
 * The chrome every Skia chart shares: gridlines and y ticks (axis colors from
 * the tokens, §3.2), x labels as native text under the plot, one gesture
 * surface, and an overlay slot for the tooltip. The chart itself draws in plot
 * coordinates (0,0 = top-left of the plot) through `children`.
 */
export function PlotFrame({
	width,
	onLayout,
	height,
	yMax,
	share = false,
	xLabels,
	gesture,
	overlay,
	children,
	accessibilityLabel,
	accessibilityHint,
	testID,
}: {
	width: number;
	onLayout: (e: LayoutChangeEvent) => void;
	height: number;
	yMax: number;
	share?: boolean;
	/** Plot x (points) and text of each x label. */
	xLabels: (plot: PlotSize) => { x: number; text: string }[];
	gesture?: GestureType | LegacyComposedGesture;
	overlay?: (plot: PlotSize) => ReactNode;
	children: (plot: PlotSize) => ReactNode;
	accessibilityLabel: string;
	accessibilityHint?: string;
	testID?: string;
}) {
	const plot = plotSize(width, height);
	const yTicks = ticks(yMax, 4);
	const y = (v: number) =>
		plot.height - (yMax > 0 ? (v / yMax) * plot.height : 0);

	const body = (
		<View
			style={{ height }}
			onLayout={onLayout}
			accessible
			accessibilityRole="image"
			accessibilityLabel={accessibilityLabel}
			accessibilityHint={accessibilityHint}
			testID={testID}
			collapsable={false}
		>
			{width > 0 ? (
				<>
					<Canvas style={StyleSheet.absoluteFill}>
						<Group
							transform={[{ translateX: PLOT_LEFT }, { translateY: PLOT_TOP }]}
						>
							{yTicks.map((t) => (
								<Line
									key={t}
									p1={vec(0, y(t))}
									p2={vec(plot.width, y(t))}
									color={t === 0 ? palette.chart.axis : palette.chart.grid}
									strokeWidth={1}
								/>
							))}
							{children(plot)}
						</Group>
					</Canvas>
					{yTicks.map((t) => (
						<AppText
							key={t}
							variant="caption"
							numberOfLines={1}
							style={[styles.yLabel, { top: PLOT_TOP + y(t) - 8 }]}
						>
							{tickLabel(t, share)}
						</AppText>
					))}
					{xLabels(plot).map((l) => (
						<AppText
							key={`${l.x}-${l.text}`}
							variant="caption"
							numberOfLines={1}
							style={[
								styles.xLabel,
								// Keep an edge label ("Dec 2025") inside the card.
								{
									left: Math.min(PLOT_LEFT + l.x - 30, width - X_LABEL_WIDTH),
								},
							]}
						>
							{l.text}
						</AppText>
					))}
					<View
						pointerEvents="box-none"
						style={[
							StyleSheet.absoluteFill,
							{ top: PLOT_TOP, bottom: PLOT_BOTTOM },
						]}
					>
						{overlay?.(plot)}
					</View>
				</>
			) : null}
		</View>
	);
	return gesture ? (
		<GestureDetector gesture={gesture}>{body}</GestureDetector>
	) : (
		body
	);
}

const styles = StyleSheet.create({
	yLabel: {
		position: "absolute",
		left: 0,
		width: PLOT_LEFT - 6,
		textAlign: "right",
		color: palette.chart.tick,
		fontVariant: ["tabular-nums"],
	},
	xLabel: {
		position: "absolute",
		bottom: 0,
		width: X_LABEL_WIDTH,
		textAlign: "center",
		color: palette.chart.tick,
	},
});
