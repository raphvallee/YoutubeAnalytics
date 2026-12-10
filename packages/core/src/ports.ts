/**
 * Platform seams of the core package (docs/MOBILE.md §2.2).
 *
 * Core is pure TypeScript: no DOM, no React Native. The few platform APIs the
 * logic needs are passed in through these ports, and each platform supplies
 * its own adapter (the web one lives in `apps/web/src/lib/ports.ts`).
 */

/**
 * Lowercase hex SHA-1 of the UTF-8 bytes of `text`. Row ids and content
 * signatures are built with it, so every adapter must hash the same bytes:
 * that is what makes ids identical across platforms.
 */
export type Sha1Hex = (text: string) => Promise<string>;

/** Random-access bytes of a file, without loading it whole. */
export interface ByteSource {
	/** Total size in bytes. */
	readonly size: number;
	/**
	 * Read up to `length` bytes starting at `offset`. Reading past the end
	 * returns the bytes that exist (possibly none), never throws.
	 */
	read(offset: number, length: number): Promise<Uint8Array>;
}

/** Small string key-value store for user preferences. */
export interface Prefs {
	get(key: string): string | null;
	/** `null` removes the key. */
	set(key: string, value: string | null): void;
}

/** A new unique id (a UUID on every current adapter). */
export type NewId = () => string;

interface DomExceptionCtor {
	new (message?: string, name?: string): Error;
}

/**
 * The error an aborted operation rejects with. A `DOMException` named
 * "AbortError" where the runtime has one (browsers, workers, Node), which is
 * what `fetch` rejects with too, else a plain `Error` with the same name
 * (Hermes does not guarantee a `DOMException` global).
 */
export function abortError(): Error {
	const Ctor = (globalThis as { DOMException?: DomExceptionCtor }).DOMException;
	if (typeof Ctor === "function") return new Ctor("Aborted", "AbortError");
	const err = new Error("Aborted");
	err.name = "AbortError";
	return err;
}

/** True for any abort rejection: {@link abortError} or an aborted `fetch`. */
export function isAbortError(err: unknown): boolean {
	return (
		typeof err === "object" &&
		err !== null &&
		(err as { name?: unknown }).name === "AbortError"
	);
}
