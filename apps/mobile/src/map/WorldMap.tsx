/**
 * The World Map (docs/MOBILE.md §6.4) drawn with Skia, a port of the web
 * `WorldMap` (apps/web/src/components/charts/WorldMap.tsx): same projection,
 * land / shade / accent colors, dot sizes, heat ramp, blur and land clip.
 *
 * Performance (from the M2 spike): the land is one merged path (two draw
 * calls instead of two per country) built once per app run, and every marker
 * is recorded into one `SkPicture` when the points or the mode change, so a
 * pinch or pan frame replays four draw commands. Pinch, pan and double-tap
 * run on the UI thread; a tap is hit-tested on the JS thread against at most a
 * few thousand places.
 */

import {
	HEAT_RAMP,
	heatIntensities,
	rampColor,
} from "@musalytics/core/lib/heat";
import { SERIES_COLORS } from "@musalytics/core/lib/palette";
import { useMemo, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import {
	useAnimatedReaction,
	useDerivedValue,
	useSharedValue,
} from "react-native-reanimated";
import {
	BlurStyle,
	Canvas,
	Circle,
	ClipOp,
	Group,
	PaintStyle,
	Path,
	Picture,
	Skia,
	type SkPath,
	type SkPicture,
} from "react-native-skia";
import { scheduleOnRN } from "react-native-worklets";
import { AppText } from "@/components/AppText";
import { Icon } from "@/components/Icon";
import { formatCount } from "@/music/format";
import { colors, radius, space } from "@/theme";
import {
	clampView,
	countryShapes,
	dotRadius,
	HEAT_BLUR,
	HEAT_MIN_OPACITY,
	HEAT_MIN_R,
	HEAT_OPACITY_SPAN,
	HEAT_SPAN_R,
	hitTest,
	MAP_H,
	MAP_W,
	type MapView,
	project,
	zoomAt,
} from "./geometry";
import { type MapMode, type MapPoint, playsLine } from "./points";

const ACCENT = SERIES_COLORS[0] ?? "#3987e5";
const LAND = "#26262b";
/** Web `${ACCENT}14`: same hue, low alpha, "has origins" tint. */
const SHADE = "rgba(57, 135, 229, 0.08)";
const STROKE = "#0d0d0d";
const DOUBLE_TAP_STEP = 1.8;

let landPath: SkPath | null = null;
const shapePaths = new Map<string, string>();

/** All countries as one path, built once per app run. */
function land(): SkPath {
	if (!landPath) {
		const all: string[] = [];
		for (const c of countryShapes()) {
			shapePaths.set(c.id, c.d);
			all.push(c.d);
		}
		landPath = Skia.Path.MakeFromSVGString(all.join("")) ?? Skia.Path.Make();
	}
	return landPath;
}

function shadedPath(ids: Set<string>): SkPath {
	land();
	const parts: string[] = [];
	for (const id of ids) {
		const d = shapePaths.get(id);
		if (d) parts.push(d);
	}
	return Skia.Path.MakeFromSVGString(parts.join("")) ?? Skia.Path.Make();
}

interface Placed {
	x: number;
	y: number;
	/** Drawn radius in map units (dot or heat glow). */
	r: number;
	t: number;
	item: MapPoint;
}

function placePoints(points: MapPoint[], mode: MapMode): Placed[] {
	const maxPlays = points.reduce((m, p) => Math.max(m, p.plays), 1);
	const intensities = heatIntensities(
		points.map((p) => (mode === "heat-plays" ? p.plays : p.artists.length)),
	);
	const out: Placed[] = [];
	points.forEach((p, i) => {
		const xy = project(p.lng, p.lat);
		if (!xy) return;
		const t = intensities[i] ?? 0;
		out.push({
			x: xy[0],
			y: xy[1],
			r:
				mode === "dots"
					? dotRadius(p.plays, maxPlays)
					: HEAT_MIN_R + HEAT_SPAN_R * t,
			t,
			item: p,
		});
	});
	return out;
}

/** Every marker recorded once into a picture, in map units. */
function recordMarkers(placed: Placed[], mode: MapMode): SkPicture {
	const recorder = Skia.PictureRecorder();
	const canvas = recorder.beginRecording(Skia.XYWHRect(0, 0, MAP_W, MAP_H));
	if (mode === "dots") {
		const fill = Skia.Paint();
		fill.setColor(Skia.Color(ACCENT));
		fill.setAlphaf(0.85);
		fill.setAntiAlias(true);
		const stroke = Skia.Paint();
		stroke.setColor(Skia.Color(STROKE));
		stroke.setStyle(PaintStyle.Stroke);
		stroke.setStrokeWidth(0.5);
		stroke.setAntiAlias(true);
		// Biggest first, so small places stay visible on top.
		for (let i = placed.length - 1; i >= 0; i--) {
			const p = placed[i] as Placed;
			canvas.drawCircle(p.x, p.y, p.r, fill);
			canvas.drawCircle(p.x, p.y, p.r, stroke);
		}
	} else {
		// Blurred glow per place, clipped to the land so it never bleeds over
		// the ocean (web: feGaussianBlur inside a land clipPath).
		canvas.save();
		canvas.clipPath(land(), ClipOp.Intersect, true);
		const glow = Skia.Paint();
		glow.setAntiAlias(true);
		glow.setMaskFilter(
			Skia.MaskFilter.MakeBlur(BlurStyle.Normal, HEAT_BLUR, true),
		);
		for (const p of placed) {
			glow.setColor(Skia.Color(rampColor(p.t)));
			glow.setAlphaf(HEAT_MIN_OPACITY + HEAT_OPACITY_SPAN * p.t);
			canvas.drawCircle(p.x, p.y, p.r, glow);
		}
		canvas.restore();
	}
	return recorder.finishRecordingAsPicture();
}

export interface WorldMapProps {
	width: number;
	points: MapPoint[];
	shadedIds: Set<string>;
	mode: MapMode;
	/** Ranking not landed yet: bare land with a shimmer, no markers. */
	loading?: boolean;
}

const INITIAL: MapView = { k: 1, x: 0, y: 0 };

export function WorldMap({
	width,
	points,
	shadedIds,
	mode,
	loading = false,
}: WorldMapProps) {
	const height = Math.round((width * MAP_H) / MAP_W);
	const s0 = width / MAP_W;
	const landShape = useMemo(() => land(), []);
	const shaded = useMemo(() => shadedPath(shadedIds), [shadedIds]);
	const placed = useMemo(
		() => (loading ? [] : placePoints(points, mode)),
		[points, mode, loading],
	);
	const markers = useMemo(() => recordMarkers(placed, mode), [placed, mode]);
	const [selected, setSelected] = useState<Placed | null>(null);
	const [zoomed, setZoomed] = useState(false);
	const [tipView, setTipView] = useState<MapView>(INITIAL);

	const view = useSharedValue<MapView>(INITIAL);
	const saved = useSharedValue<MapView>(INITIAL);
	const focal = useSharedValue({ x: 0, y: 0 });

	useAnimatedReaction(
		() => view.value.k > 1.001,
		(now, prev) => {
			if (now !== prev) scheduleOnRN(setZoomed, now);
		},
	);

	const clearSelection = () => setSelected(null);
	const onTap = (mx: number, my: number, v: MapView) => {
		// A finger-sized target: 22pt on screen, whatever the zoom.
		const hit = hitTest(placed, mx, my, 22 / (s0 * v.k));
		setSelected(hit ? (placed.find((p) => p.item === hit) ?? null) : null);
		setTipView(v);
	};

	const pinch = Gesture.Pinch()
		.onStart((e) => {
			saved.value = view.value;
			focal.value = { x: e.focalX / s0, y: e.focalY / s0 };
			scheduleOnRN(clearSelection);
		})
		.onUpdate((e) => {
			view.value = zoomAt(saved.value, focal.value.x, focal.value.y, e.scale);
		});
	// At k = 1 the map cannot move, so a one-finger drag scrolls the page;
	// once zoomed in, it pans the map.
	const pan = Gesture.Pan()
		.enabled(zoomed)
		.maxPointers(1)
		.onStart(() => {
			saved.value = view.value;
			scheduleOnRN(clearSelection);
		})
		.onUpdate((e) => {
			view.value = clampView(
				saved.value.k,
				saved.value.x + e.translationX / s0,
				saved.value.y + e.translationY / s0,
			);
		});
	const doubleTap = Gesture.Tap()
		.numberOfTaps(2)
		.onEnd((e) => {
			view.value = zoomAt(view.value, e.x / s0, e.y / s0, DOUBLE_TAP_STEP);
			scheduleOnRN(clearSelection);
		});
	const tap = Gesture.Tap().onEnd((e) => {
		const v = view.value;
		scheduleOnRN(onTap, (e.x / s0 - v.x) / v.k, (e.y / s0 - v.y) / v.k, v);
	});
	const gesture = Gesture.Simultaneous(
		pinch,
		pan,
		Gesture.Exclusive(doubleTap, tap),
	);

	const transform = useDerivedValue(() => [
		{ scale: s0 },
		{ translateX: view.value.x },
		{ translateY: view.value.y },
		{ scale: view.value.k },
	]);
	const borderWidth = useDerivedValue(() => 0.7 / (s0 * view.value.k));
	const ringWidth = useDerivedValue(() => 2 / (s0 * view.value.k));

	const reset = () => {
		view.value = INITIAL;
		setSelected(null);
	};

	const tip = selected ? tipPosition(selected, tipView, s0, width) : null;

	return (
		<View style={{ width, height }}>
			<GestureDetector gesture={gesture}>
				<Canvas
					style={{ width, height }}
					testID="world-map"
					accessibilityRole="image"
					accessibilityLabel={
						loading
							? "World map of artist origins, loading"
							: `World map, ${points.length} places`
					}
				>
					<Group transform={transform}>
						<Path path={landShape} color={LAND} />
						{mode === "dots" && !loading ? (
							<Path path={shaded} color={SHADE} />
						) : null}
						<Path
							path={landShape}
							style="stroke"
							strokeWidth={borderWidth}
							color={STROKE}
						/>
						<Picture picture={markers} />
						{selected ? (
							<Circle
								cx={selected.x}
								cy={selected.y}
								r={mode === "dots" ? selected.r + 3 : 6}
								style="stroke"
								strokeWidth={ringWidth}
								color={colors.foreground}
							/>
						) : null}
					</Group>
				</Canvas>
			</GestureDetector>
			{loading ? <View pointerEvents="none" style={styles.shimmer} /> : null}
			{zoomed ? (
				<Pressable
					onPress={reset}
					accessibilityRole="button"
					accessibilityLabel="Reset zoom"
					testID="map-reset"
					style={styles.reset}
					hitSlop={8}
				>
					<Icon
						ios="arrow.counterclockwise"
						android="restart_alt"
						size={16}
						color={colors.primary}
					/>
				</Pressable>
			) : null}
			{tip && selected ? (
				<View
					pointerEvents="none"
					style={[styles.tip, { left: tip.left, top: tip.top }]}
					testID="map-place-card"
				>
					<AppText variant="label" style={styles.tipTitle}>
						{selected.item.place}
					</AppText>
					<AppText variant="caption" tone="muted">
						{playsLine(selected.item)}
					</AppText>
					<AppText variant="caption" tone="muted" numberOfLines={3}>
						{artistsLine(selected.item)}
					</AppText>
				</View>
			) : null}
		</View>
	);
}

const TIP_W = 180;

function tipPosition(p: Placed, v: MapView, s0: number, width: number) {
	const sx = s0 * (v.x + v.k * p.x);
	const sy = s0 * (v.y + v.k * p.y);
	return {
		left: Math.max(4, Math.min(width - TIP_W - 4, sx + 12)),
		top: Math.max(4, sy - 48),
	};
}

export function artistsLine(p: MapPoint): string {
	const names = p.artists.slice(0, 6).map((a) => a.name);
	const hidden = p.artists.length - names.length;
	return hidden > 0
		? `${names.join(", ")} +${formatCount(hidden)} more`
		: names.join(", ");
}

export function MapLegend({ mode, placed }: { mode: MapMode; placed: number }) {
	return (
		<View style={styles.legend}>
			{mode === "dots" ? (
				<>
					<View style={styles.legendItem}>
						<View style={[styles.swatchDot, { backgroundColor: ACCENT }]} />
						<AppText variant="caption" tone="muted">
							bubble area ∝ all-time plays
						</AppText>
					</View>
					<View style={styles.legendItem}>
						<View style={[styles.swatch, { backgroundColor: SHADE }]} />
						<AppText variant="caption" tone="muted">
							country has origins
						</AppText>
					</View>
				</>
			) : (
				<View style={styles.legendItem}>
					<View style={styles.ramp}>
						{HEAT_RAMP.map((c) => (
							<View key={c} style={[styles.rampStep, { backgroundColor: c }]} />
						))}
					</View>
					<AppText variant="caption" tone="muted">
						{mode === "heat-plays"
							? "few to many all-time plays"
							: "few to many artists"}
					</AppText>
				</View>
			)}
			<AppText variant="caption" tone="muted">
				{`${formatCount(placed)} place${placed === 1 ? "" : "s"} shown · pinch to zoom, double-tap to zoom in, tap a place`}
			</AppText>
		</View>
	);
}

const styles = StyleSheet.create({
	shimmer: {
		...StyleSheet.absoluteFill,
		backgroundColor: "rgba(38, 38, 38, 0.35)",
	},
	reset: {
		position: "absolute",
		right: 4,
		bottom: 4,
		width: 32,
		height: 32,
		borderRadius: 16,
		alignItems: "center",
		justifyContent: "center",
		backgroundColor: colors.card,
		borderWidth: StyleSheet.hairlineWidth * 2,
		borderColor: colors.border,
	},
	tip: {
		position: "absolute",
		width: TIP_W,
		padding: space.sm,
		gap: 2,
		borderRadius: radius.control,
		backgroundColor: colors.card,
		borderWidth: StyleSheet.hairlineWidth * 2,
		borderColor: colors.border,
	},
	tipTitle: { color: colors.foreground },
	legend: { gap: space.xs },
	legendItem: { flexDirection: "row", alignItems: "center", gap: space.xs },
	swatchDot: { width: 10, height: 10, borderRadius: 5, opacity: 0.85 },
	swatch: {
		width: 12,
		height: 12,
		borderRadius: 2,
		borderWidth: StyleSheet.hairlineWidth,
		borderColor: colors.border,
	},
	ramp: { flexDirection: "row", width: 64, height: 10 },
	rampStep: { flex: 1 },
});
