/**
 * Spike C (docs/MOBILE.md §7 M0): Skia stacked area (9 series x 60 months)
 * with long-press scrub, and a world map (d3-geo Equal Earth, world-atlas
 * 110m) with pinch zoom and pan. Dev builds only.
 *
 * The FPS meter counts UI-thread frames with `useFrameCallback`, which is
 * where Skia redraws and gestures run, and reports the average and the worst
 * one-second window plus frames slower than 25ms.
 */

import { worldFeatures } from "@musalytics/core/lib/geo";
import { geoEqualEarth, geoPath } from "d3-geo";
import { Redirect } from "expo-router";
import { useMemo, useState } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import {
	useAnimatedReaction,
	useDerivedValue,
	useFrameCallback,
	useSharedValue,
} from "react-native-reanimated";
import {
	Canvas,
	Group,
	Line,
	Path,
	Skia,
	type SkPath,
	vec,
} from "react-native-skia";
import { scheduleOnRN } from "react-native-worklets";
import {
	CartesianChart,
	StackedArea,
	useChartPressState,
} from "victory-native";

import { AppText } from "@/components/AppText";
import { Card } from "@/components/Card";
import { Pill } from "@/components/Pill";
import { Screen } from "@/components/Screen";
import { colors, palette } from "@/theme";

const SERIES = [
	"s0",
	"s1",
	"s2",
	"s3",
	"s4",
	"s5",
	"s6",
	"s7",
	"other",
] as const;
type Key = (typeof SERIES)[number];
type Row = { month: number } & Record<Key, number>;

const SERIES_COLORS = [...palette.series, palette.other];

/** Deterministic synthetic monthly plays: 60 months, 9 series. */
function makeData(): Row[] {
	let seed = 7;
	const rand = () => {
		seed = (seed * 16807) % 2147483647;
		return seed / 2147483647;
	};
	return Array.from({ length: 60 }, (_, month) => {
		const row = { month } as Row;
		SERIES.forEach((key, i) => {
			const wave = Math.sin((month + i * 7) / 6) * 0.5 + 0.5;
			row[key] = Math.round(10 + 60 * wave * (1 - i / 12) + 20 * rand());
		});
		return row;
	});
}

type FpsStats = { avg: number; worst: number; slow: number; frames: number };

/** UI-thread frame counter; publishes stats to React once per second. */
function useFpsMeter(): [FpsStats, () => void] {
	const [stats, setStats] = useState<FpsStats>({
		avg: 0,
		worst: 0,
		slow: 0,
		frames: 0,
	});
	const windowStart = useSharedValue(0);
	const windowFrames = useSharedValue(0);
	const total = useSharedValue({ frames: 0, ms: 0, worst: 999, slow: 0 });

	useFrameCallback((info) => {
		"worklet";
		const now = info.timestamp;
		const dt = info.timeSincePreviousFrame ?? 16.7;
		const t = total.value;
		t.frames += 1;
		t.ms += dt;
		if (dt > 25) t.slow += 1;
		windowFrames.value += 1;
		if (windowStart.value === 0) windowStart.value = now;
		const elapsed = now - windowStart.value;
		if (elapsed >= 1000) {
			const fps = (windowFrames.value * 1000) / elapsed;
			if (fps < t.worst) t.worst = fps;
			windowStart.value = now;
			windowFrames.value = 0;
			scheduleOnRN(setStats, {
				avg: Math.round((t.frames * 1000) / t.ms),
				worst: Math.round(t.worst),
				slow: t.slow,
				frames: t.frames,
			});
		}
		total.value = t;
	});

	const reset = () => {
		total.value = { frames: 0, ms: 0, worst: 999, slow: 0 };
		windowStart.value = 0;
		windowFrames.value = 0;
	};
	return [stats, reset];
}

function StackedAreaSpike() {
	const data = useMemo(makeData, []);
	// Victory sizes the y domain per series; a stack needs the column totals.
	const maxTotal = useMemo(
		() => Math.max(...data.map((r) => SERIES.reduce((s, k) => s + r[k], 0))),
		[data],
	);
	const { state, isActive } = useChartPressState({
		x: 0,
		y: Object.fromEntries(SERIES.map((k) => [k, 0])) as Record<Key, number>,
	});
	const [month, setMonth] = useState<number | null>(null);
	const lineTop = useDerivedValue(() => vec(state.x.position.value, 0));
	const lineBottom = useDerivedValue(() => vec(state.x.position.value, 400));
	// Only crosses to React when the month under the finger changes.
	useAnimatedReaction(
		() => (state.isActive.value ? state.x.value.value : null),
		(current, previous) => {
			// Keeps the last month after release, so a test can read it.
			if (current !== null && current !== previous) {
				scheduleOnRN(setMonth, current);
			}
		},
	);

	return (
		<Card
			title="Stacked area, 9 x 60"
			subtitle={
				month !== null
					? `${isActive ? "Scrubbing" : "Last scrubbed"} month ${month + 1} of 60`
					: "Long-press, then drag to scrub"
			}
		>
			<View style={styles.chart} testID="stacked-chart" accessible>
				<CartesianChart
					data={data}
					xKey="month"
					yKeys={[...SERIES]}
					domain={{ y: [0, maxTotal] }}
					chartPressState={state}
					chartPressConfig={{ pan: { activateAfterLongPress: 250 } }}
				>
					{({ points, chartBounds }) => (
						<>
							<StackedArea
								points={SERIES.map((k) => points[k])}
								y0={chartBounds.bottom}
								curveType="monotoneX"
								colors={SERIES_COLORS}
							/>
							{isActive ? (
								<Line
									p1={lineTop}
									p2={lineBottom}
									color={colors.foreground}
									strokeWidth={1}
								/>
							) : null}
						</>
					)}
				</CartesianChart>
			</View>
		</Card>
	);
}

