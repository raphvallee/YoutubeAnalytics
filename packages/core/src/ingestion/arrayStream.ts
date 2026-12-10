/**
 * Streaming splitter for one top-level JSON array (docs/MOBILE.md §2.2,
 * BLUEPRINT §1.4 option 2).
 *
 * A Takeout `watch-history.json` is a single `[ {...}, {...}, ... ]`. Parsing
 * 100MB of it with one `JSON.parse` peaks at several hundred MB, which kills
 * low-RAM phones. This splitter takes the file in chunks of any size, finds
 * each element with the same string-aware brace matching `detect.ts` uses for
 * prefixes (braces inside strings and escaped quotes do not count), parses
 * elements one at a time and hands them over in batches. Peak memory is one
 * chunk plus one batch, whatever the file size.
 *
 *   const s = new JsonArrayStream({ batchSize: 2000, onBatch: (items) => ... });
 *   s.feed(chunk1); s.feed(chunk2); ...; s.end();
 *
 * Chunk boundaries may fall anywhere, including inside a string, an escape
 * sequence or a number. `feedBytes` accepts raw UTF-8 and also handles
 * boundaries inside a multi-byte character.
 */

import { createUtf8Decoder, type Utf8StreamDecoder } from "../text/utf8";

export class ArrayStreamError extends Error {
	override name = "ArrayStreamError";
}

export interface ArrayStreamOptions {
	/** Items per `onBatch` call (the last batch may be smaller). Default 1000. */
	batchSize?: number;
	/** Receives parsed elements in file order. */
	onBatch: (items: unknown[]) => void;
}

type State = "start" | "between" | "element" | "done";
type ElementKind = "nested" | "string" | "literal";

const WS = new Set([0x20, 0x09, 0x0a, 0x0d]);
const OPEN_BRACE = 0x7b;
const CLOSE_BRACE = 0x7d;
const OPEN_BRACKET = 0x5b;
const CLOSE_BRACKET = 0x5d;
const QUOTE = 0x22;
const BACKSLASH = 0x5c;
const COMMA = 0x2c;
const BOM = 0xfeff;

export class JsonArrayStream {
	private readonly batchSize: number;
	private readonly onBatch: (items: unknown[]) => void;
	private state: State = "start";
	private kind: ElementKind = "nested";
	private depth = 0;
	private inString = false;
	private escaped = false;
	/** Text of the current element carried over from earlier chunks. */
	private carry: string[] = [];
	/** Whether an element (or nothing yet) may follow: false right after one. */
	private expectElement = true;
	private batch: unknown[] = [];
	private decoder: Utf8StreamDecoder | null = null;
	private emitted = 0;
	private sawFirstChar = false;

	constructor(options: ArrayStreamOptions) {
		this.batchSize = Math.max(1, options.batchSize ?? 1000);
		this.onBatch = options.onBatch;
	}

	/** Elements parsed so far (emitted or waiting in the current batch). */
	get count(): number {
		return this.emitted + this.batch.length;
	}

	/** Feed raw UTF-8 bytes; multi-byte characters may span chunks. */
	feedBytes(bytes: Uint8Array): void {
		this.decoder ??= createUtf8Decoder();
		this.feed(this.decoder.decode(bytes, false));
	}

	/** Feed the next piece of text. */
	feed(chunk: string): void {
		if (this.state === "done") {
			this.checkTrailing(chunk, 0);
			return;
		}
		let elementStart = this.state === "element" ? 0 : -1;
		const n = chunk.length;
		for (let i = 0; i < n; i++) {
			const c = chunk.charCodeAt(i);
			if (this.state === "element") {
				const end = this.step(c);
				if (end === "continue") continue;
				// "after": c is part of the element; "before": c follows it.
				const stop = end === "after" ? i + 1 : i;
				this.finishElement(chunk.slice(elementStart, stop));
				elementStart = -1;
				if (end === "after") continue;
				// Reprocess c as a separator in the "between" state.
			}
			if (this.state === "start") {
				if (!this.sawFirstChar) {
					this.sawFirstChar = true;
					if (c === BOM) continue;
				}
				if (WS.has(c)) continue;
				if (c !== OPEN_BRACKET) {
					throw new ArrayStreamError("Not a JSON array.");
				}
				this.state = "between";
				this.expectElement = true;
				continue;
			}
			if (this.state === "between") {
				if (WS.has(c)) continue;
				if (c === COMMA) {
					if (this.expectElement) {
						throw new ArrayStreamError(
							`Unexpected "," after element ${this.count}.`,
						);
					}
					this.expectElement = true;
					continue;
				}
				if (c === CLOSE_BRACKET) {
					if (this.expectElement && this.count > 0) {
						throw new ArrayStreamError("Trailing comma before ].");
					}
					this.state = "done";
					this.checkTrailing(chunk, i + 1);
					return;
				}
				if (!this.expectElement) {
					throw new ArrayStreamError(
						`Missing "," after element ${this.count}.`,
					);
				}
				this.beginElement(c);
				elementStart = i;
			}
		}
		if (this.state === "element" && elementStart >= 0) {
			this.carry.push(chunk.slice(elementStart));
		}
	}

