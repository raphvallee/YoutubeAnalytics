/**
 * The few runtime globals core code relies on, declared by hand because the
 * package compiles without the DOM lib on purpose (docs/MOBILE.md §2.2): every
 * one of these exists in browsers, web workers, Node, Bun and Hermes. Using
 * anything else from the platform has to go through a port in `ports.ts`.
 *
 * Shapes are the subset core uses, compatible with the DOM declarations, so
 * the web app (which compiles core sources with the DOM lib) sees no clash.
 */

interface URLSearchParams {
	get(name: string): string | null;
}
interface URL {
	readonly hostname: string;
	readonly searchParams: URLSearchParams;
}
declare var URL: {
	prototype: URL;
	new (url: string, base?: string): URL;
};

interface AbortSignal {
	readonly aborted: boolean;
	addEventListener(
		type: "abort",
		listener: () => void,
		options?: { once?: boolean },
	): void;
}

interface Response {
	readonly ok: boolean;
	readonly status: number;
	json(): Promise<unknown>;
}
declare function fetch(
	input: string,
	init?: { signal?: AbortSignal; headers?: Record<string, string> },
): Promise<Response>;

declare function setTimeout(handler: () => void, timeout?: number): number;
declare function clearTimeout(id: number | undefined): void;
