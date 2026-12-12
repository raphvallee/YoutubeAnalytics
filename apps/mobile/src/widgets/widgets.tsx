// biome-ignore-all lint/suspicious/noArrayIndexKey: widget rows and grid cells are positional (rank, week, weekday) and never reorder within one render.

/**
 * Home-screen widgets, Android (docs/MOBILE.md §6.8): Jetpack Glance through
 * `expo-widgets` (`enableAndroid`). The iOS versions are in `widgets.ios.tsx`.
 *
 * Each `'widget'` function is turned into a string at build time and run
 * later by the widget host's own JS runtime, with the stored props. So a
 * widget function may not use anything declared outside it (no imports
 * other than the components, no module constants, no helpers): colors and
 * every word come in through props (`./payloads.ts`), and the helpers are
 * declared inside. Only the components and modifiers the Glance renderer
 * supports are used (Box, Column, Row, Text, Spacer; background, size,
 * padding, fillMax*, cornerRadius, openURL).
 *
 * Android has no widget timelines, so "On this day" carries its 14 days and
 * picks today's entry when it renders; the widget re-renders on the hourly
 * `updatePeriodMillis` that `plugins/withWidgetUpdatePeriod.ts` sets, so the
 * entry changes after midnight without the app running.
 */

import { Box, Column, Row, Spacer, Text } from "@expo/ui/jetpack-compose";
import {
	background,
	cornerRadius,
	fillMaxSize,
	fillMaxWidth,
	height,
	openURL,
	padding,
	paddingAll,
	size,
	width,
} from "@expo/ui/jetpack-compose/modifiers";
import { createWidget } from "expo-widgets";
import {
	type CalendarWidgetData,
	EMPTY_CALENDAR,
	EMPTY_ON_THIS_DAY,
	EMPTY_TOP_ARTISTS,
	type OnThisDayWidgetData,
	type TopArtistsWidgetData,
} from "./payloads";

const OnThisDay = (props: OnThisDayWidgetData) => {
	"widget";
	const t = props.theme;
	const pad = (n: number) => (n < 10 ? `0${n}` : `${n}`);
	const d = new Date();
	const key = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
	const day = props.days.find((entry) => entry.date === key) ?? null;
	const message = props.empty
		? "Import your Takeout history to see what you played on this day."
		: day === null
			? "Open Musalytics to refresh this widget."
			: "No music on this day in earlier years.";
	const body =
		day === null || day.lines.length === 0 ? (
			<Text color={t.muted} style={{ fontSize: 13 }}>
				{message}
			</Text>
		) : (
			<Column modifiers={[fillMaxWidth()]}>
				{day.lines.map((line, i) => (
					<Row
						key={`l${i}`}
						verticalAlignment="center"
						modifiers={[fillMaxWidth(), padding(0, 3, 0, 3)]}
					>
						<Text
							color={t.muted}
							maxLines={1}
							style={{ fontSize: 12 }}
							modifiers={[width(38)]}
						>
							{`${line.year}`}
						</Text>
						<Column modifiers={[fillMaxWidth()]}>
							<Text
								color={t.foreground}
								maxLines={1}
								style={{
									fontSize: 13,
									fontWeight: i === 0 ? "bold" : "normal",
								}}
							>
								{line.text}
							</Text>
							<Text color={t.muted} maxLines={1} style={{ fontSize: 11 }}>
								{line.plays}
							</Text>
						</Column>
					</Row>
				))}
			</Column>
		);
	const title = day === null ? "On this day" : `On this day, ${day.label}`;
	return (
		<Column
			modifiers={[
				fillMaxSize(),
				background(t.background),
				cornerRadius(20),
				paddingAll(14),
				openURL("musalytics://on-this-day"),
			]}
		>
			<Text color={t.muted} maxLines={1} style={{ fontSize: 12 }}>
				{title}
			</Text>
			<Spacer modifiers={[height(6)]} />
			<Box modifiers={[fillMaxWidth()]}>{body}</Box>
			<Spacer modifiers={[height(6)]} />
			{props.empty ? null : (
				<Text color={t.faint} maxLines={1} style={{ fontSize: 10 }}>
					{`Data until ${props.dataUntil}`}
				</Text>
			)}
		</Column>
	);
};

