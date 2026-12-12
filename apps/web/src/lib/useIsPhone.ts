import { useSyncExternalStore } from "react";

/**
 * Below Tailwind's `sm` breakpoint (640px) the site uses the phone layout
 * (docs/MOBILE.md §0.7, Phase W1): bottom tabs, chip filters, list rows.
 * Components that render different markup per layout read this; pure styling
 * differences stay in `sm:` classes.
 */
export const PHONE_QUERY = "(max-width: 639.98px)";

function subscribe(onChange: () => void): () => void {
	const media = window.matchMedia(PHONE_QUERY);
	media.addEventListener("change", onChange);
	return () => media.removeEventListener("change", onChange);
}

const snapshot = () => window.matchMedia(PHONE_QUERY).matches;

export function useIsPhone(): boolean {
	return useSyncExternalStore(subscribe, snapshot, () => false);
}
