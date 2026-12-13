import { useEffect, useRef } from "react";

import { Button } from "@/components/ui/button";
import { useOriginsStore } from "@/state/origins";

/**
 * One-time notice the first time a feature that needs artist origins opens
 * (docs/MOBILE.md §2.6). It informs, it does not ask: the lookup is already
 * running behind it. Same copy as the mobile sheet. Any way out (OK, Turn
 * off, Escape) counts as seen, and the dismissal is kept in this browser.
 */
export function OriginsNotice() {
	const enabled = useOriginsStore((s) => s.enabled);
	const noticeSeen = useOriginsStore((s) => s.noticeSeen);
	const markNoticeSeen = useOriginsStore((s) => s.markNoticeSeen);
	const setEnabled = useOriginsStore((s) => s.setEnabled);
	const ref = useRef<HTMLDialogElement>(null);
	const show = enabled && !noticeSeen;

	// The buttons mark the notice seen, which unmounts the dialog (and closes
	// it); `onClose` covers Escape.
	useEffect(() => {
		const dialog = ref.current;
		if (show && dialog && !dialog.open) dialog.showModal();
	}, [show]);

	if (!show) return null;
	return (
		<dialog
			ref={ref}
			aria-labelledby="origins-notice-title"
			onClose={markNoticeSeen}
			className="m-auto w-[min(28rem,calc(100vw-2rem))] rounded-lg border bg-card p-5 text-card-foreground backdrop:bg-black/60"
		>
			<h2 id="origins-notice-title" className="mb-2 text-lg font-semibold">
				Placing your artists on the map
			</h2>
			<p className="mb-2 text-sm text-muted-foreground">
				The map places artists by looking up their names. Only artist names are
				sent to MusicBrainz, and place names to Open-Meteo, one request per
				second. Results are kept in this browser.
			</p>
			<p className="text-sm text-muted-foreground">
				You can turn this off any time on the Import page › Artist origins.
			</p>
			<div className="mt-4 flex gap-2">
				<Button
					variant="secondary"
					className="flex-1"
					onClick={() => {
						markNoticeSeen();
						setEnabled(false);
					}}
				>
					Turn off
				</Button>
				<Button className="flex-1" onClick={markNoticeSeen}>
					OK
				</Button>
			</div>
		</dialog>
	);
}

/**
 * Stands in for every feature that needs artist origins while the lookup is
 * off (the map, the origins list, the placed counter). Cached origins stay in
 * the browser and come back as soon as it is on again.
 */
export function EnableOriginsLookup({
	title = "The map needs artist origins",
	compact = false,
}: {
	title?: string;
	compact?: boolean;
}) {
	const setEnabled = useOriginsStore((s) => s.setEnabled);
	const markNoticeSeen = useOriginsStore((s) => s.markNoticeSeen);
	const enable = () => {
		// Turning it on is an informed choice: no notice afterwards.
		markNoticeSeen();
		setEnabled(true);
	};
	if (compact) {
		return (
			<span className="inline-flex flex-wrap items-center gap-2">
				<span>Lookup is off.</span>
				<Button variant="outline" size="sm" onClick={enable}>
					Enable artist origin lookup
				</Button>
			</span>
		);
	}
	return (
		<div className="flex flex-col items-center gap-3 rounded-lg border border-dashed p-8 text-center">
			<h2 className="font-medium">{title}</h2>
			<p className="max-w-md text-sm text-muted-foreground">
				Artist origin lookup is off. The map places artists by looking up their
				names on MusicBrainz and Open-Meteo. Origins already found stay in this
				browser.
			</p>
			<Button onClick={enable}>Enable artist origin lookup</Button>
		</div>
	);
}