const TopArtists = (props: TopArtistsWidgetData) => {
	"widget";
	const t = props.theme;
	const barMax = 120;
	return (
		<Column
			modifiers={[
				fillMaxSize(),
				background(t.background),
				cornerRadius(20),
				paddingAll(14),
				openURL("musalytics://music"),
			]}
		>
			<Text color={t.muted} maxLines={1} style={{ fontSize: 12 }}>
				{props.title}
			</Text>
			<Spacer modifiers={[height(8)]} />
			{props.empty || props.rows.length === 0 ? (
				<Text color={t.muted} style={{ fontSize: 13 }}>
					{props.empty
						? "Import your Takeout history to see your top artists."
						: "No music plays in this year."}
				</Text>
			) : (
				<Column modifiers={[fillMaxWidth()]}>
					{props.rows.map((row, i) => (
						<Row
							key={`r${i}`}
							verticalAlignment="center"
							modifiers={[fillMaxWidth(), padding(0, 3, 0, 3)]}
						>
							<Text
								color={t.foreground}
								maxLines={1}
								style={{ fontSize: 12 }}
								modifiers={[width(104)]}
							>
								{row.name}
							</Text>
							<Box modifiers={[width(barMax + 8)]}>
								<Box
									modifiers={[
										size(Math.max(4, Math.round(row.share * barMax)), 6),
										background(t.series[i % t.series.length] ?? t.foreground),
										cornerRadius(3),
									]}
								/>
							</Box>
							<Text color={t.muted} maxLines={1} style={{ fontSize: 11 }}>
								{row.plays}
							</Text>
						</Row>
					))}
				</Column>
			)}
			<Spacer modifiers={[height(6)]} />
			{props.empty ? null : (
				<Text color={t.faint} maxLines={1} style={{ fontSize: 10 }}>
					{`Data until ${props.dataUntil}`}
				</Text>
			)}
		</Column>
	);
};

const Calendar = (props: CalendarWidgetData) => {
	"widget";
	const t = props.theme;
	const cell = 10;
	const gap = 2;
	const color = (level: number) =>
		level <= 0
			? t.heatEmpty
			: (t.heat[Math.min(level, t.heat.length) - 1] ?? t.heatEmpty);
	// Weeks as columns, Monday on top, like the app's calendar. A cell
	// before the 1st or after the last day is a transparent spacer.
	const weeks = (offset: number, levels: number[]) => {
		const out = [];
		const total = offset + levels.length;
		for (let w = 0; w * 7 < total; w++) {
			const days = [];
			for (let r = 0; r < 7; r++) {
				const i = w * 7 + r - offset;
				days.push(i >= 0 && i < levels.length ? (levels[i] ?? 0) : -1);
			}
			out.push(days);
		}
		return out;
	};
	return (
		<Column
			modifiers={[
				fillMaxSize(),
				background(t.background),
				cornerRadius(20),
				paddingAll(14),
				openURL("musalytics://music"),
			]}
		>
			<Text color={t.muted} maxLines={1} style={{ fontSize: 12 }}>
				{props.title}
			</Text>
			<Spacer modifiers={[height(10)]} />
			{props.empty ? (
				<Text color={t.muted} style={{ fontSize: 13 }}>
					Import your Takeout history to see your listening calendar.
				</Text>
			) : (
				<Row>
					{props.months.map((month, m) => (
						<Column key={`m${m}`} modifiers={[padding(0, 0, 10, 0)]}>
							<Text color={t.muted} maxLines={1} style={{ fontSize: 11 }}>
								{month.label}
							</Text>
							<Spacer modifiers={[height(4)]} />
							<Row>
								{weeks(month.offset, month.levels).map((week, w) => (
									<Column key={`w${w}`} modifiers={[padding(0, 0, gap, 0)]}>
										{week.map((level, r) => (
											<Box key={`d${r}`} modifiers={[padding(0, 0, 0, gap)]}>
												<Box
													modifiers={[
														size(cell, cell),
														background(level < 0 ? t.background : color(level)),
														cornerRadius(2),
													]}
												/>
											</Box>
										))}
									</Column>
								))}
							</Row>
						</Column>
					))}
				</Row>
			)}
			<Spacer modifiers={[height(8)]} />
			{props.empty ? null : (
				<Text color={t.faint} maxLines={1} style={{ fontSize: 10 }}>
					{`Data until ${props.dataUntil}`}
				</Text>
			)}
		</Column>
	);
};

export const OnThisDayWidget = createWidget(
	"OnThisDay",
	OnThisDay,
	EMPTY_ON_THIS_DAY,
);
export const TopArtistsWidget = createWidget(
	"TopArtists",
	TopArtists,
	EMPTY_TOP_ARTISTS,
);
export const CalendarWidget = createWidget(
	"ListeningCalendar",
	Calendar,
	EMPTY_CALENDAR,
);
