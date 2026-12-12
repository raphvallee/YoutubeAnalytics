import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { deflateRawSync } from "node:zlib";

import { expect, type Page, test } from "@playwright/test";

import { BASE } from "../../site.ts";

/**
 * Phone layout smoke (docs/MOBILE.md Phase W1) at an iPhone-sized viewport:
 * bottom tabs, chip filters, the one-time origins notice, Takeout .zip import
 * and no sideways page scroll.
 */
test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

const fixture = (name: string) =>
	readFileSync(
		fileURLToPath(
			new URL(
				`../../../../packages/core/src/test/fixtures/${name}`,
				import.meta.url,
			),
		),
	);

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
	let c = n;
	for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
	return c >>> 0;
});

function crc32(bytes: Uint8Array): number {
	let c = 0xffffffff;
	for (const b of bytes) c = (CRC_TABLE[(c ^ b) & 0xff] ?? 0) ^ (c >>> 8);
	return (c ^ 0xffffffff) >>> 0;
}

/**
 * A small synthetic Takeout archive: deflated entries laid out like a real
 * export (localized folder names, a history file, a playlists folder) plus an
 * entry the import must ignore.
 */
function takeoutZip(entries: Array<{ name: string; data: Buffer }>): Buffer {
	const locals: Buffer[] = [];
	const centrals: Buffer[] = [];
	let offset = 0;
	for (const { name, data } of entries) {
		const nameBytes = Buffer.from(name, "utf8");
		const packed = deflateRawSync(data);
		const crc = crc32(data);
		const local = Buffer.alloc(30);
		local.writeUInt32LE(0x04034b50, 0);
		local.writeUInt16LE(20, 4);
		local.writeUInt16LE(0x0800, 6); // UTF-8 names
		local.writeUInt16LE(8, 8); // deflate
		local.writeUInt32LE(crc, 14);
		local.writeUInt32LE(packed.length, 18);
		local.writeUInt32LE(data.length, 22);
		local.writeUInt16LE(nameBytes.length, 26);
		const central = Buffer.alloc(46);
		central.writeUInt32LE(0x02014b50, 0);
		central.writeUInt16LE(20, 4);
		central.writeUInt16LE(20, 6);
		central.writeUInt16LE(0x0800, 8);
		central.writeUInt16LE(8, 10);
		central.writeUInt32LE(crc, 16);
		central.writeUInt32LE(packed.length, 20);
		central.writeUInt32LE(data.length, 24);
		central.writeUInt16LE(nameBytes.length, 28);
		central.writeUInt32LE(offset, 42);
		locals.push(local, nameBytes, packed);
		centrals.push(central, nameBytes);
		offset += local.length + nameBytes.length + packed.length;
	}
	const directory = Buffer.concat(centrals);
	const end = Buffer.alloc(22);
	end.writeUInt32LE(0x06054b50, 0);
	end.writeUInt16LE(entries.length, 8);
	end.writeUInt16LE(entries.length, 10);
	end.writeUInt32LE(directory.length, 12);
	end.writeUInt32LE(offset, 16);
	return Buffer.concat([...locals, directory, end]);
}

/** Page width never exceeds the viewport, and it refuses to scroll sideways. */
async function expectNoSidewaysScroll(page: Page) {
	const layout = await page.evaluate(() => {
		window.scrollTo(4000, window.scrollY);
		const scrollX = window.scrollX;
		window.scrollTo(0, window.scrollY);
		const de = document.documentElement;
		return { scrollX, width: de.scrollWidth, viewport: de.clientWidth };
	});
	expect(layout.scrollX).toBe(0);
	expect(layout.width).toBeLessThanOrEqual(layout.viewport);
}

async function importTakeoutZip(page: Page) {
	await page.goto(`${BASE}import`);
	const zip = takeoutZip([
		{
			name: "Takeout/YouTube et YouTube Music/historique/watch-history.json",
			data: fixture("takeout-fixture.json"),
		},
		{
			name: "Takeout/YouTube et YouTube Music/playlists/liked-music.csv",
			data: fixture("liked-music-fixture.csv"),
		},
		{
			name: "Takeout/YouTube et YouTube Music/abonnements/subscriptions.csv",
			data: Buffer.from("Channel Id,Channel Url,Channel Title\n"),
		},
	]);
	await page.setInputFiles('input[type="file"]', {
		name: "takeout-20261201T000000Z-001.zip",
		mimeType: "application/zip",
		buffer: zip,
	});
	await expect(page.getByText("Ready to import")).toBeVisible({
		timeout: 15_000,
	});
	await expect(
		page.getByText("Extracted 2 files from takeout-20261201T000000Z-001.zip."),
	).toBeVisible();
	await page.getByRole("button", { name: "Import", exact: true }).click();
	await expect(page.getByText("Imported dataset")).toBeVisible({
		timeout: 15_000,
	});
}

test.beforeEach(async ({ page }) => {
	// Hermetic: the lookup stays on (the default) but never reaches the network.
	await page.route(/musicbrainz\.org|open-meteo\.com/, (route) =>
		route.abort(),
	);
});

