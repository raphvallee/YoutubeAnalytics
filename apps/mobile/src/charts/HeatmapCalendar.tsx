/**
 * Watch-time calendar (web `HeatmapCalendar`, §4 "Watch-time calendar"):
 * GitHub-style month blocks, Mon-first, the heat ramp from the tokens. It
 * scrolls sideways and opens on the newest month; tapping a day shows its
 * count, where the website shows it on hover. Cells the range excludes stay
 * blank and do not answer taps, as on web.
 *
 * One Skia canvas per 12 months, and inside it one path per heat level, so an
 * all-time calendar draws a handful of paths instead of thousands of nodes.
 */

import type { Calendar, HeatCell } from "@musalytics/core/analytics/heatmap";
import {
	type ComponentRef,
	memo,
	useEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import {
	type GestureResponderEvent,
	Pressable,
	ScrollView,
	StyleSheet,
	View,
} from "react-native";
import { Canvas, Path, Skia, type SkPath } from "react-native-skia";

import { AppText } from "@/components/AppText";
import { colors, fonts, palette, space } from "@/theme";
import { calendarSummary, dayTip } from "@/videos/format";

import {
	CALENDAR_HEIGHT,
	type CalendarLayout,
	CELL,
	cellAt,
	cellOrigin,
	chunkBlocks,
	GAP,
	LABEL_HEIGHT,
	layoutCalendar,
	type MonthBlock,
} from "./calendarLayout";

const WEEKDAY_LABELS = ["Mon", "", "Wed", "", "Fri", "", "Sun"] as const;
const LABEL_WIDTH = 30;
const TIP_WIDTH = 150;
const TIP_HEIGHT = 26;
const RADIUS = 2;

interface Chunk {
	x: number;
	width: number;
	blocks: MonthBlock[];
	/** Index 0 = empty days, 1-4 = heat levels. */
	paths: SkPath[];
}

function buildChunks(layout: CalendarLayout): Chunk[] {
	return chunkBlocks(layout.blocks).map((blocks) => {
		const first = blocks[0];
		const last = blocks[blocks.length - 1];
		const x = first?.x ?? 0;
		const width = last ? last.x + last.width - x : 0;
		const builders = [0, 1, 2, 3, 4].map(() => Skia.PathBuilder.Make());
		for (const block of blocks) {
			block.month.days.forEach((cell, i) => {
				// Blank outside the range: padding for the grid, not "no plays".
				if (!cell.inRange) return;
				const o = cellOrigin(block.month, i);
				builders[cell.level]?.addRRect(
					Skia.RRectXY(
						Skia.XYWHRect(block.x - x + o.x, LABEL_HEIGHT + o.y, CELL, CELL),
						RADIUS,
						RADIUS,
					),
				);
			});
		}
		return { x, width, blocks, paths: builders.map((b) => b.detach()) };
	});
}

const LEVEL_COLORS = [palette.heat.empty, ...palette.heat.levels];

export const HeatmapCalendar = memo(function HeatmapCalendar({
	calendar,
	testID,
}: {
	calendar: Calendar;
	testID?: string;
}) {
	const layout = useMemo(() => layoutCalendar(calendar.months), [calendar]);
	const chunks = useMemo(() => buildChunks(layout), [layout]);
	const [selected, setSelected] = useState<{
		cell: HeatCell;
		x: number;
		y: number;
	} | null>(null);
	const scroller = useRef<ComponentRef<typeof ScrollView>>(null);
	const viewport = useRef(0);
	// Newest month first: scroll to the end. Computed, not `scrollToEnd`: an
	// Android ScrollView keeps a stale offset when the content shrinks below
	// it (a long range, then a short one) and would show blank space.
	const showNewest = (contentWidth: number) => {
		scroller.current?.scrollTo({
			x: Math.max(0, contentWidth - viewport.current),
			animated: false,
		});
	};

	// A new range is a new calendar: drop a selection that may not exist in it.
	// oxlint-disable-next-line react/exhaustive-deps -- reset on calendar change
	useEffect(() => setSelected(null), [calendar]);

	if (calendar.months.length === 0) {
		return (
			<AppText tone="muted" style={styles.empty}>
				No streams in range.
			</AppText>
		);
	}

	const onPress = (chunk: Chunk) => (e: GestureResponderEvent) => {
		const x = chunk.x + e.nativeEvent.locationX;
		const y = e.nativeEvent.locationY - LABEL_HEIGHT;
		const cell = cellAt(layout, x, y);
		if (!cell) {
			setSelected(null);
			return;
		}
		const block = layout.blocks.find((b) => b.month.days.includes(cell));
		if (!block) return;
		const o = cellOrigin(block.month, block.month.days.indexOf(cell));
		setSelected({ cell, x: block.x + o.x, y: LABEL_HEIGHT + o.y });
	};

	const tipBelow =
		selected !== null && selected.y < LABEL_HEIGHT + 2 * (CELL + GAP);
	const tipLeft =
		selected === null
			? 0
			: Math.max(
					0,
					Math.min(
						selected.x + CELL / 2 - TIP_WIDTH / 2,
						layout.width - TIP_WIDTH,
					),
				);

	return (
		<View style={styles.wrap} testID={testID}>
			<View
				style={styles.row}
				accessible
				accessibilityRole="image"
				accessibilityLabel={calendarSummary(calendar)}
				accessibilityHint="Tap a day to see its count"
			>
				<View style={styles.weekdays} pointerEvents="none">
					{WEEKDAY_LABELS.map((label, i) => (
						<AppText
							// oxlint-disable-next-line react/no-array-index-key -- fixed 7 rows
							key={i}
							variant="caption"
							style={styles.weekday}
						>
							{label}
						</AppText>
					))}
				</View>
				<ScrollView
					ref={scroller}
					horizontal
					showsHorizontalScrollIndicator={false}
					onLayout={(e) => {
						viewport.current = e.nativeEvent.layout.width;
						showNewest(layout.width);
					}}
					onContentSizeChange={(w) => showNewest(w)}
					testID={testID ? `${testID}-scroll` : undefined}
				>
					<View style={{ width: layout.width, height: CALENDAR_HEIGHT }}>
						{chunks.map((chunk, index) => (
							<Pressable
								// By position, not by first month: a new range then reuses
								// the native canvases instead of creating new GPU surfaces,
								// which cost hundreds of ms each on the emulator (§13).
								// oxlint-disable-next-line react/no-array-index-key -- canvas reuse
								key={index}
								onPress={onPress(chunk)}
								style={[styles.chunk, { left: chunk.x, width: chunk.width }]}
							>
								<View pointerEvents="none" style={StyleSheet.absoluteFill}>
									<Canvas style={StyleSheet.absoluteFill}>
										{chunk.paths.map((path, level) => (
											<Path
												// oxlint-disable-next-line react/no-array-index-key -- one path per heat level
												key={level}
												path={path}
												color={LEVEL_COLORS[level]}
											/>
										))}
									</Canvas>
									{chunk.blocks.map((b) => (
										<AppText
											key={b.month.key}
											variant="caption"
											numberOfLines={1}
											style={[styles.month, { left: b.x - chunk.x }]}
										>
											{b.month.label}
										</AppText>
									))}
								</View>
							</Pressable>
						))}
						{selected ? (
							<>
								<View
									pointerEvents="none"
									style={[
										styles.selected,
										{ left: selected.x - 1.5, top: selected.y - 1.5 },
									]}
								/>
								<View
									pointerEvents="none"
									accessibilityLiveRegion="polite"
									style={[
										styles.tip,
										{
											left: tipLeft,
											top: tipBelow
												? selected.y + CELL + 4
												: selected.y - TIP_HEIGHT - 4,
										},
									]}
									testID={testID ? `${testID}-tip` : undefined}
								>
									<AppText
										variant="caption"
										numberOfLines={1}
										style={styles.tipText}
									>
										{dayTip(selected.cell)}
									</AppText>
								</View>
							</>
						) : null}
					</View>
				</ScrollView>
			</View>
			<View style={styles.legend}>
				<AppText variant="caption" tone="muted">
					Less
				</AppText>
				{LEVEL_COLORS.map((color) => (
					<View
						key={color}
						style={[styles.swatch, { backgroundColor: color }]}
					/>
				))}
				<AppText variant="caption" tone="muted">
					More
				</AppText>
			</View>
		</View>
	);
});

const styles = StyleSheet.create({
	wrap: { gap: space.sm },
	row: { flexDirection: "row" },
	weekdays: { width: LABEL_WIDTH, paddingTop: LABEL_HEIGHT },
	weekday: {
		height: CELL + GAP,
		fontSize: 9,
		lineHeight: CELL,
		color: palette.chart.tick,
	},
	chunk: { position: "absolute", top: 0, height: CALENDAR_HEIGHT },
	month: {
		position: "absolute",
		top: 0,
		width: 40,
		fontSize: 10,
		lineHeight: 14,
		color: palette.chart.tick,
	},
	selected: {
		position: "absolute",
		width: CELL + 3,
		height: CELL + 3,
		borderRadius: RADIUS + 1,
		borderWidth: 1.5,
		borderColor: colors.foreground,
	},
	tip: {
		position: "absolute",
		width: TIP_WIDTH,
		height: TIP_HEIGHT,
		justifyContent: "center",
		alignItems: "center",
		backgroundColor: colors.popover,
		borderColor: colors.border,
		borderWidth: StyleSheet.hairlineWidth * 2,
		borderRadius: 7,
	},
	tipText: { fontFamily: fonts.medium, color: colors.foreground },
	legend: {
		flexDirection: "row",
		alignItems: "center",
		justifyContent: "flex-end",
		gap: 5,
	},
	swatch: { width: CELL - 2, height: CELL - 2, borderRadius: RADIUS },
	empty: { paddingVertical: space.xl, textAlign: "center" },
});