	/** Flush the last batch. Throws when the array never closed. */
	end(): void {
		if (this.decoder) {
			const rest = this.decoder.decode(new Uint8Array(0), true);
			this.decoder = null;
			if (rest) this.feed(rest);
		}
		if (this.state === "element" && this.kind === "literal") {
			// A bare literal can only end at a separator; the array is unclosed.
			throw new ArrayStreamError("Truncated JSON array.");
		}
		if (this.state !== "done") {
			throw new ArrayStreamError(
				this.state === "start" && !this.sawFirstChar
					? "Empty file."
					: "Truncated JSON array.",
			);
		}
		this.flush();
	}

	private beginElement(c: number): void {
		this.state = "element";
		this.carry = [];
		this.inString = false;
		this.escaped = false;
		this.depth = 0;
		if (c === OPEN_BRACE || c === OPEN_BRACKET) {
			this.kind = "nested";
			this.depth = 1;
		} else if (c === QUOTE) {
			this.kind = "string";
			this.inString = true;
		} else {
			this.kind = "literal";
		}
	}

	/**
	 * Advance the element state machine by one character (the opening one was
	 * consumed by `beginElement`). Returns where the element ends relative to c.
	 */
	private step(c: number): "continue" | "after" | "before" {
		if (this.inString) {
			if (this.escaped) this.escaped = false;
			else if (c === BACKSLASH) this.escaped = true;
			else if (c === QUOTE) {
				this.inString = false;
				if (this.kind === "string") return "after";
			}
			return "continue";
		}
		if (this.kind === "literal") {
			return c === COMMA || c === CLOSE_BRACKET || WS.has(c)
				? "before"
				: "continue";
		}
		if (c === QUOTE) this.inString = true;
		else if (c === OPEN_BRACE || c === OPEN_BRACKET) this.depth++;
		else if (c === CLOSE_BRACE || c === CLOSE_BRACKET) {
			this.depth--;
			if (this.depth === 0) return "after";
		}
		return "continue";
	}

	private finishElement(tail: string): void {
		const text = this.carry.length > 0 ? this.carry.join("") + tail : tail;
		this.carry = [];
		this.state = "between";
		this.expectElement = false;
		let value: unknown;
		try {
			value = JSON.parse(text);
		} catch (err) {
			const reason = err instanceof Error ? err.message : String(err);
			throw new ArrayStreamError(
				`Element ${this.count} is not valid JSON: ${reason}`,
			);
		}
		this.batch.push(value);
		if (this.batch.length >= this.batchSize) this.flush();
	}

	private flush(): void {
		if (this.batch.length === 0) return;
		const items = this.batch;
		this.batch = [];
		this.emitted += items.length;
		this.onBatch(items);
	}

	private checkTrailing(chunk: string, from: number): void {
		for (let i = from; i < chunk.length; i++) {
			if (!WS.has(chunk.charCodeAt(i))) {
				throw new ArrayStreamError("Unexpected data after the JSON array.");
			}
		}
	}
}

/** Convenience: split a whole string (tests, small files). */
export function splitJsonArray(text: string): unknown[] {
	const out: unknown[] = [];
	const s = new JsonArrayStream({
		batchSize: 4096,
		onBatch: (items) => {
			for (const item of items) out.push(item);
		},
	});
	s.feed(text);
	s.end();
	return out;
}
