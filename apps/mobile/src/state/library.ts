/**
 * What the app knows about the imported library. Storage and the engine land
 * in M3 and import in M4; until then every tab sees "empty" and renders its
 * empty state (§6.7).
 */
export type LibraryStatus = "loading" | "empty" | "ready";

export function useLibraryStatus(): LibraryStatus {
	return "empty";
}
