import { describe, expect, it } from "vitest";
import { urlHostname, urlQueryParam } from "./url";

describe("url helpers (no URL global)", () => {
	it("reads the video id like URL.searchParams", () => {
		expect(urlQueryParam("https://www.youtube.com/watch?v=abc123", "v")).toBe(
			"abc123",
		);
		expect(urlQueryParam("https://x.com/watch?list=1&v=a%20b+c&v=2", "v")).toBe(
			"a b c",
		);
		expect(urlQueryParam("https://x.com/?v", "v")).toBe("");
		expect(urlQueryParam("https://x.com/watch#v=z", "v")).toBeNull();
		expect(urlQueryParam("https://x.com/?v=%E2%82%AC", "v")).toBe("€");
		expect(urlQueryParam("https://x.com/?v=%zz", "v")).toBe("%zz");
		expect(urlQueryParam("not a url", "v")).toBeNull();
	});

	it("reads the host name like URL.hostname", () => {
		expect(urlHostname("https://Music.YouTube.com:443/watch?v=1")).toBe(
			"music.youtube.com",
		);
		expect(urlHostname("https://user:pw@www.youtube.com/")).toBe(
			"www.youtube.com",
		);
		expect(urlHostname("youtube.com/watch")).toBeNull();
	});

	it("agrees with the URL global on Takeout-shaped inputs", () => {
		const inputs = [
			"https://www.youtube.com/watch?v=dQw4w9WgXcQ",
			"https://music.youtube.com/watch?v=k&feature=share",
			" https://m.youtube.com/watch?x=1&v=%C3%A9#v=z",
			"https://www.youtube.com/channel/UC123",
			"https://[::1]:80/?v=1",
		];
		// Test-only: Node / Bun have the URL global, core code must not use it.
		const NodeURL = (
			globalThis as unknown as {
				URL: new (
					url: string,
				) => {
					hostname: string;
					searchParams: { get(n: string): string | null };
				};
			}
		).URL;
		for (const u of inputs) {
			const ref = new NodeURL(u);
			expect(urlHostname(u)).toBe(ref.hostname);
			expect(urlQueryParam(u, "v")).toBe(ref.searchParams.get("v"));
		}
	});
});