test("a Takeout .zip imports its history and playlist", async ({ page }) => {
	await importTakeoutZip(page);
	// The history entry's rows, and 2 likes from the playlist entry. The
	// subscriptions CSV outside `playlists/` is never extracted.
	const total = page
		.getByText("Total streams")
		.locator("xpath=following-sibling::dd[1]");
	await expect(total).toHaveText("9");
	await expect(page.getByText("Files imported")).toBeVisible();
	await expect(page.getByText("Liked tracks added")).toBeVisible();
	await expect(page.getByText("2 liked tracks stored.")).toBeVisible();
	// The library file controls stay reachable on the phone layout.
	await expect(
		page.getByRole("button", { name: "Export library" }),
	).toBeVisible();
	await expectNoSidewaysScroll(page);
});

test("bottom tabs replace the sidebar and navigate", async ({ page }) => {
	await importTakeoutZip(page);
	await expect(
		page.getByRole("navigation", { name: "Main navigation" }),
	).toBeHidden();
	const tabs = page.getByRole("navigation", { name: "Tabs" });
	await expect(tabs).toBeVisible();

	await tabs.getByRole("link", { name: "Music" }).click();
	await expect(page).toHaveURL(/\/music$/);
	await expect(
		page.getByRole("heading", { name: "Favorite artists" }),
	).toBeVisible();
	await expect(tabs.getByRole("link", { name: "Music" })).toHaveAttribute(
		"aria-current",
		"page",
	);
	// Leaderboards are rows with a sort menu, not wide tables.
	const artists = page.getByRole("region", { name: "Favorite artists" });
	await expect(artists.getByRole("table")).toHaveCount(0);
	await expect(
		artists.getByRole("button", { name: /^Open .* profile/ }).first(),
	).toBeVisible();
	await expect(artists.getByLabel("Sort by")).toBeVisible();
	await expectNoSidewaysScroll(page);

	await tabs.getByRole("link", { name: "Videos" }).click();
	await expect(page).toHaveURL(/\/video$/);
	await expect(
		page.getByRole("heading", { name: "Top channels" }),
	).toBeVisible();
	await expectNoSidewaysScroll(page);

	await tabs.getByRole("link", { name: "Import" }).click();
	await expect(page).toHaveURL(/\/import$/);
	await expectNoSidewaysScroll(page);

	await tabs.getByRole("link", { name: "Map" }).click();
	await expect(page).toHaveURL(/\/map$/);
	await expect(page.getByRole("heading", { name: "World map" })).toBeVisible();
});

test("filter chips change the range", async ({ page }) => {
	await importTakeoutZip(page);
	await page.goto(`${BASE}music`);
	const chips = page.getByTestId("filter-chips");
	await expect(chips).toBeVisible();
	const all = chips.getByRole("button", { name: "All time" });
	await expect(all).toHaveAttribute("aria-pressed", "true");

	// Relative presets count back from today; the fixture ends in 2026-09, so
	// "7 days" is an empty range.
	await chips.getByRole("button", { name: "7 days" }).click();
	await expect(chips.getByRole("button", { name: "7 days" })).toHaveAttribute(
		"aria-pressed",
		"true",
	);
	await expect(all).toHaveAttribute("aria-pressed", "false");

	// A dataset year chip, then the custom range from the calendar button.
	const year = chips.getByRole("button", { name: /^20\d\d$/ }).first();
	await year.click();
	await expect(year).toHaveAttribute("aria-pressed", "true");
	await chips.getByRole("button", { name: "Custom range" }).click();
	await page.getByLabel("Custom range start").fill("2026-01-01");
	await expect(
		chips.getByRole("button", { name: /^2026-01-01 - / }),
	).toBeVisible();
	await page.getByRole("button", { name: "Reset" }).click();
	await expect(all).toHaveAttribute("aria-pressed", "true");
	await expectNoSidewaysScroll(page);
});

test("the origins notice appears once and its dismissal persists", async ({
	page,
}) => {
	await importTakeoutZip(page);
	await page.goto(`${BASE}map`);
	const notice = page.getByRole("dialog", {
		name: "Placing your artists on the map",
	});
	await expect(notice).toBeVisible();
	await expect(notice).toContainText("Only artist names are sent");
	await notice.getByRole("button", { name: "OK" }).click();
	await expect(notice).toBeHidden();
	await expect(
		page.getByRole("img", { name: /World map with a point/ }),
	).toBeVisible();

	// Dismissal persists: not shown on the next visit or after a reload.
	await page.reload();
	await expect(page.getByRole("heading", { name: "World map" })).toBeVisible();
	await expect(notice).toHaveCount(0);
	expect(
		await page.evaluate(() => localStorage.getItem("origin-notice-seen")),
	).toBe("1");
	await expectNoSidewaysScroll(page);
});

test("Turn off in the notice stops the lookup", async ({ page }) => {
	await importTakeoutZip(page);
	await page.goto(`${BASE}map`);
	const notice = page.getByRole("dialog", {
		name: "Placing your artists on the map",
	});
	await notice.getByRole("button", { name: "Turn off" }).click();
	await expect(notice).toHaveCount(0);
	await expect(
		page.getByRole("button", { name: "Enable artist origin lookup" }),
	).toBeVisible();
	expect(
		await page.evaluate(() => localStorage.getItem("origin-lookup-optin")),
	).toBe("0");
});
