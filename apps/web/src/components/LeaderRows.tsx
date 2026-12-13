import { ArrowUpDown } from "lucide-react";
import type { ReactNode } from "react";

import { SKELETON_ROW_WIDTHS, SkeletonBar } from "@/components/SkeletonText";

/**
 * Phone leaderboards (docs/MOBILE.md §3.4 "Wide tables"): one row per entry
 * with the name, the play count, a secondary line carrying the columns the
 * desktop table spreads out, and a gray share bar under the count. Same
 * shape as the app's `ListRow`.
 */
export function LeaderRow({
	rank,
	title,
	subtitle,
	value,
	share,
	trailing,
	onOpen,
	label,
}: {
	rank: number;
	title: string;
	subtitle?: ReactNode;
	value: string;
	/** Share of the top row, 0-1. */
	share?: number;
	trailing?: ReactNode;
	onOpen?: () => void;
	/** Accessible name when the row opens something. */
	label?: string;
}) {
	const body = (
		<>
			<span className="w-6 shrink-0 font-mono text-xs text-muted-foreground tabular-nums">
				{rank}
			</span>
			<span className="flex min-w-0 flex-1 flex-col gap-0.5">
				<span className="truncate font-medium">{title}</span>
				{subtitle && (
					<span className="truncate text-xs text-muted-foreground">
						{subtitle}
					</span>
				)}
			</span>
			<span className="flex w-16 shrink-0 flex-col items-end gap-1">
				<span className="font-mono font-medium tabular-nums">{value}</span>
				{share !== undefined && (
					<span className="block h-[3px] w-full">
						<span
							className="block h-full rounded-full bg-primary/60"
							style={{ width: `${Math.max(6, Math.round(share * 100))}%` }}
						/>
					</span>
				)}
			</span>
			{trailing}
		</>
	);
	const cls =
		"flex min-h-11 w-full items-center gap-2 border-b border-border/50 py-2 text-left text-sm last:border-0";
	if (onOpen) {
		return (
			<li className="list-none">
				<button
					type="button"
					aria-label={label}
					onClick={onOpen}
					className={`${cls} active:bg-accent`}
				>
					{body}
				</button>
			</li>
		);
	}
	return <li className={`${cls} list-none`}>{body}</li>;
}

/** "Sort by" control above a phone leaderboard: the native select menu. */
export function SortSelect<K extends string>({
	value,
	options,
	onChange,
	label = "Sort by",
}: {
	value: K;
	options: Array<{ key: K; label: string }>;
	onChange: (key: K) => void;
	label?: string;
}) {
	return (
		<label className="mb-1 flex items-center justify-end gap-1.5 text-xs text-muted-foreground">
			<ArrowUpDown className="size-3.5" aria-hidden="true" />
			{label}
			<select
				value={value}
				onChange={(e) => onChange(e.target.value as K)}
				className="rounded-md border bg-transparent px-1.5 py-1 text-xs text-foreground"
			>
				{options.map((o) => (
					<option key={o.key} value={o.key}>
						{o.label}
					</option>
				))}
			</select>
		</label>
	);
}

/** Loading stand-in with the rows' exact shape. */
export function LeaderRowsSkeleton() {
	return (
		<ul aria-hidden="true">
			{SKELETON_ROW_WIDTHS.map((w) => (
				<li
					key={w}
					className="flex min-h-11 items-center gap-2 border-b border-border/50 py-2 last:border-0"
				>
					<SkeletonBar width="2ch" height="0.875rem" />
					<span className="flex flex-1 flex-col gap-1">
						<SkeletonBar width={w} height="0.875rem" />
						<SkeletonBar width="40%" height="0.625rem" />
					</span>
					<SkeletonBar width="3rem" height="0.875rem" />
				</li>
			))}
		</ul>
	);
}
