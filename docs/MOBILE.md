# Musalytics - Mobile App Plan (iOS + Android)

Version: 0.1 · 2026-12-09
Status: **Proposal.** Rows marked *proposed* in §1 are locked only once you confirm them. Library facts were checked against the Expo SDK 55-58 changelogs and current docs on 2026-12-09 (sources in §12).
Mockups: [`docs/mobile-mockups.html`](mobile-mockups.html) (open in a browser; one section per page, iOS left, Android right).

This document is the mobile counterpart of [`BLUEPRINT.md`](BLUEPRINT.md). The web app stays the reference implementation: every number the phone shows must be the number the website shows for the same dataset and range.

---

## 0. Read this first - where I would push back

1. **The website has no phone layout today.** The sidebar is a fixed `w-48` (192px) column, so at 390px wide the content gets about 200px, the time filter stacks into a vertical list and the leaderboards clip. "Same identity as the mobile website" can only mean the visual language (near-black canvas, border-only cards, Geist, white active pills, the dataviz palette), not the layout. The app has to invent the phone layout. I recommend porting that layout back to the web afterwards (Phase W1) so the two really match.
2. **The store name cannot be "YT Analytics" / "YouTube ...".** Apple (guideline 5.2, intellectual property) and Google Play (impersonation / IP policy) both reject apps whose name implies an official YouTube product. **Decided: the product is called Musalytics**, on both stores and on the website. "For your Google Takeout YouTube history" belongs in the description, never the name. Before M0 ends, check that the name is free on the App Store, Google Play and in a basic trademark search. The website renames at the same time (§2.7, step 3), so there is one identity.
3. **Relative presets go stale on a static export.** "Last 7 days" is relative to *now*, but a Takeout file is a snapshot. A 3-month-old export shows an empty "Last 7 days". This is mild in-app and fatal for widgets. Proposal: keep presets identical to web for parity, but (a) anchor them to the export's last day on **both** platforms (web change included), and (b) design widgets around data that stays true on a static file ("On this day", all-time / per-year tops), never "this week".
4. **Do not port the Releases card.** It is dead on web: `MusicView` passes a constant empty list (`NO_RELEASES`), there is no data source and no writer. Parity with an always-empty card costs a Skia table for nothing. Delete it from web as well.
5. **React Native means rewriting the whole UI.** Only the logic layer is shared: ingestion, analytics and lib (about 3,000 lines plus about 240 tests). Every page, component and chart (about 3,500 lines of TSX, Recharts being DOM-only) is rebuilt. If the goal were parity alone, wrapping the website in Capacitor would cost a fraction, but it would feel like a website in a box (web tab bar, web sheets, no system date pickers). Your goal is OS integration, so React Native + Expo is the right call. Budget for it (§7 totals).
6. **Threads are the biggest technical risk.** React Native has no Web Workers. The web app moved analytics into a worker precisely because a page mount blocked the UI thread for 200-800ms at 120k rows. The mobile equivalent (worklets "Bundle Mode") is labelled *"unsupported and experimental"* in the Expo SDK 56 and 57 changelogs. Phase M0 spikes it before anything else; there is a fallback (§2.3).
7. **You develop on Windows.** There is no iOS Simulator on Windows. iOS builds go through EAS Build (cloud macOS) or a Mac, and installing development builds on an iPhone needs the Apple Developer Program ($99/year) from day one. Android emulators and devices work fine on Windows.

---

## 1. Locked Decisions (proposed)

| Decision | Choice | Rationale |
| --- | --- | --- |
| Name | **Musalytics** (store name, home-screen name, website title). Bundle id / package name `io.github.raphvallee.musalytics` (*proposed*, reverse of the domain you already own) | Neutral name, no YouTube mark (§0.2) |
| Framework | **Expo SDK 58** (React Native 0.88, React 19.2, New Architecture only, Hermes V1), development builds, never Expo Go | Current SDK (released 2026-10-15). NativeTabs and toolbars are stable, `expo-widgets` is stable on iOS and gained Android, `@expo/ui` SwiftUI/Compose are stable. Native modules rule out Expo Go |
| Repo shape | **Bun workspaces monorepo**: `apps/web` (the current Vite app, moved with `git mv`), `apps/mobile` (Expo), `packages/core` (pure TS), `packages/tokens`. `.github/workflows` stays at the root with updated paths (§2.7) | Share the tested logic, not the UI. Expo auto-configures Metro for monorepos and EAS installs with Bun when `bun.lock` is present |
| Navigation | **Expo Router**: `NativeTabs` (Music, Videos, Map, Library) + native stacks + form sheets | System tab bar: Liquid Glass on iOS 26+, Material bottom navigation on Android |
| UI principle | **Native chrome, brand content** (§3.1) | Tab bar, headers, menus, sheets, alerts, pickers, switches are the OS's. Cards, leaderboards, stat tiles and charts are the brand's |
| Styling | `packages/tokens` is the source of truth (generates web CSS variables and a mobile TS theme). Mobile uses **Uniwind** (Tailwind v4 classes) if the M0 spike passes, else `StyleSheet` + tokens | Same token names as the web shadcn theme. NativeWind v5 was still in preview in the last sources I found |
| Charts | **`@shopify/react-native-skia` + `victory-native` (XL)** for line / area / bar; custom Skia for the heatmap calendar and the world map (d3-geo paths from the same `world-atlas` 110m file) | Recharts cannot run outside the DOM. Skia draws on the GPU and gestures run on the UI thread |
| Compute | **`react-native-worklets` worker runtime** hosting `packages/core` (ingestion + analytics). Fallback: `@ammarahmed/react-native-workers` (Web Worker API). Decided by the M0 spike | Same rule as web Phase 9/10: the thread that paints never aggregates |
| Storage | **`expo-sqlite`** for meta, likes, snapshot index, artist origins, settings. **Dataset packs** (versioned binary files) for stream rows and snapshot rows | Loading a pack is a native read plus one buffer copy into the worker. No per-row object creation on the JS thread (§2.4) |
| Network | **Unchanged from web**: the only network feature is the artist-origin lookup (MusicBrainz + Open-Meteo), default ON, cached 6 months. No analytics SDK, no crash reporter, no ads | Locked decision #0 of the blueprint carries over |
| Hosting / builds | **EAS Build + EAS Submit**, App Store + Google Play, TestFlight and Play internal testing for betas | Cloud macOS builds from a Windows machine |
| Package manager | **Bun only** (`bun install`, `bun run`, `bunx`), same rule as web | Repo rule |

---

## 2. Architecture

### 2.1 Repository layout (target)

