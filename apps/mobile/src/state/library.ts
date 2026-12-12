/**
 * What the app knows about the imported library, as the tabs need it. The
 * dataset store loads the committed pack at startup (M3); import lands in M4.
 * Until a library exists every tab renders its empty state (§6.7).
 */

import { useDatasetStore } from "./dataset";

export type LibraryStatus = "loading" | "empty" | "ready";

export function useLibraryStatus(): LibraryStatus {
	const status = useDatasetStore((s) => s.status);
	if (status === "idle" || status === "loading") return "loading";
	return status === "ready" ? "ready" : "empty";
}
