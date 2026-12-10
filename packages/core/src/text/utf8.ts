/**
 * UTF-8 encode / decode without assuming the runtime's Encoding API.
 *
 * Browsers and Node have `TextEncoder` / `TextDecoder`; Hermes is not
 * guaranteed to have a streaming `TextDecoder`. Both directions follow the
 * WHATWG Encoding Standard exactly (lone surrogates encode as U+FFFD, invalid
 * bytes decode as U+FFFD, a leading BOM is stripped), so the bytes hashed into
 * row ids and the text classified from a file are the same everywhere.
 */

interface NativeDecoder {
	decode(input?: Uint8Array, options?: { stream?: boolean }): string;
}
interface NativeDecoderCtor {
	new (label?: string): NativeDecoder;
}

const NativeTextDecoder = (globalThis as { TextDecoder?: NativeDecoderCtor })
	.TextDecoder;

/** UTF-8 bytes of `text`, identical to `new TextEncoder().encode(text)`. */
export function encodeUtf8(text: string): Uint8Array {
	const out = new Uint8Array(text.length * 3);
	let n = 0;
	for (let i = 0; i < text.length; i++) {
		let c = text.charCodeAt(i);
		if (c >= 0xd800 && c <= 0xdfff) {
			const next = i + 1 < text.length ? text.charCodeAt(i + 1) : 0;
			if (c <= 0xdbff && next >= 0xdc00 && next <= 0xdfff) {
				c = 0x10000 + ((c - 0xd800) << 10) + (next - 0xdc00);
				i++;
			} else {
				c = 0xfffd;
			}
		}
		if (c < 0x80) {
			out[n++] = c;
		} else if (c < 0x800) {
			out[n++] = 0xc0 | (c >> 6);
			out[n++] = 0x80 | (c & 0x3f);
		} else if (c < 0x10000) {
			out[n++] = 0xe0 | (c >> 12);
			out[n++] = 0x80 | ((c >> 6) & 0x3f);
			out[n++] = 0x80 | (c & 0x3f);
		} else {
			out[n++] = 0xf0 | (c >> 18);
			out[n++] = 0x80 | ((c >> 12) & 0x3f);
			out[n++] = 0x80 | ((c >> 6) & 0x3f);
			out[n++] = 0x80 | (c & 0x3f);
		}
	}
	return out.slice(0, n);
}

/**
 * Pure-JS streaming UTF-8 decoder (WHATWG "UTF-8 decoder" algorithm). Used
 * when the runtime has no `TextDecoder`, and in tests to prove it matches one.
 */
export class PureUtf8Decoder {
	private codePoint = 0;
	private needed = 0;
	private seen = 0;
	private lower = 0x80;
	private upper = 0xbf;
	private bomChecked = false;

	decode(bytes: Uint8Array, stream = false): string {
		const parts: string[] = [];
		let units: number[] = [];
		const emit = (cp: number) => {
			if (!this.bomChecked) {
				this.bomChecked = true;
				if (cp === 0xfeff) return;
			}
			if (cp > 0xffff) {
				const v = cp - 0x10000;
				units.push(0xd800 + (v >> 10), 0xdc00 + (v & 0x3ff));
			} else {
				units.push(cp);
			}
			if (units.length >= 8192) {
				parts.push(String.fromCharCode(...units));
				units = [];
			}
		};
		for (let i = 0; i < bytes.length; i++) {
			const b = bytes[i] as number;
			if (this.needed === 0) {
				if (b <= 0x7f) emit(b);
				else if (b >= 0xc2 && b <= 0xdf) {
					this.needed = 1;
					this.codePoint = b & 0x1f;
				} else if (b >= 0xe0 && b <= 0xef) {
					if (b === 0xe0) this.lower = 0xa0;
					if (b === 0xed) this.upper = 0x9f;
					this.needed = 2;
					this.codePoint = b & 0xf;
				} else if (b >= 0xf0 && b <= 0xf4) {
					if (b === 0xf0) this.lower = 0x90;
					if (b === 0xf4) this.upper = 0x8f;
					this.needed = 3;
					this.codePoint = b & 0x7;
				} else emit(0xfffd);
				continue;
			}
			if (b < this.lower || b > this.upper) {
				this.reset();
				emit(0xfffd);
				i--; // reprocess this byte as a fresh lead
				continue;
			}
			this.lower = 0x80;
			this.upper = 0xbf;
			this.codePoint = (this.codePoint << 6) | (b & 0x3f);
			this.seen++;
			if (this.seen === this.needed) {
				const cp = this.codePoint;
				this.reset();
				emit(cp);
			}
		}
		if (!stream) {
			if (this.needed !== 0) {
				this.reset();
				emit(0xfffd);
			}
			this.bomChecked = false;
		}
		if (units.length > 0) parts.push(String.fromCharCode(...units));
		return parts.join("");
	}

	private reset() {
		this.codePoint = 0;
		this.needed = 0;
		this.seen = 0;
		this.lower = 0x80;
		this.upper = 0xbf;
	}
}

/** Streaming decoder: chunks may split a multi-byte sequence anywhere. */
export interface Utf8StreamDecoder {
	/** Decode a chunk; `final` flushes a trailing partial sequence as U+FFFD. */
	decode(chunk: Uint8Array, final?: boolean): string;
}

/** A streaming decoder backed by `TextDecoder` when present, else pure JS. */
export function createUtf8Decoder(): Utf8StreamDecoder {
	if (NativeTextDecoder) {
		const native = new NativeTextDecoder("utf-8");
		return {
			decode: (chunk, final = false) =>
				native.decode(chunk, { stream: !final }),
		};
	}
	const pure = new PureUtf8Decoder();
	return { decode: (chunk, final = false) => pure.decode(chunk, !final) };
}

/** Decode a whole buffer, identical to `Blob.text()` on the same bytes. */
export function decodeUtf8(bytes: Uint8Array): string {
	return createUtf8Decoder().decode(bytes, true);
}
