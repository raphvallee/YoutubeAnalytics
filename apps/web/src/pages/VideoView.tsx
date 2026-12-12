import { autoBucket } from "@musalytics/core/analytics/buckets";
import type { RequestFor } from "@musalytics/core/analytics/protocol";
import { SERIES_COLORS } from "@musalytics/core/lib/palette";
import { useEffect, useMemo } from "react";
import { Link } from "react-router";
import { ChannelLeaderboard } from "@/components/ChannelLeaderboard";
import { ChartCard } from "@/components/ChartCard";
import { BarsChart } from "@/components/charts/BarsChart";
import { HeatmapCalendar } from "@/components/charts/HeatmapCalendar";
import { TrendLineChart } from "@/components/charts/TrendLineChart";
import { LoadingDataset } from "@/components/LoadingDataset";
import { SkeletonText } from "@/components/SkeletonText";
import { RangeLabel, TimeFilterToolbar } from "@/components/TimeFilterToolbar";
import { useDatasetStore } from "@/state/dataset";
import { resolveRange, useFilterStore } from "@/state/filters";
import { useAnalytics } from "@/state/useAnalytics";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;
const ACCENT = SERIES_COLORS[1] ?? "#d95926";

export default function VideoView() {
	const status = useDatasetStore((s) => s.status);
	const meta = useDatasetStore((s) => s.meta);
	const reload = useDatasetStore((s) => s.reload);
	const filterState = useFilterStore();

	useEffect(() => {
		if (status === "idle") reload();
	}, [status, reload]);

	const { range, label } = useMemo(
		() =>
			resolveRange(filterState, meta?.minTs ?? 0, meta?.maxTs ?? Date.now()),
		[filterState, meta],
	);
	// Depend on the range's two primitives, not the `range` object - see the note
	// in MusicView. Do NOT narrow the deps of the memo above: `resolveRange` calls
	// `Date.now()`, so keying it on from/to would freeze the relative presets.
	const { from, to } = range;
	const trendBucket = autoBucket(from, to);

	const ready = status === "ready" && meta !== null;
	const request = useMemo<RequestFor<"videoDashboard"> | null>(
		() =>
			ready
				? { name: "videoDashboard", range: { from, to }, bucket: trendBucket }
				: null,
		[ready, from, to, trendBucket],
	);
	const dashboard = useAnalytics(request);

	// Presentation-only derivations of the histograms. They read 24 and 7 numbers
	// respectively, so they belong on this thread rather than in the request.
	const hourData = useMemo(() => {
		const hours = dashboard.data?.hours;
		if (!hours) return [];
		const peak = hours.indexOf(Math.max(...hours));
		return hours.map((value, h) => ({
			label: String(h).padStart(2, "0"),
			value,
			color: value > 0 && h === peak ? ACCENT : undefined,
		}));
	}, [dashboard.data]);

	const weekdayData = useMemo(
		() =>
			WEEKDAYS.map((label, i) => ({
				label,
				value: dashboard.data?.weekdays[i] ?? 0,
			})),
		[dashboard.data],
	);

	if (status !== "ready") {
		return <LoadingDataset />;
	}
	if (!meta || meta.rowCount === 0) {
		return (
			<div className="p-6">
				<p className="text-sm text-muted-foreground">
					No data imported yet. Upload your Takeout history on the{" "}
					<Link to="/import" className="underline">
						Import
					</Link>{" "}
					page.
				</p>
			</div>
		);
	}
	// First paint after a navigation: no numbers yet. The page renders its real
	// structure - toolbar, cards, borders, headings - and every value still in
	// the worker stands in as a text-shaped skeleton (SkeletonText), so the
	// layout never jumps when the real content lands.
	const data = dashboard.data;
	if (!data && dashboard.error) throw new Error(dashboard.error);
	const loading = dashboard.pending || !data;

	return (
		<div
			className="space-y-6"
			data-analytics-view="video"
			aria-busy={loading || dashboard.refreshing}
		>
			{loading && (
				<div role="status" aria-live="polite" className="sr-only">
					Crunching your history…
				</div>
			)}
			<TimeFilterToolbar years={data?.years ?? []} />

			{dashboard.error && (
				<p role="alert" className="text-sm text-destructive">
					Could not update these numbers: {dashboard.error}
				</p>
			)}

			<section className="grid grid-cols-2 gap-3 sm:grid-cols-3">
				<Stat
					label="Videos watched"
					value={data ? data.summary.totalPlays.toLocaleString() : null}
				/>
				<Stat
					label="Channels"
					value={data ? data.summary.uniqueChannels.toLocaleString() : null}
				/>
				<Stat label="Range" value={label} />
			</section>

			<ChartCard
				title="Top channels"
				subtitle={<RangeLabel dataMin={meta.minTs} dataMax={meta.maxTs} />}
			>
				<ChannelLeaderboard
					channels={data?.channels ?? []}
					unattributed={data?.summary.unattributed ?? 0}
					loading={loading}
				/>
			</ChartCard>

			<ChartCard
				title="Viewing trend"
				subtitle={
					// Name the bucket the trend really uses: short ranges are weekly.
					`Views per ${trendBucket}`
				}
				loading={loading}
			>
				{data && (
					<TrendLineChart
						data={data.trend}
						label={`Viewing trend line chart, views per ${trendBucket}`}
					/>
				)}
			</ChartCard>

			<ChartCard
				title="Watch-time calendar"
				subtitle={
					<>
						Streams per day ·{" "}
						<RangeLabel dataMin={meta.minTs} dataMax={meta.maxTs} />
					</>
				}
				height={200}
				loading={loading}
			>
				{data && <HeatmapCalendar calendar={data.calendar} />}
			</ChartCard>

			<div className="grid gap-6 lg:grid-cols-2">
				<ChartCard
					title="Peak viewing hours"
					subtitle="Local time of day, peak hour highlighted"
					height={280}
					loading={loading}
				>
					{data && (
						<BarsChart
							data={hourData}
							label="Bar chart of views by hour of day, 24 bars"
						/>
					)}
				</ChartCard>
				<ChartCard
					title="Day of week"
					subtitle="Views per weekday"
					height={280}
					loading={loading}
				>
					{data && (
						<BarsChart
							data={weekdayData}
							label="Bar chart of views by weekday, 7 bars"
						/>
					)}
				</ChartCard>
			</div>
		</div>
	);
}

function Stat({ label, value }: { label: string; value: string | null }) {
	// Matches the Music page's "Est. listening" stat card height (label + value
	// + hint line), so both dashboards open with equally tall info cards. The
	// value line flexes and centers in the leftover space.
	return (
		<div className="flex min-h-24 flex-col rounded-lg border p-3">
			<p className="text-xs text-muted-foreground">{label}</p>
			<p className="mt-1 flex flex-1 items-center text-2xl font-semibold tabular-nums">
				{value === null ? <SkeletonText width="5ch" /> : value}
			</p>
		</div>
	);
}
