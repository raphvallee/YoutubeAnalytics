/**
 * Files handed to the app from outside: "Open in" / "Open with" (always on)
 * and, behind `SHARE_TARGET_ENABLED`, the share sheet. `+native-intent.tsx`
 * catches the URI before the router tries to treat it as a route, parks it
 * here and sends the user to the Library tab, which stages it.
 */

import { create } from "zustand";

interface IncomingState {
	/** URIs waiting to be staged, oldest first. */
	uris: string[];
	push(uris: readonly string[]): void;
	/** Take every waiting URI (the Library screen stages them). */
	take(): string[];
}

export const useIncomingFiles = create<IncomingState>((set, get) => ({
	uris: [],
	push: (uris) => set({ uris: [...get().uris, ...uris] }),
	take: () => {
		const { uris } = get();
		if (uris.length > 0) set({ uris: [] });
		return uris;
	},
}));

/** A URI that is a file rather than an in-app route. */
export function isFileUri(path: string): boolean {
	return /^(content|file):\/\//i.test(path);
}