function WorldMapSpike() {
	const { width: screenWidth } = useWindowDimensions();
	const width = Math.min(screenWidth, 640) - 32 - 26;
	const height = Math.round((width * 500) / 960);

	const { paths, merged } = useMemo(() => {
		const projection = geoEqualEarth().fitExtent(
			[
				[4, 4],
				[width - 4, height - 4],
			],
			{ type: "Sphere" },
		);
		const gen = geoPath(projection);
		const out: SkPath[] = [];
		const all: string[] = [];
		for (const f of worldFeatures) {
			const d = gen(f);
			const p = d ? Skia.Path.MakeFromSVGString(d) : null;
			if (d && p) {
				out.push(p);
				all.push(d);
			}
		}
		// The same geometry as one path: 2 draw calls instead of 2 per country.
		return {
			paths: out,
			merged: Skia.Path.MakeFromSVGString(all.join("")) ?? Skia.Path.Make(),
		};
	}, [width, height]);
	const [mergedMode, setMergedMode] = useState(false);

	const scale = useSharedValue(1);
	const savedScale = useSharedValue(1);
	const tx = useSharedValue(0);
	const ty = useSharedValue(0);
	const savedTx = useSharedValue(0);
	const savedTy = useSharedValue(0);

	const pinch = Gesture.Pinch()
		.onStart(() => {
			savedScale.value = scale.value;
		})
		.onUpdate((e) => {
			scale.value = Math.min(8, Math.max(1, savedScale.value * e.scale));
		});
	const pan = Gesture.Pan()
		.minPointers(1)
		.onStart(() => {
			savedTx.value = tx.value;
			savedTy.value = ty.value;
		})
		.onUpdate((e) => {
			tx.value = savedTx.value + e.translationX;
			ty.value = savedTy.value + e.translationY;
		});
	const doubleTap = Gesture.Tap()
		.numberOfTaps(2)
		.onEnd(() => {
			scale.value = 1;
			tx.value = 0;
			ty.value = 0;
		});
	const gesture = Gesture.Simultaneous(pinch, pan, doubleTap);

	const transform = useDerivedValue(() => [
		{ translateX: tx.value + (width / 2) * (1 - scale.value) },
		{ translateY: ty.value + (height / 2) * (1 - scale.value) },
		{ scale: scale.value },
	]);
	const stroke = useDerivedValue(() => 0.6 / scale.value);

	return (
		<Card
			title={`World map, ${paths.length} country paths`}
			subtitle="Pinch to zoom, drag to pan, double-tap to reset"
		>
			<View style={styles.modes}>
				<Pill
					label="Per country"
					selected={!mergedMode}
					onPress={() => setMergedMode(false)}
				/>
				<Pill
					label="Merged"
					selected={mergedMode}
					onPress={() => setMergedMode(true)}
				/>
			</View>
			<GestureDetector gesture={gesture}>
				<Canvas style={{ width, height }} testID="world-map">
					<Group transform={transform}>
						{mergedMode ? (
							<>
								<Path path={merged} color={palette.heat.empty} />
								<Path
									path={merged}
									style="stroke"
									strokeWidth={stroke}
									color={palette.chart.axis}
								/>
							</>
						) : (
							paths.map((p, i) => (
								<Group key={String(i)}>
									<Path path={p} color={palette.heat.empty} />
									<Path
										path={p}
										style="stroke"
										strokeWidth={stroke}
										color={palette.chart.axis}
									/>
								</Group>
							))
						)}
					</Group>
				</Canvas>
			</GestureDetector>
		</Card>
	);
}

export default function ChartsSpike() {
	const [fps, resetFps] = useFpsMeter();
	if (!__DEV__) return <Redirect href="/music" />;
	return (
		<Screen testID="charts-spike">
			<AppText
				variant="mono"
				tone="muted"
				onPress={resetFps}
				testID="fps-meter"
			>
				{`UI fps avg ${fps.avg}, worst 1s ${fps.worst}, frames>25ms ${fps.slow}/${fps.frames} (tap to reset)`}
			</AppText>
			<StackedAreaSpike />
			<WorldMapSpike />
		</Screen>
	);
}

const styles = StyleSheet.create({
	chart: { height: 240 },
	modes: { flexDirection: "row", gap: 4 },
});