```
.github/
  workflows/      # stays here: GitHub only runs workflows from the root .github/workflows (§2.7)
docs/             # stays at the root (BLUEPRINT.md, MOBILE.md, mockups)
package.json      # workspace root: "workspaces": ["apps/*", "packages/*"], delegating scripts
bun.lock          # one lockfile for the whole repo
biome.json        # one Biome config for the whole repo
apps/
  web/            # current Vite SPA, moved verbatim (history kept via git mv)
  mobile/
    app/          # Expo Router routes: (tabs)/music, videos, map, library, settings, artist/[key]
    src/
      engine/     # worker runtime host, analytics client, ingest client (ports of the web clients)
      storage/    # SQLite schema + migrations, dataset pack store, prefs
      charts/     # Skia charts: StackedArea, AreaLine, Bars, HeatmapCalendar, WorldMap
      components/ # brand components: Card, StatTile, Leaderboard rows, FilterBar, ...
      native/     # local Expo modules: background continuation, notifications progress
    widgets/      # expo-widgets definitions (iOS SwiftUI + Android Compose)
packages/
  core/           # pure TS, no DOM, no React Native: ingestion, analytics, lib, model types
  tokens/         # colors, radii, type scale, palette -> CSS vars (web) + TS theme (mobile)
```

### 2.2 What moves into `packages/core`, and the platform seams

Moves unchanged: `analytics/*` (queries, dashboard, buckets, compare, heatmap, likes, youtube, channelAttribution, protocol), `ingestion/*` minus the worker and client (normalize, detect, titleParse, prefixes, likesParse, progressText), `lib/*` minus `storage.ts` and `utils.ts` (format, geo, geocode, mbArtist, musicbrainz, iso, heat, mapZoom, palette), the pure halves of `state/origins.ts` (`originTargets`, `originFromLookups`, `isOriginStale`) and `state/filters.ts` (`resolveRange`), and `db/types.ts`. The existing Vitest suites move with their modules.

Only five browser APIs leak into that code today. Each becomes an injected port:

| Seam | Where today | Core port | Web adapter | Mobile adapter |
| --- | --- | --- | --- | --- |
| SHA-1 | `normalize.ts` row ids, `detect.ts` content signature | `sha1Hex(text)` | `crypto.subtle.digest` | `@noble/hashes` SHA-1 (pure JS, synchronous, runs inside the worker runtime) |
| File bytes | `File.text()` / `File.slice()` in the ingestion worker and `signatureOf` | `ByteSource { size, read(offset, length) }` | `Blob.slice().arrayBuffer()` | `expo-file-system` `FileHandle.readBytes` |
| Abort error | `new DOMException("Aborted", "AbortError")` in `musicbrainz.ts` | `abortError()` helper | same | same (Hermes does not guarantee a `DOMException` global) |
| Preferences | `localStorage` (import mode, origin opt-in) | `Prefs` get/set | `localStorage` | SQLite `settings` table |
| IDs | `crypto.randomUUID()` for snapshots | `newId()` | `crypto` | `expo-crypto` |

Row ids are SHA-1 hex over the same UTF-8 input on both platforms, so they are byte-identical: a dataset can move between web and phone without re-hashing (§6.9).

New core modules, written once and used by both platforms:

- `ingestion/arrayStream.ts` - the chunked splitter the blueprint deferred (§1.4 option 2), built on the string-aware brace matching that `detect.ts` `scanArrayPrefix` already has. Mandatory on mobile: a 100MB `JSON.parse` peaks at several hundred MB, which kills low-RAM Android devices.
- `ingestion/zip.ts` - a small central-directory zip reader over `ByteSource` (random access, Zip64, inflate via `fflate`). It extracts only `Takeout/**/history/watch-history*.json` and `playlists/*.csv` from a multi-GB Takeout archive without reading the rest. The web can accept `.zip` drops with the same code.
- `codec/datasetPack.ts` - versioned encode/decode of `StreamRecord[]` (header, string tables for artist/channel/title, columnar numbers). Round-trip property tests plus a golden test against the 120k fixture.
- `analytics/onThisDay.ts`, `analytics/widgets.ts` - pure functions behind the widget payloads (§5).

### 2.3 Threads

```
┌─ UI thread (native) ──────────────────────────────────────────────┐
│  tab bar, headers, sheets, gestures, Skia drawing, Reanimated       │
├─ RN runtime (JS thread) ──────────────────────────────────────────┤
│  React tree · file I/O pump (FileHandle) · SQLite · origin fetches  │
│  widget snapshots · never holds StreamRecord[]                      │
│        │ requests + ArrayBuffer chunks (worklets serializables)     │
├─ Worker runtime (react-native-worklets) ──────────────────────────┤
│  packages/core: split → parse → normalize → dedupe → merge          │
│  dataset in memory · dashboards · pack encode/decode                │
└────────────────────────────────────────────────────────────────────┘
```

- **The rule from web Phase 9/10 carries over: no aggregation and no row materialization on the RN runtime.** The RN runtime moves bytes and renders results. The `useDatasetStore.records` array the web keeps on its UI thread (for snapshot saves and origin ranking) does not exist on mobile: snapshots become pack-file copies and origin targets become a worker request.
- `analyticsClient.ts` (generation counter, 24-entry result cache, in-flight de-duplication) and `useAnalytics.ts` (keep the previous answer while refreshing) are ported nearly line for line. Only the transport changes, from `postMessage` to `runOnRuntimeAsync`.
- The protocol rule "must survive `structuredClone`" becomes "must be a worklets serializable". Plain objects, arrays, `Map`, `Set`, `ArrayBuffer` and typed arrays are all supported, so the existing request and result types work unchanged.
- **Primary:** worklets Bundle Mode, which lets the worker runtime import `packages/core` normally (third-party modules such as `date-fns` go on the `importForwarding` allow-list). **Fallback A:** `@ammarahmed/react-native-workers`, a real Web Worker API on its own Hermes runtime. It would let the web worker files port almost verbatim, but it is alpha (v1.1.0-alpha.0) and "leans on private React Native internals". **Fallback B:** legacy worklets with `'worklet'` directives on core functions (harmless no-op strings on web). M0 picks one with measurements.

### 2.4 Storage

```
<app data>/
  yta.db                 SQLite (WAL): meta, likes, snapshots, artist_origins, settings, pack_manifest
  packs/streams.pack     current dataset rows (codec v1)
  packs/snap-<id>.pack   one file per snapshot
```

