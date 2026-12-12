import { CalendarRange } from "lucide-react";
import { useState } from "react";

import { useIsPhone } from "@/lib/useIsPhone";
import { type PresetKey, resolveRange, useFilterStore } from "@/state/filters";

const PRESETS: Array<{ key: PresetKey; label: string }> = [
	{ key: "all", label: "All time" },
	{ key: "week", label: "Last 7 days" },
	{ key: "month", label: "Last 30 days" },
	{ key: "year", label: "Last 365 days" },
];

/** Shorter chip labels for the phone row, as in the app (MOBILE.md §6.1). */
const PHONE_LABELS: Record<string, string> = {
	week: "7 days",
	month: "30 days",
	year: "365 days",
};

export function TimeFilterToolbar({ years }: { years: number[] }) {
	const isPhone = useIsPhone();
	return isPhone ? (
		<FilterChipRow years={years} />
	) : (
		<DesktopToolbar years={years} />
	);
}

/**
 * Phone filter row (docs/MOBILE.md §3.4): one horizontally scrolling row of
 * chips (custom range when active, presets, then dataset years newest first)
 * and a calendar button that opens the custom range and Reset below it.
 */
function FilterChipRow({ years }: { years: number[] }) {
	const preset = useFilterStore((s) => s.preset);
	const selectedYear = useFilterStore((s) => s.selectedYear);
	const custom = useFilterStore((s) => s.custom);
	const setPreset = useFilterStore((s) => s.setPreset);
	const setYear = useFilterStore((s) => s.setYear);
	const setCustom = useFilterStore((s) => s.setCustom);
	const reset = useFilterStore((s) => s.reset);
	const [rangeOpen, setRangeOpen] = useState(false);
	const active: PresetKey | number = selectedYear ?? preset;

	const chip = (isActive: boolean) =>
		`h-8 shrink-0 rounded-full border px-3 text-sm font-medium whitespace-nowrap transition-colors ${
			isActive
				? "border-primary bg-primary text-primary-foreground"
				: "border-input text-neutral-300 active:bg-accent"
		}`;

	return (
		<div
			className="sticky top-0 z-10 -mx-4 border-b bg-background/95 py-2 backdrop-blur"
			data-testid="filter-chips"
		>
			<div className="flex items-center gap-2 pr-4">
				<fieldset
					aria-label="Time range"
					className="flex min-w-0 flex-1 gap-2 overflow-x-auto px-4 [scrollbar-width:none]"
				>
					{active === "custom" && (
						<button
							type="button"
							aria-pressed
							className={chip(true)}
							onClick={() => setRangeOpen(true)}
						>
							{custom.from || "…"} - {custom.to || "…"}
						</button>
					)}
					{PRESETS.map((p) => (
						<button
							key={p.key}
							type="button"
							aria-pressed={active === p.key}
							className={chip(active === p.key)}
							onClick={() => setPreset(p.key)}
						>
							{PHONE_LABELS[p.key] ?? p.label}
						</button>
					))}
					{years.length > 0 && (
						<span className="my-auto h-5 w-px shrink-0 bg-border" aria-hidden />
					)}
					{years
						.slice()
						.reverse()
						.map((y) => (
							<button
								key={y}
								type="button"
								aria-pressed={active === y}
								className={chip(active === y)}
								onClick={() => setYear(y)}
							>
								{y}
							</button>
						))}
				</fieldset>
				<button
					type="button"
					aria-label="Custom range"
					aria-expanded={rangeOpen}
					onClick={() => setRangeOpen((o) => !o)}
					className={`grid size-8 shrink-0 place-items-center rounded-full border ${
						rangeOpen || active === "custom"
							? "border-primary bg-primary text-primary-foreground"
							: "border-input text-muted-foreground"
					}`}
				>
					<CalendarRange className="size-4" aria-hidden="true" />
				</button>
			</div>
			{rangeOpen && (
				<div className="flex flex-wrap items-end gap-2 px-4 pt-3">
					<label className="flex flex-1 flex-col gap-1 text-xs text-muted-foreground">
						From
						<input
							type="date"
							aria-label="Custom range start"
							value={custom.from}
							onChange={(e) => setCustom({ from: e.target.value })}
							className="min-w-0 rounded-md border bg-transparent px-2 py-1.5 text-sm text-foreground"
						/>
					</label>
					<label className="flex flex-1 flex-col gap-1 text-xs text-muted-foreground">
						To
						<input
							type="date"
							aria-label="Custom range end"
							value={custom.to}
							onChange={(e) => setCustom({ to: e.target.value })}
							className="min-w-0 rounded-md border bg-transparent px-2 py-1.5 text-sm text-foreground"
						/>
					</label>
					<button
						type="button"
						onClick={() => {
							reset();
							setRangeOpen(false);
						}}
						className="h-8 rounded-md px-3 text-sm text-muted-foreground active:bg-accent"
					>
						Reset
					</button>
				</div>
			)}
		</div>
	);
}

function DesktopToolbar({ years }: { years: number[] }) {
	const preset = useFilterStore((s) => s.preset);
	const selectedYear = useFilterStore((s) => s.selectedYear);
	const custom = useFilterStore((s) => s.custom);
	const setPreset = useFilterStore((s) => s.setPreset);
	const setYear = useFilterStore((s) => s.setYear);
	const setCustom = useFilterStore((s) => s.setCustom);
	const reset = useFilterStore((s) => s.reset);

	const active: PresetKey | number = selectedYear ?? preset;

	const buttonCls = (isActive: boolean) =>
		`rounded-md px-3 py-1.5 text-sm transition-colors ${
			isActive
				? "bg-primary font-medium text-primary-foreground"
				: "text-muted-foreground hover:bg-accent"
		}`;

	return (
		<div className="sticky top-0 z-10 flex flex-wrap items-center gap-2 border-b bg-background/95 px-1 py-3 backdrop-blur">
			{PRESETS.map((p) => (
				<button
					key={p.key}
					type="button"
					className={buttonCls(active === p.key)}
					onClick={() => setPreset(p.key)}
				>
					{p.label}
				</button>
			))}

			{years.length > 0 && (
				<>
					<span className="mx-1 h-5 w-px bg-border" aria-hidden />
					{years
						.slice()
						.reverse()
						.map((y) => (
							<button
								key={y}
								type="button"
								className={buttonCls(active === y)}
								onClick={() => setYear(y)}
							>
								{y}
							</button>
						))}
				</>
			)}

			<span className="mx-1 h-5 w-px bg-border" aria-hidden />
			<label className="flex items-center gap-1 text-sm text-muted-foreground">
				Custom
				<input
					type="date"
					aria-label="Custom range start"
					value={custom.from}
					onChange={(e) => setCustom({ from: e.target.value })}
					className="rounded-md border bg-transparent px-2 py-1 text-sm"
				/>
				→
				<input
					type="date"
					aria-label="Custom range end"
					value={custom.to}
					onChange={(e) => setCustom({ to: e.target.value })}
					className="rounded-md border bg-transparent px-2 py-1 text-sm"
				/>
			</label>

			<button
				type="button"
				onClick={reset}
				className="ml-auto rounded-md px-2 py-1.5 text-sm text-muted-foreground underline-offset-2 hover:bg-accent hover:underline"
			>
				Reset
			</button>
		</div>
	);
}

/** Resolved label for the current filter, rendered next to section titles. */
export function RangeLabel({
	dataMin,
	dataMax,
}: {
	dataMin: number;
	dataMax: number;
}) {
	const state = useFilterStore();
	const { label } = resolveRange(state, dataMin, dataMax);
	return <span className="text-sm text-muted-foreground">{label}</span>;
}
