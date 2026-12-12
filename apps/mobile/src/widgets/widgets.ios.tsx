// biome-ignore-all lint/suspicious/noArrayIndexKey: widget rows and grid cells are positional (rank, week, weekday) and never reorder within one render.

/**
 * Home-screen and Lock Screen widgets, iOS (docs/MOBILE.md §6.8): SwiftUI
 * through `expo-widgets`. Same props and rules as the Android file
 * (`widgets.tsx`): a widget function may only use its props, its
 * environment and the components, never module-level code.
 *
 * "On this day" gets a timeline with one entry per local midnight
 * (`payloads.ts`), so WidgetKit swaps the day without the app running; the
 * widget shows the day that matches its entry date. Untested until M11.
 */

import {
	HStack,
	RoundedRectangle,
	Spacer,
	Text,
	VStack,
} from "@expo/ui/swift-ui";
import {
	containerBackground,
	font,
	foregroundStyle,
	frame,
	lineLimit,
	widgetURL,
} from "@expo/ui/swift-ui/modifiers";
import { createWidget, type WidgetEnvironment } from "expo-widgets";
import {
	type CalendarWidgetData,
	EMPTY_CALENDAR,
	EMPTY_ON_THIS_DAY,
	EMPTY_TOP_ARTISTS,
	type OnThisDayWidgetData,
	type TopArtistsWidgetData,
} from "./payloads";

const OnThisDay = (props: OnThisDayWidgetData, env: WidgetEnvironment) => {
	"widget";
	const t = props.theme;
	const pad = (n: number) => (n < 10 ? `0${n}` : `${n}`);
	const d = env.date ? new Date(env.date) : new Date();
	const key = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
	const day = props.days.find((entry) => entry.date === key) ?? null;
	const first = day === null ? null : (day.lines[0] ?? null);
	const message = props.empty
		? "Import your Takeout history to see what you played on this day."
		: day === null
			? "Open Musalytics to refresh this widget."
			: "No music on this day in earlier years.";

	if (env.widgetFamily === "accessoryRectangular") {
		return (
			<VStack
				alignment="leading"
				spacing={1}
				modifiers={[
					containerBackground(t.background, "widget"),
					widgetURL("musalytics://on-this-day"),
				]}
			>
				<Text modifiers={[font({ size: 12, weight: "semibold" })]}>
					{day === null ? "On this day" : `On this day, ${day.label}`}
				</Text>
				<Text modifiers={[font({ size: 12 }), lineLimit(1)]}>
					{first === null ? message : `${first.year} · ${first.text}`}
				</Text>
				{first === null ? null : (
					<Text modifiers={[font({ size: 11 }), lineLimit(1)]}>
						{first.plays}
					</Text>
				)}
			</VStack>
		);
	}

	const small = env.widgetFamily === "systemSmall";
	const lines = day === null ? [] : day.lines.slice(0, small ? 1 : 3);
	return (
		<VStack
			alignment="leading"
			spacing={6}
			modifiers={[
				containerBackground(t.background, "widget"),
				widgetURL("musalytics://on-this-day"),
			]}
		>
			<Text
				modifiers={[
					font({ size: 12, weight: "medium" }),
					foregroundStyle(t.muted),
				]}
			>
				On this day
			</Text>
			<Text
				modifiers={[
					font({ size: 20, weight: "semibold" }),
					foregroundStyle(t.foreground),
				]}
			>
				{day === null ? "" : day.label}
			</Text>
			{lines.length === 0 ? (
				<Text modifiers={[font({ size: 12 }), foregroundStyle(t.muted)]}>
					{message}
				</Text>
			) : (
				<VStack alignment="leading" spacing={4}>
					{lines.map((line, i) => (
						<HStack key={`l${i}`} spacing={6}>
							<Text
								modifiers={[
									font({ size: 12 }),
									foregroundStyle(t.foreground),
									lineLimit(small ? 2 : 1),
								]}
							>
								{`${line.year} · ${line.text}`}
							</Text>
							<Spacer />
							<Text
								modifiers={[
									font({ size: 11, design: "monospaced" }),
									foregroundStyle(t.muted),
								]}
							>
								{line.plays}
							</Text>
						</HStack>
					))}
				</VStack>
			)}
			<Spacer />
			{props.empty ? null : (
				<Text modifiers={[font({ size: 10 }), foregroundStyle(t.faint)]}>
					{`Data until ${props.dataUntil}`}
				</Text>
			)}
		</VStack>
	);
};