- **Why packs and not a `streams` table:** reading 120k rows out of SQLite builds 120k objects on the JS thread, then copying them into the worker builds them again. That is the same 150ms+ `structuredClone` cost web Phase 10 removed, twice. A pack loads with a native read, one `ArrayBuffer` copy into the worker and a decode there. If the M0 spike shows the worker runtime can open SQLite directly, a plain `streams` table becomes an option again.
- **Commit protocol (replaces Dexie's single rw transaction):** the worker merges (`add` upserts by id, last writer wins; `replace` starts empty), encodes the new pack and returns it; the RN runtime writes `streams.pack.tmp`, commits meta + likes + `pack_manifest(generation, sha1)` in one SQLite transaction, then renames the file. At startup a validator compares the pack hash with the manifest and falls back to the previous generation on mismatch. All of a run lands or none of it does, as on web.
- **Snapshots** are pack copies (`File.copy`), instant at any size. "Replace" keeps its undo exactly as on web: snapshot first, then a destructive native confirm.
- **Eviction:** app sandboxes are not evicted, so `navigator.storage.persist()` has no mobile meaning. The storage card shows app data size and a backup setting instead. Android Auto Backup has a 25MB per-app quota, so pack files are excluded by backup rules and the explicit export (§6.9) covers moving devices.

### 2.5 Import flow (mobile)

1. **Get the files.** System picker with multi-select (`expo-document-picker`, which also reaches Google Drive and other providers through the OS picker, no Google API involved); "Open in" / share from Files, Mail, Drive or a browser download; or a whole Takeout `.zip`.
2. **Classify (preflight).** The RN runtime reads the first 512KB and the 64KB edges through `FileHandle` and ships the bytes to the worker, which runs the unchanged `classifyTakeoutText` and `contentSignature`. The staging list behaves exactly like web `ImportReview`: role badges, reasons, sizes, batch-position labels, identical-file collapse, remove per row, more files append.
3. **Import.** The RN runtime streams 4MB chunks to the worker with back-pressure (zip entries go through `fflate` inflate in the worker). The worker splits, parses, normalizes, dedupes and reports progress with the same `progressText` copy.
4. **Commit** (§2.4), then `invalidate`, and pages refetch.

### 2.6 Network

The origin lookup runs on the RN runtime: it is I/O-bound at 1 request per second, so it costs the JS thread nothing. The pure parts (`originTargets`, `originFromLookups`, TTL) come from core, and target ranking is a worker request. Unlike browsers, the app can send a meaningful `User-Agent` (app name, version, contact URL), which is what MusicBrainz asks API clients for. Long runs continue in the background where the OS allows it (§5). The toggle stays default ON per your earlier decision, but stores expect a disclosure: show a one-time sheet on first map open ("Artist names are sent to MusicBrainz and Open-Meteo, nothing else") whose default button keeps it on.

### 2.7 Moving the website into `apps/web` without breaking GitHub Pages

This happens in Phase M1, in its own PR, before any mobile code lands. The PR moves files and fixes paths only. The live site must keep working after every merge.

**Step 1 - Move the files.** Use `git mv` so `git log --follow` keeps history.

| Moves to `apps/web/` | Stays at the root |
| --- | --- |
| `src/`, `public/`, `tests/`, `scripts/`, `index.html`, `vite.config.ts`, `playwright.config.ts`, `components.json`, `tsconfig.json`, `tsconfig.app.json`, `tsconfig.node.json` | `.github/`, `docs/`, `README.md`, `CLAUDE.md`, `biome.json`, `bun.lock`, `.gitignore`, `package.json` (rewritten), `watch-history.json` (local, gitignored) |

The web dependencies move into `apps/web/package.json`, named `@musalytics/web`. The `@/*` alias in the web `tsconfig.json` keeps pointing at `./src/*`, now relative to `apps/web`, so no import changes. `scripts/verify-*.ts` default to `watch-history.json` in the current folder. They get the root path instead (`../../watch-history.json`), so the private file stays in one gitignored place. Later, `scripts/` and the unit tests move again with their modules into `packages/core`.

**Step 2 - Root `package.json` delegates.** The root scripts keep their names, so `CLAUDE.md`, the README and the workflow steps keep running the same commands:

```json
{
	"name": "musalytics",
	"private": true,
	"workspaces": ["apps/*", "packages/*"],
	"scripts": {
		"dev": "bun run --filter @musalytics/web dev",
		"build": "bun run --filter '@musalytics/web...' build",
		"preview": "bun run --filter @musalytics/web preview",
		"typecheck": "bun run --filter '*' typecheck",
		"test": "bun run --filter '*' test",
		"test:e2e": "bun run --filter @musalytics/web test:e2e",
		"golden": "bun run --filter @musalytics/web golden",
		"check": "biome check .",
		"format": "biome format --write ."
	}
}
```

`'@musalytics/web...'` builds the website and every workspace package it depends on (`packages/core`, `packages/tokens`), in dependency order. `bun install` at the root regenerates the single `bun.lock`.

**Step 3 - Workflows stay in `.github/workflows`, their paths change.** GitHub only reads workflows from `.github/workflows` at the repository root. A copy under `apps/web/.github` would never run. So the folder does not move, but every path inside the two files that points at the build output changes:

| File | Change |
| --- | --- |
| `deploy.yml` | `cp dist/index.html dist/404.html` becomes `cp apps/web/dist/index.html apps/web/dist/404.html` |
| `deploy.yml` | `upload-pages-artifact` `path: dist` becomes `path: apps/web/dist` |
| `deploy.yml` | `paths-ignore` gains `docs/**` and `apps/mobile/**`, so a mobile-only or docs-only commit does not redeploy the site. Changes to `packages/**` still redeploy, because the site is built from them |
| `ci.yml` | `upload-artifact` and `download-artifact` `path: dist` become `path: apps/web/dist` |
| `ci.yml` | `bunx playwright install --with-deps chromium` gets `working-directory: apps/web`, so it uses the Playwright version pinned by the web package |
| `ci.yml` | The failure report `path: playwright-report` becomes `path: apps/web/playwright-report` |
| `ci.yml` | New `mobile` job in M2 (Biome, `tsc`, Jest). It never touches Pages |

The `bun install --frozen-lockfile`, `check`, `typecheck`, `test` and `build` steps stay as they are, because the root scripts delegate (step 2). The Bun cache key keeps hashing the root `bun.lock`. The repository's Pages setting ("Source: GitHub Actions") does not change.

**Step 4 - Other root configs.**

- `biome.json`: `"!public"` becomes `"!apps/web/public"`. Keep `"!**/*.css"` (Tailwind v4 at-rules). Add `"!apps/mobile/ios"`, `"!apps/mobile/android"`, `"!**/.expo"` in M2.
- `.gitignore`: `dist/`, `node_modules/`, `test-results/` and `playwright-report/` already match at any depth. `src/.golden-baseline/` becomes `apps/web/src/.golden-baseline/`. Add `.expo/`, `apps/mobile/ios/` and `apps/mobile/android/` in M2 (generated by prebuild).
- `CLAUDE.md` and `README.md`: new paths. The commands stay the same.

**Step 5 - Verify before merging, and again after.**

1. Locally: `bun install`, `bun run check`, `bun run typecheck`, `bun run test`, `bun run build`, `bun run test:e2e`, `bun run golden` (output identical to `main`).
2. `bun run preview` serves `/YoutubeAnalytics/` with assets, and a deep link such as `/YoutubeAnalytics/music` loads.
3. The PR's `ci.yml` run is green. That proves the new artifact paths, since the e2e job only passes if it found `apps/web/dist`.
4. After merging, the `deploy.yml` run is green, and the live site plus a deep link load. If not, revert the merge commit: the previous deploy comes back on the next run.

**Step 6 - Rename the repository and the site URL (separate PR, after M1 is stable).** The Pages URL comes from the repository name. Renaming the repo to `Musalytics` moves the site to `https://raphvallee.github.io/Musalytics/`. GitHub redirects git and web URLs of a renamed repository, but you should assume the old Pages path stops serving, so old bookmarks and shared links would 404.

- Change `const BASE = "/YoutubeAnalytics/"` in `apps/web/vite.config.ts` to `"/Musalytics/"`. The router reads `import.meta.env.BASE_URL`, so `main.tsx` needs no change. The Playwright smoke test hardcodes `/YoutubeAnalytics/...` in its `page.goto` calls. Change those to a constant built from the same base.
- Update `REPO_URL` in `App.tsx`, the README links and `CLAUDE.md`, and the MusicBrainz `User-Agent` contact URL (§2.6).
- **Users keep their data.** IndexedDB belongs to the origin (`https://raphvallee.github.io`), not the path, so imported libraries, likes, snapshots and origins survive the URL change.
- Optional redirect for old links: after the rename, create a new, tiny repository named `YoutubeAnalytics` whose Pages site redirects every path to the same path under `/Musalytics/`. Trade-off: this ends GitHub's automatic redirect for the old repository URL, so old clone URLs stop working. Skip it if nobody has the old link.
- Alternative if you never want to touch the URL again: buy a custom domain (for example `musalytics.app`), set `BASE = "/"`, and add a `CNAME`. That also removes the repo name from the URL for good. It costs a yearly domain fee, and the site moves to a new origin, so existing users would have to re-import. Do it now or never.

---

## 3. Design system - same identity, native chrome

### 3.1 The split

| Brand content (looks like the website) | Native chrome (looks like the OS) |
| --- | --- |
| Near-black canvas, border-only cards with 10px radius | Tab bar (Liquid Glass on iOS 26+, Material bottom nav on Android) |
| Geist type, tabular numerals, Geist Mono in tables | Navigation bars, large titles, header search |
| White active pills for time presets | Menus (`UIMenu`, Material dropdown) |
| Leaderboard rows, gray share bars, stat tiles | Sheets (form sheet detents, Material modal bottom sheet) |
| Chart palette, axes, gridlines, heat ramp | Alerts and destructive confirms, date pickers, switches |
| Empty states and skeleton shimmer | iOS segmented controls, share sheet, haptics |

### 3.2 Tokens (from `src/index.css` `.dark`, the only theme the website ships)

| Token | Value | Use |
| --- | --- | --- |
| background | `#0a0a0a` (`oklch(0.145 0 0)`) | canvas |
| card / popover | `#171717` (`oklch(0.205 0 0)`) | sheets, tooltips, Android nav container |
| secondary / muted / accent | `#262626` (`oklch(0.269 0 0)`) | Android nav indicator, pressed rows (the web sidebar active state) |
| foreground | `#fafafa` | text |
| muted-foreground | `#a1a1a1` | labels, subtitles |
| primary | `#e5e5e5` on `#171717` | active pill, selected segment |
| border / input | white 10% / 15% | card outlines, inputs |
| destructive | `#ff6467` | Clear data, Replace |
| radius | 10px (`0.625rem`) | cards |
| series | `#3987e5 #d95926 #199e70 #c98500 #d55181 #008300 #9085e9 #e66767`, Other `#898781` | charts, entity-bound like web |
| heat ramp | `#184f95 #256abf #5598e7 #86b6ef`, empty `#232322` | calendar, map heat |
| chart axes | ticks `#898781`, grid `#2c2c2a`, axis `#383835` | all charts |

### 3.3 Type, icons, appearance

- **Geist + Geist Mono** bundled with `expo-font`, used for content and large titles. Native chrome keeps the system font (SF Pro, Roboto/Google Sans). Dynamic Type / font scale are honored, with a cap on dense rows.
- **Icons:** SF Symbols on iOS (`expo-symbols`), Material Symbols on Android. lucide stays web-only.
- **App icon:** the website still ships the default Vite favicon, so a brand mark has to be designed first. iOS 26 Liquid Glass icon with dark and tinted variants; Android adaptive icon with a monochrome layer for themed icons.
- **Appearance:** app content is dark, as on web (the site forces `class="dark"`). System surfaces (widgets, icon, notifications) follow the OS appearance. A light content theme can come later; the light tokens already exist in `index.css`.
- **Material You:** data colors never follow the wallpaper: the palette is CVD-validated and entity-bound. An optional "Match wallpaper colors" setting (off by default) may tint Android chrome and widgets via `@expo/ui`'s `useMaterialColors`.

### 3.4 Component map

| Web | iOS | Android |
| --- | --- | --- |
| Sidebar nav | NativeTabs (glass tab bar, SF Symbols) | NativeTabs (bottom navigation, pill indicator `#262626`) |
| `TimeFilterToolbar` (sticky) | Brand pill row under the large title + calendar button with a native menu | Material filter chips (brand colors) + date-range action |
| Custom date inputs | `UIDatePicker` range sheet | Material `DateRangePicker` (`@expo/ui` Compose, SDK 58) |
| `<select>` compare picker | Pull-down `UIMenu` | Material exposed dropdown menu |
| Absolute / Share, map modes | `UISegmentedControl` | Material segmented buttons |
| `ArtistDrawer` (right slide-over) | Form sheet, medium + large detents | Modal bottom sheet, predictive back |
| `window.confirm` | Destructive alert / action sheet | Material dialog |
| PNG button | Share button: share sheet, Save to Photos, Save to Files | Share button: Android sharesheet, save to gallery |
| Hover tooltips | Long-press scrub with selection haptics, tap to pin | Same, Android haptic constants |
| Legend hover-isolate | Tap a chip to isolate, tap again to clear | Same |
| Map wheel / drag / double-click / buttons | Pinch, pan, double-tap, reset button | Same |
| Wide tables (6-7 columns) | List rows (name, plays, secondary line) + "Sort by" menu; full table on iPad / landscape | Same, full table on tablets and unfolded foldables |

---

## 4. Feature parity matrix

Same = identical capability and interaction. Adapted = identical capability, touch-native interaction. Better = the phone does more. Alternative = the web mechanism is impossible on the platform; the replacement is named.

| Web feature | iOS | Android | Parity |
| --- | --- | --- | --- |
| Four sections: Music, Videos, World Map, Import | NativeTabs: Music, Videos, Map, Library | Same | Same |
| GitHub link in sidebar | Settings › About, opens in `SFSafariViewController` | Custom Tabs | Same |
| Dataset loads at start, skeletons while computing | Same, pack decode in worker | Same | Same |
| Time presets, year buttons, custom range, reset | Pills + native menu + native range picker | Chips + Material `DateRangePicker` | Adapted |
| Shared filter across Music and Videos | Same (Zustand store) | Same | Same |
| Music stat tiles (4) | 2×2 grid | 2×2 grid | Same |
| Favorite artists (rank, plays, est. time, likes, share bar, vs snap) | Rows + sort menu; every column reachable | Same | Adapted |
| Row opens artist profile | Form sheet; long-press context menu with preview | Bottom sheet; long-press menu | Better |
| Artist affinity chart with Brush zoom | Pinch / pan on the chart + range handle | Same | Adapted |
| Artist top tracks over time + top tracks table | Same in sheet | Same | Same |
| Snapshot compare picker, compare trend, delta column | Native menu, Skia trend, delta in rows | Same | Same |
| Taste over time, Absolute / Share, legend isolate | Segmented control, tap-isolate, scrub tooltip | Same | Adapted |
| Track eras | Same | Same | Same |
| Releases card | Not ported (dead on web, §0.4) | Not ported | n/a |
| Top tracks (25) | Same | Same | Same |
| Videos stat tiles, channels with first watch + unattributed footnote | Same, first watch as secondary line | Same | Same |
| Viewing trend, peak hours (peak in orange), weekdays | Same | Same | Same |
| Watch-time calendar with hover counts | Horizontal scroll, tap a day for count | Same | Adapted |
| World map: dots / heat / heat by plays | Segmented control, Skia | Same | Same |
| Map zoom and pan (wheel, drag, double-click, +/− buttons) | Pinch, pan, double-tap, reset button | Same | Adapted |
| Map hover tooltip per place | Tap a place: card with artists | Same | Adapted |
| Origins table with precision chips and MusicBrainz name-mismatch hint | Same | Same | Same |
| Origin lookup: toggle, run, cancel, progress, clear cache, TTL refresh | Settings + map header; background continuation best effort (§5) | Settings + map header; foreground service with progress notification | Better on Android, Alternative on iOS for long background runs |
| Drag and drop files onto the page | Not possible on iPhone in practice. Alternative: system picker (multi-select, Drive), Open in / share from Files, Mail, Safari downloads. iPad drag and drop in M10 | Not possible on phones. Alternative: picker, share target, "Open with" | Alternative |
| Drop a whole Takeout folder | Alternative, and better: import the Takeout `.zip` directly | Same | Better |
| Content-based classification, batch labels, identical-file collapse, remove row | Same (core code unchanged) | Same | Same |
| Add vs Replace, remembered choice, snapshot before replace, zero-row guard | Segmented control, destructive alert | Segmented buttons, dialog | Same |
| Progress copy (read / normalize / persist) | Same text from `progressText` | Same | Same |
| Post-import report (new, already imported, total, likes, skipped) | Same | Same | Same |
| Load example data | Bundled asset (works offline) | Same | Same |
| Imported dataset meta + Clear data | Same, destructive confirm | Same | Same |
| Liked playlist upload / clear | Picker or share; auto-routed from zip | Same | Same |
| Snapshots: save named, list, delete | Same, swipe to delete | Same, long-press to delete | Same |
| Browser storage card (usage, quota, eviction-protected) | Alternative: app data size + "Include in device backup" switch (eviction does not exist) | Same | Alternative |
| PNG export of any chart (12px margin, `#0d0d0d`) | Share sheet, Save to Photos, Save to Files | Sharesheet, save to gallery | Better |
| Keyboard navigation, focus rings, aria labels | VoiceOver labels, Dynamic Type, hardware keyboard on iPad | TalkBack labels, font scale | Adapted |
| Error boundary | Same, with a "Copy diagnostics" action | Same | Same |
| Data never leaves the device except the origin lookup | Same; App Store label "Data Not Collected" (see §9 caveat) | Same; Play data safety | Same |

---

## 5. Platform integration catalogue

### 5.1 iOS

| Feature | How | Status (Dec 2026) | Phase |
| --- | --- | --- | --- |
| Liquid Glass tab bar, SF Symbols, minimize on scroll | `expo-router` NativeTabs | Stable (SDK 58) | M2 |
| Large titles, glass header buttons, header search (artists, tracks, channels) | Native stack header options | Stable | M2, M5 |
| Form sheets with detents, glass sheet headers | Native stack `formSheet` | Stable (glass headers since SDK 55) | M5 |
| Context menus with previews on rows | Native context menu (`@expo/ui` SwiftUI or zeego) | Stable | M5 |
| Native date range picker, segmented controls, switches | `@expo/ui` SwiftUI | Stable (SDK 56) | M5-M8 |
| Haptics: selection ticks while scrubbing, success on import, warning on replace | `expo-haptics` | Stable | M5-M11 |
| Home Screen and Lock Screen widgets with timelines | `expo-widgets` (SwiftUI via `@expo/ui`) | Stable on iOS (SDK 56) | M10 |
| Open in / Copy to app for `.zip`, `.json`, `.csv` | Document types in app config | Stable (official path) | M4 |
| Share extension for the same types | `expo-sharing` receiving | **Experimental**; Apple does not officially support the way it opens the main app | M4, behind a flag |
| Background continuation of the origin lookup | Local Expo module wrapping `BGContinuedProcessingTask` (iOS 26+, system progress UI) | Apple API is new; forum reports of unpredictable expiry, so best effort, resume on next open | M7 |
| Siri, Shortcuts, Spotlight, Apple Intelligence ("Show my top artists in 2025", Spotlight finds "Khruangbin") | `expo-app-intents` | **Alpha** (SDK 58) | M10, gated |
| Home Screen quick actions (Import, On this day, World map) | `expo-quick-actions` (community, by Evan Bacon) | Compatibility confirmed up to SDK 56 in its README, verify for 58 | M10 |
| Face ID lock, blur in app switcher | `expo-local-authentication` + privacy overlay | Stable | M8 |
| iPad: sidebar + split view, desktop-like layout | NativeTabs sidebar adaptivity, `@expo/ui` `NavigationSplitView` (SDK 58) | Stable / new | M10 |
| Liquid Glass app icon (dark, tinted) | Icon Composer asset | Verify Expo config at M2 | M2 |

### 5.2 Android

| Feature | How | Status (Dec 2026) | Phase |
| --- | --- | --- | --- |
| Material bottom navigation, Material Symbols | NativeTabs | Stable (SDK 58) | M2 |
| Edge-to-edge | Default; mandatory when targeting Android 16 | Stable | M2 |
| Predictive back (sheets, stacks, back-to-home) | New native stack (react-native-screens 4.25+) | Experimental in SDK 56, re-check at M2 | M2 |
| Filter chips, segmented buttons, switches, dialogs, `DateRangePicker`, modal bottom sheet | `@expo/ui` Jetpack Compose | Stable (SDK 56), `DateRangePicker` added in SDK 58 | M5-M8 |
| Home screen widgets (Compose subset, Material colors, interactions) | `expo-widgets` with `enableAndroid` | Added in SDK 58, no stability label yet. Fallback: `react-native-android-widget` (renders views to an image) | M10 |
| Share target and "Open with" for zip / json / csv | `expo-sharing` intent filters (`ACTION_SEND`, `ACTION_SEND_MULTIPLE`) + `ACTION_VIEW` | Experimental (SDK 55) | M4 |
| Origin lookup in the background | Foreground service (`dataSync` type) with a progress notification; promoted to an Android 16 Live Update (`Notification.ProgressStyle`) when eligible | Platform APIs stable; no Expo wrapper, so a small local Kotlin module | M7 |
| App shortcuts (static, dynamic, pinnable) | `expo-quick-actions` | Same caveat as iOS | M10 |
| Themed (monochrome) icon, splash screen API | App config | Stable | M2 |
| Biometric lock, optional hide in recents | `expo-local-authentication`, `FLAG_SECURE` (off by default, it also blocks screenshots) | Stable | M8 |
| Large screens and foldables (navigation rail, two panes at 600dp+) | Responsive layout | Custom | M10 |
| Optional wallpaper-matched chrome | `useMaterialColors` | Stable (SDK 56) | M10 |

### 5.3 Considered and rejected

- **Live Activities / Dynamic Island:** there is no live event in a static export, and the continued-processing system UI already covers the only long task.
- **Apple Maps / Google Maps tiles for the world map:** tile loading is network traffic and breaks local-first. The map stays a bundled Skia render, like web.
- **Push notifications:** no server exists. The only notifications are local (lookup progress, import finished while backgrounded).
- **iCloud / Google Drive sync of the library:** possible later via CloudKit / Drive app folder, but it is a second network feature and needs its own decision. Explicit export (§6.9) covers moving devices for now.

---

## 6. Screens (see the mockups)

### 6.1 Music
Large title "Music" with the active range and play count underneath. Pill row (All time, 7 days, 30 days, 365 days, then dataset years), calendar button with a native menu (Custom range…, Reset, Compare with snapshot ›). 2×2 stat tiles. Cards in web order: Favorite artists, Compare (when a snapshot is selected), Taste over time (segmented Absolute / Share), Track eras, Top tracks. Every card header carries a share button where web has "PNG". Header search filters artists and tracks.

### 6.2 Artist sheet
Opens from a row tap (form sheet / bottom sheet; medium detent shows totals and the affinity chart, large shows everything). Totals line ("1,284 plays · est. 74h 54m · All time"), Play frequency with scrub tooltip and pinch zoom, Top tracks over time, Top tracks. Context menu on long-press: Open, Share card, Copy name.

### 6.3 Videos
Same header pattern. Stat tiles (Videos watched, Channels, Range), Top channels with first-watch secondary line and the unattributed footnote, Viewing trend, Watch-time calendar (horizontal scroll, newest month visible first), Peak viewing hours (peak orange), Day of week.

### 6.4 World Map
Title with "1,912 / 3,255 artists placed" or live progress with a stop button. Segmented Dots / Heat / Heat · plays. Pinch, pan, double-tap, reset. Tapping a place opens a small card (place, plays, artists). Below: Artist origins list with precision chips and mismatch hints. First open shows the lookup disclosure sheet (§2.6).

### 6.5 Library (the web Import page)
Import card (Choose files, Import Takeout .zip, Load example) and the staging list with role badges, per-row remove and the Add / Replace control. Then grouped rows: Imported dataset (meta + Clear data), Liked playlist, Snapshots, Artist origins. Gear button to Settings.

### 6.6 Settings (new on mobile, collects what web spreads over the Import page)
Artist origins (toggle, run now, cache, last updated, clear cache), Privacy (Face ID / biometric lock, hide in app switcher), Storage (app data size, device backup switch, export / import library), Widgets (data range), About (version, GitHub, licenses).

### 6.7 Empty state and onboarding
Three-step Takeout explainer (same steps as the README: "YouTube and YouTube Music" only, history as JSON, history only), a button that opens takeout.google.com in the in-app browser, then "Choose files" / "Load example".

### 6.8 Widgets and system surfaces
- **On this day** (small / medium, Lock Screen rectangular): "Dec 9 · 2024 · Khruangbin - Texas Sun · 6 plays". The worker precomputes 14 days of entries at each import, so the widget changes daily without the app running.
- **Top artists** (medium / large): all-time or a chosen year, bars in the brand palette.
- **Listening calendar** (large): the last full months of the export as a heat grid.
- Every widget carries "Data until Sep 5, 2026" so staleness is visible, never hidden.

### 6.9 Move library between devices (new, both platforms and web)
Export the current pack plus likes and origins as one file through the share sheet, import it on another phone or on the website. Row ids are identical everywhere (§2.2), so `add` mode merges cleanly.

---

## 7. Phased roadmap

Estimates are focused days for one developer.

### Phase M0 - Decisions and spikes (4-5 days)
- [ ] Confirm §1 decisions and answer §11 (iPad scope, preset anchoring, site URL).
- [ ] Check that "Musalytics" is free on both stores and in a basic trademark search; reserve the app records.
- [ ] Apple Developer Program + Google Play Console accounts; bundle id / package name `io.github.raphvallee.musalytics`; EAS project.
- [ ] Spike A, compute: worklets worker runtime runs core `musicDashboard` and `videoDashboard` over a 120k-row synthetic set on a low-end Android (4GB RAM) and an iPhone. Record cold and warm timings and JS-thread long tasks. Decide Bundle Mode vs fallback A vs fallback B.
- [ ] Spike B, storage: 120k rows load path, pack (native read + copy + decode in worker) vs SQLite read + copy. Also test whether the worker runtime can open SQLite directly.
- [ ] Spike C, charts: Skia stacked area (9 series × 60 months) with scrub at 60fps; world map with 180 country paths plus pinch zoom.
- [ ] Spike D, ingestion memory: streaming split of a 100MB synthetic export on the 4GB Android without OOM.
- [ ] Spike E, styling: Uniwind with the token package, or fall back to `StyleSheet`.
- [ ] **Checkpoint:** a measurements table appended to this doc, every proposed decision locked or changed with the reason.

### Phase M1 - Monorepo + `packages/core` (3-4 days, pure refactor, web behavior unchanged)
- [ ] PR 1, move only (§2.7 steps 1-5): `git mv` the website into `apps/web`; root `package.json` becomes the workspace root (`apps/*`, `packages/*`) with delegating scripts.
- [ ] PR 1: in `.github/workflows` (the folder stays at the root), point `deploy.yml` (404 fallback, Pages artifact) and `ci.yml` (build artifact, Playwright install and report) at `apps/web/`. Add `docs/**` and `apps/mobile/**` to the deploy `paths-ignore`.
- [ ] PR 1: Biome excludes, `.gitignore`, `CLAUDE.md`, `README.md` updated to the new paths.
- [ ] PR 1 checkpoint: CI green on the PR; after merge, the deploy run is green, and `https://raphvallee.github.io/YoutubeAnalytics/` plus a deep link load.
- [ ] PR 2: extract `packages/core` (§2.2) with the five ports; web adapters keep today's behavior.
- [ ] PR 2: move the unit tests with their modules; golden and verify scripts import from core.
- [ ] PR 2: pin one `react` version across the workspace (duplicate React breaks Metro) and add a check for it.
- [ ] PR 3, website rename (§2.7 step 6): title, header and README say Musalytics. Optionally rename the repo and switch `BASE` to `/Musalytics/` in the same PR, with the e2e paths built from the base.
- [ ] **Checkpoint:** `bun run check`, `typecheck`, `test`, `build`, `test:e2e` green; `bun run golden` reports identical analytics output; the Pages deploy serves the site at its current base path, deep links included.

### Phase M2 - Mobile shell (4-5 days)
- [ ] `apps/mobile` on Expo SDK 58 with Expo Router; NativeTabs (Music, Videos, Map, Library); stacks; Settings route.
- [ ] Token package wired; Geist and Geist Mono; dark canvas; SF Symbols / Material Symbols; brand components (Card, StatTile, Pill, ListRow, Skeleton).
- [ ] App icon (new brand mark), Liquid Glass icon variants, Android adaptive + monochrome icon, splash.
- [ ] Edge-to-edge, predictive back check, iOS scene lifecycle (required by the iOS 27 SDK), safe areas.
- [ ] Development builds through EAS for a physical iPhone and an Android device.
- [ ] CI: `mobile` job (Biome, `tsc`, Jest via `jest-expo`) in `ci.yml`.
- [ ] **Checkpoint:** dev builds install on both phones; tabs, headers and sheets look native; empty states render; CI green.

### Phase M3 - Engine: storage + worker (4-5 days)
- [ ] SQLite schema v1 + migrations; prefs; dataset pack codec with round-trip and golden tests in core.
- [ ] Worker runtime host; port of `analyticsClient` (generation, cache, de-dupe) and `useAnalytics`.
- [ ] Commit protocol with temp file, manifest hash and startup validator.
- [ ] **Checkpoint:** 120k-row synthetic dataset loads in under 1s on the reference Android with no JS-thread task over 50ms; dashboard results equal the web output for the same fixture (shared golden).

### Phase M4 - Import (6-8 days)
- [ ] Picker (multi-select), Takeout `.zip` reader, streaming splitter, classification preflight UI (staging list parity).
- [ ] Add / Replace with remembered choice, snapshot-before-replace, destructive confirm, zero-row guard.
- [ ] Progress UI with `progressText`; post-import report; example data asset; likes routed from the batch.
- [ ] iOS document types ("Open in"); Android intent filters; share extension behind a flag.
- [ ] Port the Playwright import specs to Maestro flows (same fixtures).
- [ ] **Checkpoint:** the real 23.5MB export imports on both phones with counts identical to web (56,300 kept, 39,744 music, 16,556 YouTube); a Takeout zip imports in one step; re-import in Add mode changes nothing.

### Phase M5 - Music (7-9 days)
- [ ] Filter bar (pills / chips, native menu, native range pickers), shared filter store.
- [ ] Stat tiles, artist rows with sort menu and delta column, compare picker and trend.
- [ ] Skia stacked area (Absolute / Share, tap-isolate legend, scrub tooltip), Track eras, Top tracks.
- [ ] Artist sheet with affinity chart (pinch / pan), eras, tracks; context menus; header search.
- [ ] Share-as-image on every card.
- [ ] **Checkpoint:** every number on Music matches web for All time, a year slice and a custom range on the same dataset.

### Phase M6 - Videos (4-5 days)
- [ ] Stat tiles, channel rows with first watch and footnote, trend line, Skia heatmap calendar, hour and weekday bars with peak highlight.
- [ ] **Checkpoint:** numbers match web; calendar respects the range (out-of-range cells blank, as on web).

### Phase M7 - World Map + origins (6-8 days)
- [ ] Skia map from the same projection (`geoEqualEarth`, 960×500 fit), dots / heat / heat-plays, land-clipped glow, pinch / pan / double-tap / reset, place card.
- [ ] Origins list with precision chips and mismatch hints.
- [ ] Lookup engine on the RN runtime (1 req/s, backoff, per-row persistence, TTL, cancel) with the first-run disclosure.
- [ ] Android foreground service + progress notification (+ Live Update when eligible); iOS continued-processing task, best effort, resume on open.
- [ ] **Checkpoint:** a full run against the real dataset survives backgrounding on Android and resumes cleanly on iOS without re-querying cached artists.

### Phase M8 - Library + Settings parity (3-4 days)
- [ ] Dataset meta card, Clear data, likes upload / clear, snapshots save / rename / delete.
- [ ] Settings: origins, privacy lock, app-switcher blur, storage and backup switch, About.
- [ ] **Checkpoint:** every control on the web Import page has a mobile home (checklist against `ImportView.tsx`).

### Phase M9 - Sharing and data portability (2-3 days)
- [ ] Chart image export (12px margin, `#0d0d0d`, 2x scale) to share sheet / Photos / Files.
- [ ] Library export / import file (mobile and web).
- [ ] **Checkpoint:** a library exported from the website imports on a phone and shows identical numbers.

### Phase M10 - OS integration (6-8 days)
- [ ] Widgets on both platforms (On this day, Top artists, Calendar) with precomputed timelines.
- [ ] Quick actions / app shortcuts; Spotlight + App Intents behind a flag while `expo-app-intents` is alpha.
- [ ] iPad split view and Android large-screen layouts; optional Material You chrome.
- [ ] Haptics pass.
- [ ] **Checkpoint:** widgets refresh after an import and change daily without opening the app; quick actions deep-link to the right tab.

### Phase M11 - Quality and release (5-6 days)
- [ ] Accessibility: VoiceOver / TalkBack chart summaries (same text as the web `aria-label`s), Dynamic Type, Reduce Motion.
- [ ] Performance budgets: cold start, tab switch, filter change at 120k rows (port of the web Phase 10 smoke).
- [ ] Maestro smoke in CI on an Android emulator for every PR; iOS on a nightly macOS job.
- [ ] Store assets, privacy declarations, TestFlight and Play internal testing, then production.
- [ ] **Checkpoint:** both store builds approved; crash-free beta week.

### Phase W1 - Bring the website to the same phone identity (3-5 days, optional, after M5)
- [ ] Responsive layout under 640px: bottom tab bar instead of the sidebar, chip-style filter row, row-style leaderboards.
- [ ] `.zip` import and library export / import on web (core code from M4 / M9).
- [ ] Remove the Releases card; apply the preset anchoring decision (§0.3).

**Total:** about 54-70 focused days for M0-M11, plus 3-5 for W1. The UI rewrite (M5-M7) is the largest block, as expected from §0.5.

---

## 8. Testing and CI

| Layer | Tool | Gate |
| --- | --- | --- |
| `packages/core` | Vitest (existing ~240 tests move here) + golden oracle scripts | Every PR |
| `apps/web` | Existing Vitest + Playwright | Every PR (unchanged) |
| `apps/mobile` units | Jest (`jest-expo`) + React Native Testing Library, run through `bun run` | Every PR |
| Mobile E2E | Maestro flows mirroring the Playwright smoke (import fixture, visit every tab, assert non-empty charts) | Android emulator on PRs, iOS nightly |
| Cross-platform equality | One golden fixture, results compared between web and mobile engines | Every PR touching core |
| Performance | 120k synthetic dataset, JS-thread long-task monitor in dev builds | Release checklist |

New gates go into `.github/workflows/ci.yml`, as the repo rules require.

---

## 9. Distribution

- **Accounts:** Apple Developer Program ($99/year), Google Play Console ($25 once).
- **Builds:** EAS Build (cloud macOS for iOS), EAS Submit, auto-incremented build numbers. EAS Update (over-the-air JS updates) is optional; it adds an Expo service dependency, so it is your call.
- **Privacy declarations:** no account, no tracking, no third-party SDKs. Caveat: the origin lookup sends artist names to MusicBrainz and Open-Meteo. Apple's "Data Not Collected" covers data that is not retained beyond servicing the request, but declare it carefully and keep the disclosure sheet; Google Play's data safety form needs the same care.
- **Review risks:** the app name and any YouTube marks (§0.2); screenshots must not show the YouTube logo.

---

## 10. Risks and spikes

| Risk | Likelihood | Impact | Mitigation |
| --- | --- | --- | --- |
| Worklets Bundle Mode unstable in production | Medium | High | Spike A; fallback A (react-native-workers) or B (`'worklet'` directives) |
| Low-RAM Android OOM on large exports | High without streaming | High | Streaming splitter is mandatory on mobile (Spike D) |
| Skia chart performance or gesture conflicts inside scroll views | Medium | Medium | Spike C; charts scrub only after a long-press, so vertical scroll keeps working |
| `expo-sharing` receiving stays experimental or breaks on a new iOS | Medium | Low | Document types ("Open in") are the official path; the share extension is behind a flag |
| `expo-widgets` Android immature | Medium | Low | `react-native-android-widget` fallback |
| `BGContinuedProcessingTask` expires unpredictably | Medium | Low | Lookups are resumable by design (per-row persistence) |
| Store rejection over naming / trademark | Low (renamed to Musalytics) | High | Name check in M0; no YouTube logo in screenshots |
| Pages deploy breaks after the move into `apps/web` | Medium | High | Move-only PR; artifact paths updated in both workflows; CI e2e runs on the moved build; revert the merge if the deploy fails (§2.7) |
| Old links 404 after a repo rename | High if renamed | Low | Optional redirect repo, or keep the old URL (§2.7 step 6). Users' data is unaffected |
| Duplicate React versions in the monorepo | Medium | Medium | Single pinned version + check script |
| Web regressions during core extraction | Low | High | M1 is a pure refactor gated by golden output + full web CI |

---

## 11. Open questions for you

1. ~~**Name:**~~ Answered: **Musalytics**, website included.
2. **iPad / tablets:** first-class in v1 (desktop-like split layout, M10) or later?
3. **Presets:** anchor relative presets to the export's last day on both platforms (§0.3)?
4. ~~**Monorepo:**~~ Answered: the website moves into `apps/web`, workflows updated so Pages keeps deploying (§2.7).
   - **Site URL:** keep `/YoutubeAnalytics/`, rename the repo to get `/Musalytics/` (old links 404 unless you add the redirect repo), or move to a custom domain (§2.7 step 6)?
5. **Origin lookup disclosure:** OK to show a one-time sheet that keeps your default ON?
6. **Light content theme:** wanted in v1, or dark-only like the website?

---

## 12. Sources (checked 2026-12-09)

- Expo SDK changelogs: [SDK 58](https://expo.dev/changelog/sdk-58), [SDK 57](https://expo.dev/changelog/sdk-57), [SDK 56](https://expo.dev/changelog/sdk-56), [SDK 55](https://expo.dev/changelog/sdk-55)
- Expo docs: [Native tabs](https://docs.expo.dev/router/advanced/native-tabs/), [expo-widgets](https://docs.expo.dev/versions/latest/sdk/widgets/), [expo-sharing (receiving)](https://docs.expo.dev/versions/latest/sdk/sharing/), [expo-file-system FileHandle](https://docs.expo.dev/versions/latest/sdk/filesystem/), [expo-sqlite](https://docs.expo.dev/versions/latest/sdk/sqlite/), [Monorepos](https://docs.expo.dev/guides/monorepos/), [Using Bun](https://docs.expo.dev/guides/using-bun/)
- [react-native-worklets: runOnRuntimeAsync, Bundle Mode, serializable types](https://docs.swmansion.com/react-native-worklets/docs/bundleMode/usage/)
- [react-native-workers (alpha)](https://github.com/ammarahm-ed/react-native-workers)
- [Victory Native XL](https://github.com/FormidableLabs/victory-native-xl)
- [Uniwind migration notes](https://docs.uniwind.dev/migration-from-nativewind.md), [NativeWind v5 release plan](https://github.com/nativewind/nativewind/discussions/1818)
- [expo-quick-actions](https://www.npmjs.com/package/expo-quick-actions), [react-native-android-widget (Expo)](https://saleksovski.github.io/react-native-android-widget/docs/tutorial/register-widget-expo)
- Apple [BGContinuedProcessingTask](https://developer.apple.com/tutorials/data/documentation/backgroundtasks/bgcontinuedprocessingtask.md) and [developer forum reports](https://developer.apple.com/forums/thread/805554)
- Android [progress-centric notifications](https://developer.android.com/about/versions/16/features/progress-centric-notifications), [Live Updates](https://developer.android.com/develop/ui/compose/notifications/live-update)
