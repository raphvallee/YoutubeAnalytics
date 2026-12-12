import { affinityChartLabel } from "@musalytics/core/lib/chartLabels";
/**
 * Artist play frequency (web `ArtistAffinityChart`, §4 "Artist affinity chart
 * with Brush zoom": pinch / pan on the chart + range handle).
 *
 * The visible window is two shared values (fractional bucket indices), so
 * pinch, pan and the range handle all run on the UI thread and the line is
 * rebuilt there each frame. React hears about the window only when its whole
 * bucket bounds change (for the x labels). Long-press scrubs, double-tap
 * resets the zoom.
 */

import type { SeriesPoint } from "@musalytics/core/analytics/queries";
import { memo, useCallback, useEffect, useMemo, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import {
	useAnimatedReaction,
	useDerivedValue,
	useSharedValue,
} from "react-native-reanimated";
import {
	Canvas,
	Group,
	Line,
	LinearGradient,
	Path,
	Rect,
	Skia,
	vec,
} from "react-native-skia";
import { scheduleOnRN } from "react-native-worklets";
import { AppText } from "@/components/AppText";
import { formatBucketKey, formatCount } from "@/music/format";
import { colors, palette, space } from "@/theme";
import { ChartTooltip } from "./ChartTooltip";
import { niceMax, xLabelIndices } from "./geometry";
import { PLOT_LEFT, PlotFrame, plotSize, usePlotWidth } from "./PlotFrame";
import { xLabelText } from "./StackedAreaChart";
import { useScrub } from "./useScrub";

const BLUE = palette.series[0];
const STRIP_HEIGHT = 32;
/** Fewest buckets a pinch can zoom in to. */
const MIN_SPAN = 6;

export const AffinityChart = memo(function AffinityChart({
	points,
	height = 200,
}: {
	points: SeriesPoint[];
	height?: number;
}) {
	const [width, onLayout] = usePlotWidth();
	const plot = plotSize(width, height);
	const n = points.length;
	const last = Math.max(0, n - 1);
	const minSpan = Math.min(last, MIN_SPAN);
	const values = useMemo(() => points.map((p) => p.plays), [points]);
	const keys = useMemo(() => points.map((p) => p.key), [points]);
	const yMax = niceMax(Math.max(0, ...values));

	const w0 = useSharedValue(0);
	const w1 = useSharedValue(last);
	const [win, setWin] = useState<[number, number]>([0, last]);
	// A new series (another range or artist) starts unzoomed.
	// biome-ignore lint/correctness/useExhaustiveDependencies: `points` is the trigger
	useEffect(() => {
		w0.value = 0;
		w1.value = last;
		setWin([0, last]);
	}, [points, last, w0, w1]);

	useAnimatedReaction(
		() => [Math.round(w0.value), Math.round(w1.value)] as const,
		(next, prev) => {
			if (!prev || next[0] !== prev[0] || next[1] !== prev[1]) {
				scheduleOnRN(setWin, [next[0], next[1]]);
			}
		},
	);

	const pw = plot.width;
	const ph = plot.height;
	const toX = (i: number, a: number, b: number) => {
		"worklet";
		return b > a ? ((i - a) / (b - a)) * pw : pw / 2;
	};
	const toY = (v: number) => {
		"worklet";
		return ph - (yMax > 0 ? (v / yMax) * ph : 0);
	};

	const build = (closed: boolean) => {
		"worklet";
		const path = Skia.PathBuilder.Make();
		const a = w0.value;
		const b = w1.value;
		const from = Math.max(0, Math.floor(a) - 1);
		const to = Math.min(n - 1, Math.ceil(b) + 1);
		for (let i = from; i <= to; i++) {
			const x = toX(i, a, b);
			const y = toY(values[i] ?? 0);
			if (i === from) path.moveTo(x, y);
			else path.lineTo(x, y);
		}
		if (closed && to >= from) {
			path.lineTo(toX(to, a, b), ph);
			path.lineTo(toX(from, a, b), ph);
			path.close();
		}
		return path.detach();
	};
	const line = useDerivedValue(() => build(false));
	const fill = useDerivedValue(() => build(true));

	const toIndex = useCallback(
		(x: number) => {
			"worklet";
			const span = w1.value - w0.value;
			const i = Math.round(w0.value + (pw > 0 ? (x / pw) * span : 0));
			return Math.max(0, Math.min(n - 1, i));
		},
		[w0, w1, pw, n],
	);
	const scrub = useScrub({ count: n, width: pw, left: PLOT_LEFT, toIndex });
	// Worklets copy what they capture: take the shared value, not the gestures.
	const scrubAt = scrub.shared;
	const lineOpacity = useDerivedValue(() => (scrubAt.value < 0 ? 0 : 1));
	const scrubTop = useDerivedValue(() =>
		vec(scrubAt.value < 0 ? -10 : toX(scrubAt.value, w0.value, w1.value), 0),
	);
	const scrubBottom = useDerivedValue(() =>
		vec(scrubAt.value < 0 ? -10 : toX(scrubAt.value, w0.value, w1.value), ph),
	);

	// Gesture start state lives in shared values: each gesture callback is its
	// own worklet with its own copy of captured objects.
	const startA = useSharedValue(0);
	const startB = useSharedValue(0);
	const focal = useSharedValue(0);
	const mode = useSharedValue(0);

	const gesture = useMemo(() => {
		const setWindow = (a: number, span: number) => {
			"worklet";
			const s = Math.max(minSpan, Math.min(last, span));
			const lo = Math.max(0, Math.min(last - s, a));
			w0.value = lo;
			w1.value = lo + s;
		};
		const pinch = Gesture.Pinch()
			.onStart((e) => {
				startA.value = w0.value;
				startB.value = w1.value;
				focal.value = Math.max(
					0,
					Math.min(1, (e.focalX - PLOT_LEFT) / Math.max(1, pw)),
				);
			})
			.onUpdate((e) => {
				const span0 = startB.value - startA.value;
				const span = span0 / Math.max(0.05, e.scale);
				const anchor = startA.value + focal.value * span0;
				setWindow(anchor - focal.value * span, span);
			});
		const pan = Gesture.Pan()
			.maxPointers(1)
			.activeOffsetX([-10, 10])
			.failOffsetY([-12, 12])
			.onStart(() => {
				startA.value = w0.value;
				startB.value = w1.value;
			})
			.onUpdate((e) => {
				const span = startB.value - startA.value;
				setWindow(
					startA.value - (e.translationX / Math.max(1, pw)) * span,
					span,
				);
			});
		const scrubIndex = scrubAt;
		const reset = Gesture.Tap()
			.numberOfTaps(2)
			.onEnd(() => {
				w0.value = 0;
				w1.value = last;
				scrubIndex.value = -1;
			});
		// Flat race: a long-press scrub, a one-finger pan, a two-finger pinch
		// or a double-tap; whichever activates first owns the touch.
		return Gesture.Race(scrub.pan, pan, pinch, reset);
	}, [w0, w1, startA, startB, focal, pw, last, minSpan, scrub.pan, scrubAt]);

	// Range handle: drag an edge to resize, the middle to move, elsewhere to jump.
	const stripGesture = useMemo(() => {
		const idx = (x: number) => {
			"worklet";
			return pw > 0 ? ((x - PLOT_LEFT) / pw) * last : 0;
		};
		return Gesture.Pan()
			.minDistance(0)
			.onStart((e) => {
				const a = w0.value;
				const b = w1.value;
				const i = idx(e.x);
				const grab = (16 / Math.max(1, pw)) * last;
				if (Math.abs(i - a) <= grab) mode.value = 1;
				else if (Math.abs(i - b) <= grab) mode.value = 2;
				else mode.value = 3;
				if (mode.value === 3 && (i < a || i > b)) {
					// Jump: center the window under the finger.
					const span = b - a;
					const lo = Math.max(0, Math.min(last - span, i - span / 2));
					w0.value = lo;
					w1.value = lo + span;
				}
				startA.value = w0.value;
				startB.value = w1.value;
			})
			.onUpdate((e) => {
				const d = pw > 0 ? (e.translationX / pw) * last : 0;
				const a = startA.value;
				const b = startB.value;
				if (mode.value === 1) {
					w0.value = Math.max(0, Math.min(b - minSpan, a + d));
				} else if (mode.value === 2) {
					w1.value = Math.min(last, Math.max(a + minSpan, b + d));
				} else {
					const span = b - a;
					const lo = Math.max(0, Math.min(last - span, a + d));
					w0.value = lo;
					w1.value = lo + span;
				}
			});
	}, [w0, w1, startA, startB, mode, pw, last, minSpan]);

	const overview = useMemo(() => {
		if (pw <= 0 || n === 0) return null;
		const max = Math.max(1, ...values);
		const h = STRIP_HEIGHT - 4;
		const path = Skia.PathBuilder.Make();
		values.forEach((v, i) => {
			const x = last > 0 ? (i / last) * pw : pw / 2;
			const y = 2 + h - (v / max) * h;
			if (i === 0) path.moveTo(x, y);
			else path.lineTo(x, y);
		});
		return path.detach();
	}, [values, pw, n, last]);
	const winX = useDerivedValue(() => (last > 0 ? (w0.value / last) * pw : 0));
	const winW = useDerivedValue(() =>
		last > 0 ? ((w1.value - w0.value) / last) * pw : pw,
	);
	const handleL = useDerivedValue(() => winX.value - 2);
	const handleR = useDerivedValue(() => winX.value + winW.value - 2);

	const visible = keys.slice(win[0], win[1] + 1);
	const labelIdx = xLabelIndices(visible, 4);
	const multiYear = new Set(visible.map((k) => k.slice(0, 4))).size > 1;
	const zoomed = win[0] > 0 || win[1] < last;
	const i = scrub.index;

	return (
		<View style={styles.wrap}>
			<PlotFrame
				width={width}
				onLayout={onLayout}
				height={height}
				yMax={yMax}
				gesture={gesture}
				accessibilityLabel={affinityChartLabel(n)}
				accessibilityHint="Pinch to zoom, long-press to read a value."
				xLabels={(p) =>
					labelIdx.map((j) => ({
						x: toLabelX(win[0] + j, win, p.width),
						text: xLabelText(
							visible[j] ?? "",
							multiYear &&
								(j === 0 ||
									visible[j - 1]?.slice(0, 4) !== visible[j]?.slice(0, 4)),
						),
					}))
				}
				overlay={(p) =>
					i === null ? null : (
						<ChartTooltip
							title={formatBucketKey(keys[i] ?? "")}
							rows={[
								{
									label: "Plays",
									value: formatCount(values[i] ?? 0),
									color: BLUE,
								},
							]}
							x={Math.max(0, Math.min(p.width, toLabelX(i, win, p.width)))}
							plotWidth={p.width}
							left={PLOT_LEFT}
						/>
					)
				}
			>
				{(p) => (
					<Group clip={Skia.XYWHRect(0, 0, p.width, p.height)}>
						<Path path={fill}>
							<LinearGradient
								start={vec(0, 0)}
								end={vec(0, p.height)}
								colors={[`${BLUE}59`, `${BLUE}08`]}
							/>
						</Path>
						<Path path={line} style="stroke" strokeWidth={2} color={BLUE} />
						<Line
							p1={scrubTop}
							p2={scrubBottom}
							color={colors.foreground}
							strokeWidth={1}
							opacity={lineOpacity}
						/>
					</Group>
				)}
			</PlotFrame>
			{n >= 12 && overview ? (
				<GestureDetector gesture={stripGesture}>
					<View
						style={styles.strip}
						accessible
						accessibilityRole="adjustable"
						accessibilityLabel="Zoom range"
						accessibilityValue={{
							text: `${formatBucketKey(keys[win[0]] ?? "")} to ${formatBucketKey(keys[win[1]] ?? "")}`,
						}}
					>
						<Canvas style={StyleSheet.absoluteFill}>
							<Group transform={[{ translateX: PLOT_LEFT }]}>
								<Rect
									x={0}
									y={0}
									width={pw}
									height={STRIP_HEIGHT}
									color={colors.card}
								/>
								<Path
									path={overview}
									style="stroke"
									strokeWidth={1}
									color={palette.chart.tick}
								/>
								<Rect
									x={winX}
									y={0}
									width={winW}
									height={STRIP_HEIGHT}
									color="rgba(57, 135, 229, 0.18)"
								/>
								<Rect
									x={handleL}
									y={4}
									width={4}
									height={STRIP_HEIGHT - 8}
									color={colors.primary}
								/>
								<Rect
									x={handleR}
									y={4}
									width={4}
									height={STRIP_HEIGHT - 8}
									color={colors.primary}
								/>
							</Group>
						</Canvas>
					</View>
				</GestureDetector>
			) : null}
			{zoomed ? (
				<View style={styles.zoomRow}>
					<AppText variant="caption" tone="muted">
						{formatBucketKey(keys[win[0]] ?? "")} -{" "}
						{formatBucketKey(keys[win[1]] ?? "")}
					</AppText>
					<Pressable
						accessibilityRole="button"
						hitSlop={8}
						onPress={() => {
							w0.value = 0;
							w1.value = last;
						}}
					>
						<AppText variant="caption" style={styles.reset}>
							Reset zoom
						</AppText>
					</Pressable>
				</View>
			) : null}
		</View>
	);
});

function toLabelX(i: number, win: [number, number], width: number): number {
	const span = win[1] - win[0];
	return span > 0 ? ((i - win[0]) / span) * width : width / 2;
}

const styles = StyleSheet.create({
	wrap: { gap: space.sm },
	strip: { height: STRIP_HEIGHT },
	zoomRow: {
		flexDirection: "row",
		justifyContent: "space-between",
		alignItems: "center",
		paddingLeft: PLOT_LEFT,
	},
	reset: { color: colors.foreground, textDecorationLine: "underline" },
});
