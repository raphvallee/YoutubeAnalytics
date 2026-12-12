import type { Calendar, HeatCell } from "@musalytics/core/analytics/heatmap";
import { calendarLabel } from "@musalytics/core/lib/chartLabels";
import { format } from "date-fns";
import { memo, useMemo, useState } from "react";

/**
 * Watch-time heatmap calendar (Phase 6): GitHub-style month columns, Mon-first.
 * Sequential blue ramp (dataviz reference), bright = more; ordinal steps
 * validated on the dark surface (2.15:1 light end). Levels are quartiles of
 * the active days, so the ramp stays meaningful at any dataset scale.
 *
 * Range-scoped, like every other chart on the page: the caller passes the
 * active window and cells outside it render blank instead of as "no plays".
 */

// Steps 600 / 500 / 350 / 250 of the reference blue ramp (dark surface).
const LEVEL_COLORS = ["#184f95", "#256abf", "#5598e7", "#86b6ef"] as const;
const EMPTY_COLOR = "#232322";
const CELL = 11;
const GAP = 3;

const WEEKDAY_LABELS = [
	{ key: "mon", label: "Mon" },
	{ key: "tue", label: "" },
	{ key: "wed", label: "Wed" },
	{ key: "thu", label: "" },
	{ key: "fri", label: "Fri" },
	{ key: "sat", label: "" },
	{ key: "sun", label: "Sun" },
] as const;

const PAD_KEYS = ["p0", "p1", "p2", "p3", "p4", "p5"] as const;

/**
 * Takes a pre-built {@link Calendar} rather than the raw records: since Phase 9
 * the day-counting pass over 120k+ rows happens in the analytics worker, and
 * shipping the rows to this component just to re-derive it would put the cost
 * straight back on the thread that has to paint.
 */
export const HeatmapCalendar = memo(function HeatmapCalendar({
	calendar,
}: {
	calendar: Calendar;
}) {
	const cellsByDay = useMemo(
		() =>
			new Map(
				calendar.months
					.flatMap((m) => m.days)
					// Out-of-range cells are not hoverable: there is no count behind them.
					.filter((c) => c.inRange)
					.map((c) => [c.day, c]),
			),
		[calendar],
	);
	const [hover, setHover] = useState<HeatCell | null>(null);

	return (
		<div className="flex h-full flex-col">
			{calendar.months.length === 0 ? (
				<p className="py-8 text-center text-sm text-muted-foreground">
					No streams in range.
				</p>
			) : (
				// oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- hover is a decorative layer; the chart exposes role=img with a full text summary
				<div
					className="relative flex min-h-0 flex-1 items-start gap-2 overflow-x-auto pb-1"
					role="img"
					aria-label={calendarLabel(calendar, (n) => n.toLocaleString())}
					onMouseLeave={() => setHover(null)}
					// oxlint-disable-next-line jsx-a11y/mouse-events-have-key-events -- see above
					onMouseOver={(e) => {
						const day = (e.target as HTMLElement).dataset?.day;
						setHover(
							day !== undefined ? (cellsByDay.get(Number(day)) ?? null) : null,
						);
					}}
				>
					<div
						className="sticky left-0 shrink-0 bg-background pt-[18px]"
						style={{ width: 30 }}
						aria-hidden="true"
					>
						{WEEKDAY_LABELS.map(({ key, label }) => (
							<div
								key={key}
								style={{ height: CELL + GAP }}
								className="text-[9px] leading-none text-muted-foreground"
							>
								{label}
							</div>
						))}
					</div>
					{calendar.months.map((month) => (
						<div key={month.key} className="shrink-0">
							<div className="mb-1 h-[14px] text-[10px] leading-[14px] text-muted-foreground">
								{month.label}
							</div>
							<div
								className="grid"
								style={{
									gridTemplateRows: `repeat(7, ${CELL}px)`,
									gridAutoFlow: "column",
									gap: GAP,
								}}
							>
								{PAD_KEYS.slice(0, month.offset).map((key) => (
									<div key={key} />
								))}
								{month.days.map((cell) => (
									<div
										key={cell.day}
										// Blank + hoverless outside the range: the cell is padding
										// to keep the Mon-first grid aligned, not a day with no plays.
										data-day={cell.inRange ? cell.day : undefined}
										style={{
											width: CELL,
											height: CELL,
											background: !cell.inRange
												? "transparent"
												: cell.level === 0
													? EMPTY_COLOR
													: LEVEL_COLORS[cell.level - 1],
										}}
										className="rounded-[2px]"
									/>
								))}
							</div>
						</div>
					))}
					{hover && (
						<div
							className="pointer-events-none absolute z-10 rounded-md border bg-popover px-2 py-1 text-xs text-popover-foreground shadow-md"
							style={{ left: "50%", bottom: 4, transform: "translateX(-50%)" }}
						>
							{hover.count.toLocaleString()} stream
							{hover.count === 1 ? "" : "s"} ·{" "}
							{format(hover.day, "MMM d, yyyy")}
						</div>
					)}
				</div>
			)}
			<div className="mt-2 flex items-center justify-end gap-1.5 text-[10px] text-muted-foreground">
				<span>Less</span>
				{[0, 1, 2, 3, 4].map((level) => (
					<span
						key={level}
						className="inline-block rounded-[2px]"
						style={{
							width: CELL - 2,
							height: CELL - 2,
							background: level === 0 ? EMPTY_COLOR : LEVEL_COLORS[level - 1],
						}}
					/>
				))}
				<span>More</span>
			</div>
		</div>
	);
});