const TopArtists = (props: TopArtistsWidgetData, env: WidgetEnvironment) => {
	"widget";
	const t = props.theme;
	const rows = props.rows.slice(0, env.widgetFamily === "systemLarge" ? 5 : 4);
	const barMax = env.widgetFamily === "systemLarge" ? 150 : 110;
	return (
		<VStack
			alignment="leading"
			spacing={6}
			modifiers={[
				containerBackground(t.background, "widget"),
				widgetURL("musalytics://music"),
			]}
		>
			<Text
				modifiers={[
					font({ size: 12, weight: "medium" }),
					foregroundStyle(t.muted),
				]}
			>
				{props.title}
			</Text>
			{rows.length === 0 ? (
				<Text modifiers={[font({ size: 12 }), foregroundStyle(t.muted)]}>
					{props.empty
						? "Import your Takeout history to see your top artists."
						: "No music plays in this year."}
				</Text>
			) : (
				<VStack alignment="leading" spacing={6}>
					{rows.map((row, i) => (
						<HStack key={`r${i}`} spacing={6}>
							<Text
								modifiers={[
									font({ size: 12 }),
									foregroundStyle(t.foreground),
									lineLimit(1),
									frame({ width: 96, alignment: "leading" }),
								]}
							>
								{row.name}
							</Text>
							<RoundedRectangle
								cornerRadius={3}
								modifiers={[
									foregroundStyle(
										t.series[i % t.series.length] ?? t.foreground,
									),
									frame({
										width: Math.max(4, Math.round(row.share * barMax)),
										height: 6,
									}),
								]}
							/>
							<Spacer />
							<Text
								modifiers={[
									font({ size: 11, design: "monospaced" }),
									foregroundStyle(t.muted),
								]}
							>
								{row.plays}
							</Text>
						</HStack>
					))}
				</VStack>
			)}
			<Spacer />
			{props.empty ? null : (
				<Text modifiers={[font({ size: 10 }), foregroundStyle(t.faint)]}>
					{`Data until ${props.dataUntil}`}
				</Text>
			)}
		</VStack>
	);
};

const Calendar = (props: CalendarWidgetData) => {
	"widget";
	const t = props.theme;
	const cell = 11;
	const gap = 2;
	const color = (level: number) =>
		level <= 0
			? t.heatEmpty
			: (t.heat[Math.min(level, t.heat.length) - 1] ?? t.heatEmpty);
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
		<VStack
			alignment="leading"
			spacing={8}
			modifiers={[
				containerBackground(t.background, "widget"),
				widgetURL("musalytics://music"),
			]}
		>
			<Text
				modifiers={[
					font({ size: 12, weight: "medium" }),
					foregroundStyle(t.muted),
				]}
			>
				{props.title}
			</Text>
			{props.empty ? (
				<Text modifiers={[font({ size: 12 }), foregroundStyle(t.muted)]}>
					Import your Takeout history to see your listening calendar.
				</Text>
			) : (
				<HStack alignment="top" spacing={10}>
					{props.months.map((month, m) => (
						<VStack key={`m${m}`} alignment="leading" spacing={4}>
							<Text modifiers={[font({ size: 11 }), foregroundStyle(t.muted)]}>
								{month.label}
							</Text>
							<HStack alignment="top" spacing={gap}>
								{weeks(month.offset, month.levels).map((week, w) => (
									<VStack key={`w${w}`} spacing={gap}>
										{week.map((level, r) => (
											<RoundedRectangle
												key={`d${r}`}
												cornerRadius={2}
												modifiers={[
													foregroundStyle(
														level < 0 ? t.background : color(level),
													),
													frame({ width: cell, height: cell }),
												]}
											/>
										))}
									</VStack>
								))}
							</HStack>
						</VStack>
					))}
				</HStack>
			)}
			<Spacer />
			{props.empty ? null : (
				<Text modifiers={[font({ size: 10 }), foregroundStyle(t.faint)]}>
					{`Data until ${props.dataUntil}`}
				</Text>
			)}
		</VStack>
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
