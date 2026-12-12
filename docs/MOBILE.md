# Musalytics - Mobile App Plan (iOS + Android)

Version: 0.2 · 2026-12-10
Status: **Decided.** Every decision in §0 and §1 is locked. The only choices left open are the spike-gated ones in M0, and §1 fixes the default each one falls back to, so no phase waits for an answer. Library facts were checked against the Expo SDK 55-58 changelogs and current docs on 2026-12-09 (sources in §12).
Mockups: [`docs/mobile-mockups.html`](mobile-mockups.html) (open in a browser; one section per page, iOS left, Android right).

This document is the mobile counterpart of [`BLUEPRINT.md`](BLUEPRINT.md). The web app stays the reference implementation: every number the phone shows must be the number the website shows for the same dataset and range.

---

## 0. Settled decisions and why (read this first)

Each item was an open question in v0.1. The answer is final. Agents implement it as written and do not re-open it.

1. **Framework: React Native + Expo.** Only the logic layer is shared (ingestion, analytics and lib, about 3,000 lines plus about 240 tests). Every page, component and chart (about 3,500 lines of TSX, Recharts being DOM-only) is rebuilt. Capacitor was rejected: it would cost a fraction, but it gives a website in a box (web tab bar, web sheets, no system date pickers), and OS integration is the goal.
2. **Name: Musalytics**, on both stores, the home screen and the website. Apple (guideline 5.2) and Google Play (impersonation / IP policy) reject names that imply an official YouTube product. "For your Google Takeout YouTube history" belongs in the description, never the name. Before M0 ends, check that the name is free on the App Store, Google Play and in a basic trademark search.
3. **Bundle id / package name: `io.github.raphvallee.musalytics`.** Permanent once published.
4. **Website URL: the repository is renamed to `Musalytics` soon, and the site moves to `https://raphvallee.github.io/Musalytics/`.** Until then it stays at `/YoutubeAnalytics/`. No redirect repository and no custom domain. Users keep their data because IndexedDB belongs to the origin, not the path. Old links 404, which is accepted. Details in §2.7 step 6.
5. **Relative presets stay relative to today, on both platforms.** "Last 7 days" means the 7 days before now, exactly as on web today. Reason: importing is how you fill the holes in your history, and looking back should show the whole picture, not a zoom on whatever the last export covered. An empty range is honest, so its empty state says when the data ends ("No plays in this range. Your data ends Sep 5, 2026."). Widgets avoid "this week" content for the same reason: they use data that stays true on a static file ("On this day", all-time and per-year tops).
6. **The Releases card is deleted from web and not ported.** `MusicView` passes a constant empty list (`NO_RELEASES`); there is no data source and no writer.
7. **The website gets a phone layout in Phase W1, after M5.** Today the sidebar is a fixed `w-48` (192px) column, so the site is unusable at 390px. The app defines the phone layout first (Music page in M5), then the web copies it. "Same identity" means the visual language (near-black canvas, border-only cards, Geist, white active pills, the dataviz palette), and after W1 also the layout.
8. **Threads are the biggest technical risk, and the fallback is fixed in advance.** React Native has no Web Workers. The web moved analytics into a worker because a page mount blocked the UI thread for 200-800ms at 120k rows. The preferred mobile equivalent (worklets "Bundle Mode") is labelled *"unsupported and experimental"* in the Expo SDK 56 and 57 changelogs. M0 spikes it. If the spike does not clearly pass, the plan uses fallback B (§2.3) without asking.
9. **Testing: build both platforms, test on Android only until M11.** Development happens on Windows, which has no iOS Simulator. Every mobile PR builds an iOS Simulator artifact so iOS keeps compiling. Real iOS testing starts on a Mac in M11. The Apple Developer Program ($99/year) is joined at that point, not in M0. Google Play Console ($25 once) is opened in M0.
10. **Network features are ON by default and each one can be turned off in Settings, on mobile and on web.** The map is a core feature, so the artist-origin lookup runs without asking first. A one-time sheet on first map open says what is sent and where the switch is; it informs, it does not ask. When the lookup is off, every feature that depends on it shows an "Enable artist origin lookup" button. Details in §2.6.
11. **Updates: store releases only, no EAS Update, plus a minimum-version gate.** The app reads a static `version.json` from the website. Below the minimum supported version it blocks with a store button. Otherwise a newer version shows a dismissable banner. Offline, it never blocks. The check is on by default and has its own switch; turning it off also disables the block. Details in §6.10.
12. **v1 scope.** Dark content theme only. Tablets and foldables run the phone layout with a max content width. In v1: widgets, quick actions / app shortcuts, biometric lock with app-switcher blur, library export file. After v1: iPad split view and Android large-screen layouts, Siri / Spotlight / App Intents, Android "Match wallpaper colors", light theme, cloud sync (§5.4).

---

## 1. Locked Decisions

| Decision | Choice | Rationale |
| --- | --- | --- |
| Name | **Musalytics** (store name, home-screen name, website title). Bundle id / package name **`io.github.raphvallee.musalytics`** | Neutral name, no YouTube mark (§0.2) |
| Framework | **Expo SDK 58** (React Native 0.88, React 19.2, New Architecture only, Hermes V1), development builds, never Expo Go | Current SDK (released 2026-10-15). NativeTabs and toolbars are stable, `expo-widgets` is stable on iOS and gained Android, `@expo/ui` SwiftUI/Compose are stable. Native modules rule out Expo Go |
| Repo shape | **Bun workspaces monorepo**: `apps/web` (the current Vite app, moved with `git mv`), `apps/mobile` (Expo), `packages/core` (pure TS), `packages/tokens`. `.github/workflows` stays at the root with updated paths (§2.7) | Share the tested logic, not the UI. Expo auto-configures Metro for monorepos and EAS installs with Bun when `bun.lock` is present |
| Website URL | `/YoutubeAnalytics/` now, **`/Musalytics/` after the repo rename** (M1 PR 3). No redirect repo, no custom domain | Same origin, so users keep their data (§0.4) |
| Navigation | **Expo Router**: `NativeTabs` (Music, Videos, Map, Library) + native stacks + form sheets | System tab bar: Liquid Glass on iOS 26+, Material bottom navigation on Android |
| UI principle | **Native chrome, brand content** (§3.1) | Tab bar, headers, menus, sheets, alerts, pickers, switches are the OS's. Cards, leaderboards, stat tiles and charts are the brand's |
| Theme | **Dark content only in v1**, like the website. System surfaces follow the OS appearance | Light theme later, on both platforms together |
| Form factors | **Phones first.** Tablets and foldables run the phone layout with a max content width in v1 | Split view / nav rail are post-v1 (§5.4) |
| Styling | `packages/tokens` is the source of truth (generates web CSS variables and a mobile TS theme). Mobile uses **Uniwind** (Tailwind v4 classes) only if Spike E clearly passes, else **`StyleSheet` + tokens** | Same token names as the web shadcn theme. NativeWind v5 was still in preview in the last sources found |
| Charts | **`@shopify/react-native-skia` + `victory-native` (XL)** for line / area / bar; custom Skia for the heatmap calendar and the world map (d3-geo paths from the same `world-atlas` 110m file) | Recharts cannot run outside the DOM. Skia draws on the GPU and gestures run on the UI thread |
| Compute | **`react-native-worklets` worker runtime** hosting `packages/core`. Bundle Mode only if Spike A clearly passes, else **fallback B** (legacy worklets with `'worklet'` directives) | Same rule as web Phase 9/10: the thread that paints never aggregates |
| Storage | **`expo-sqlite`** for meta, likes, snapshot index, artist origins, settings. **Dataset packs** (versioned binary files) for stream rows and snapshot rows. A `streams` table replaces packs only if Spike B shows the worker can read SQLite directly and is faster | No per-row object creation on the JS thread (§2.4) |
| Spike rule | **An inconclusive spike takes the safest option**: fallback B for compute, packs for storage, `StyleSheet` for styling. The primary option needs a clear pass with numbers in the M0 measurements table | No phase stalls waiting for a decision |
| Time presets | **Relative to today**, identical to web. Empty ranges name the export's last day | §0.5 |
| Network | Two features, nothing else. Both **ON by default, each with its own switch in Settings**. (1) **Artist-origin lookup** (MusicBrainz + Open-Meteo), web and mobile, cached 6 months. (2) **Version check** (mobile only): one GET of a static `version.json` on the website, no user data sent. No analytics SDK, no crash reporter, no ads, no EAS Update | Amends locked decision #0 of the blueprint (§2.6, §6.10) |
| Updates | **Store releases only.** Minimum-version gate + dismissable "Update available" banner (§6.10) | No Expo service at runtime |
| Testing | **Build iOS and Android on every mobile PR; test on Android only** until M11. iOS testing on a Mac from M11 | Windows development machine (§0.9) |
| Accounts | **Google Play Console in M0. Apple Developer Program in M11**, when Mac testing starts | iOS Simulator builds need no paid account |
| Receiving files | **"Open in" / "Open with" document types always on.** Share extension (iOS) and share target (Android) built but **behind a flag, off by default** | Document types are the official path; `expo-sharing` receiving is experimental |
| Portability | **Library export file** (pack + likes + origins) on mobile and web. **No cloud sync** | No new network feature (§6.9) |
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
    public/version.json   # latest + minimum mobile versions, read by the update gate (§6.10)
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
│  widget snapshots · version check · never holds StreamRecord[]      │
│        │ requests + ArrayBuffer chunks (worklets serializables)     │
├─ Worker runtime (react-native-worklets) ──────────────────────────┤
│  packages/core: split → parse → normalize → dedupe → merge          │
│  dataset in memory · dashboards · pack encode/decode                │
└────────────────────────────────────────────────────────────────────┘
```

- **The rule from web Phase 9/10 carries over: no aggregation and no row materialization on the RN runtime.** The RN runtime moves bytes and renders results. The `useDatasetStore.records` array the web keeps on its UI thread (for snapshot saves and origin ranking) does not exist on mobile: snapshots become pack-file copies and origin targets become a worker request.
- `analyticsClient.ts` (generation counter, 24-entry result cache, in-flight de-duplication) and `useAnalytics.ts` (keep the previous answer while refreshing) are ported nearly line for line. Only the transport changes, from `postMessage` to `runOnRuntimeAsync`.
- The protocol rule "must survive `structuredClone`" becomes "must be a worklets serializable". Plain objects, arrays, `Map`, `Set`, `ArrayBuffer` and typed arrays are all supported, so the existing request and result types work unchanged.
- **Chosen by Spike A, with a fixed default:**
  - **Bundle Mode** (preferred, needs a clear pass): the worker runtime imports `packages/core` normally (third-party modules such as `date-fns` go on the `importForwarding` allow-list).
  - **Fallback B (default when the spike is inconclusive):** legacy worklets with `'worklet'` directives on core functions (harmless no-op strings on web).
  - **Chosen (Spike A, §13): fallback B.** How it is built: core carries no `'worklet'` directives (they would not cover `date-fns`, classes or module state). Instead `apps/mobile/scripts/build-engine.ts` (`bun run engine`) bundles `src/engine/worker/entry.ts` with the core code it imports into one 35KB script, committed as `engineSource.generated.ts` (CI fails when it is stale, `bun run engine:check`). The worker runtime's initializer evaluates it once with an indirect `eval` (legacy worklets already evaluate code strings on that runtime), and every call is a two-line worklet that forwards to `globalThis.__musalyticsEngine.engineCall`. The Jest golden runs the same bundle.
  - **Fallback A (only if both fail):** `@ammarahmed/react-native-workers`, a real Web Worker API on its own Hermes runtime. It would let the web worker files port almost verbatim, but it is alpha (v1.1.0-alpha.0) and "leans on private React Native internals".

### 2.4 Storage

```
<app data>/
  yta.db                 SQLite (WAL): meta, likes, snapshots, artist_origins, settings, pack_manifest
  packs/streams.pack     current dataset rows (codec v1)
  packs/snap-<id>.pack   one file per snapshot
```

- **Why packs and not a `streams` table:** reading 120k rows out of SQLite builds 120k objects on the JS thread, then copying them into the worker builds them again. That is the same 150ms+ `structuredClone` cost web Phase 10 removed, twice. A pack loads with a native read, one `ArrayBuffer` copy into the worker and a decode there. A plain `streams` table replaces packs only if Spike B shows the worker runtime can open SQLite directly and the result is faster; otherwise packs stay.
- **Commit protocol (replaces Dexie's single rw transaction):** the worker merges (`add` upserts by id, last writer wins; `replace` starts empty), encodes the new pack and returns it; the RN runtime writes `streams.pack.tmp`, commits meta + likes + `pack_manifest(generation, sha1)` in one SQLite transaction, then renames the file. At startup a validator compares the pack hash with the manifest and falls back to the previous generation on mismatch. All of a run lands or none of it does, as on web. As built in M3 (`apps/mobile/src/storage/commit.ts`): the previous pack is kept as `packs/streams.prev.pack`, the manifest keeps two generations, and each manifest row carries its dataset meta, so a fallback restores the meta that matches the rows. Likes are not versioned: a fallback keeps the newest likes.
- **Snapshots** are pack copies (`File.copy`), instant at any size. "Replace" keeps its undo exactly as on web: snapshot first, then a destructive native confirm.
- **Eviction:** app sandboxes are not evicted, so `navigator.storage.persist()` has no mobile meaning. The storage card shows app data size and a backup setting instead. Android Auto Backup has a 25MB per-app quota, so pack files are excluded by backup rules and the explicit export (§6.9) covers moving devices. Implementation (M8): the backup rules include only `files/backup/`. With "Include in device backup" on (off by default), the app keeps a `VACUUM INTO` copy of `yta.db` there, refreshed when the app goes to the background. That copy holds settings, likes and the origin cache. On a restored install the copy is moved into place before the database opens, and its dataset meta, pack manifest and snapshot rows are dropped, since their pack files were not backed up. On iOS the packs and the SQLite folder carry `isExcludedFromBackup` while the switch is off (local module `modules/backup-exclusion`).
- **Data format changes:** any change that an older build would misread (pack codec version, SQLite schema) raises `minimum` in `version.json` in the same release (§6.10).

### 2.5 Import flow (mobile)

1. **Get the files.** System picker with multi-select (`expo-document-picker`, which also reaches Google Drive and other providers through the OS picker, no Google API involved); "Open in" / "Open with" from Files, Mail, Drive or a browser download; or a whole Takeout `.zip`. The share extension / share target exists behind a flag, off by default.
2. **Classify (preflight).** The RN runtime reads the first 512KB and the 64KB edges through `FileHandle` and ships the bytes to the worker, which runs the unchanged `classifyTakeoutText` and `contentSignature`. The staging list behaves exactly like web `ImportReview`: role badges, reasons, sizes, batch-position labels, identical-file collapse, remove per row, more files append.
3. **Import.** The RN runtime streams 4MB chunks to the worker with back-pressure (zip entries go through `fflate` inflate in the worker). The worker splits, parses, normalizes, dedupes and reports progress with the same `progressText` copy.
4. **Commit** (§2.4), then `invalidate`, and pages refetch.

### 2.6 Network

**Artist-origin lookup: on by default, can be turned off, on both platforms.**

- The lookup is **ON by default**, because the map is a core feature and must work out of the box. This is already the web default.
- **One-time notice sheet** the first time the user opens a feature that needs origins (the Map tab, the origins list): it says the map places artists by looking up their names, that only artist names are sent to MusicBrainz and place names to Open-Meteo, and that it can be turned off in Settings. Buttons: "OK" (primary, the lookup keeps running) and "Turn off". The lookup starts right away, it does not wait for the sheet. On web the same copy appears as a dialog. Stores expect this disclosure.
- **Settings › Artist origins** holds the switch.
- **While the lookup is off**, every dependent feature shows an empty state with an "Enable artist origin lookup" button instead of its content (map, origins list, "placed" counter). Cached origins stay on disk and come back when it is turned on again.
- The lookup runs on the RN runtime: it is I/O-bound at 1 request per second, so it costs the JS thread nothing. The pure parts (`originTargets`, `originFromLookups`, TTL) come from core, and target ranking is a worker request. Unlike browsers, the app sends a meaningful `User-Agent` (app name, version, contact URL), which is what MusicBrainz asks API clients for. Long runs continue in the background where the OS allows it (§5).

**Version check (mobile only).** One GET of `version.json` from the website on launch and on return to foreground (at most once per 24h), no identifiers and no user data. ON by default, with its own switch ("Check for updates", Settings › About), separate from the lookup switch. Turning it off stops the check and disables the minimum-version block (§6.10).

`BLUEPRINT.md` locked decision #0 and the `CLAUDE.md` "one network feature" sentence are updated to name these two features when M8 lands.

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
| `ci.yml` | New `mobile` job in M2 (Biome, `tsc`, Jest, Android build, iOS Simulator build). It never touches Pages |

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

**Step 6 - Rename the repository to `Musalytics` (decided; M1 PR 3, may land any time after PR 1).** The Pages URL comes from the repository name, so the site moves to `https://raphvallee.github.io/Musalytics/`. GitHub redirects git and web URLs of a renamed repository, but the old Pages path stops serving.

- Change `const BASE = "/YoutubeAnalytics/"` in `apps/web/vite.config.ts` to `"/Musalytics/"`. The router reads `import.meta.env.BASE_URL`, so `main.tsx` needs no change. The Playwright smoke test hardcodes `/YoutubeAnalytics/...` in its `page.goto` calls. Change those to a constant built from the same base.
- Update `REPO_URL` in `App.tsx`, the README links and `CLAUDE.md`, and the MusicBrainz `User-Agent` contact URL (§2.6).
- Rename the repository in GitHub settings in the same step as merging the PR, then confirm the deploy run is green and `/Musalytics/` plus a deep link load.
- **Users keep their data.** IndexedDB belongs to the origin (`https://raphvallee.github.io`), not the path, so imported libraries, likes, snapshots and origins survive the URL change.
- **Not done:** no redirect repository named `YoutubeAnalytics` (it would end GitHub's automatic redirect for old clone URLs), and no custom domain (a new origin would force every user to re-import). Old `/YoutubeAnalytics/` links 404, which is accepted.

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
- **Appearance (decided):** app content is dark-only in v1, as on web (the site forces `class="dark"`). System surfaces (widgets, icon, notifications) follow the OS appearance. A light content theme is post-v1 and ships on web and mobile together; the light tokens already exist in `index.css`.
- **Material You:** data colors never follow the wallpaper: the palette is CVD-validated and entity-bound. The optional "Match wallpaper colors" setting for Android chrome and widgets is post-v1.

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
| Wide tables (6-7 columns) | List rows (name, plays, secondary line) + "Sort by" menu, on every device in v1. Full tables on iPad / landscape are post-v1 | Same; full tables on tablets and foldables are post-v1 |

---

## 4. Feature parity matrix

Same = identical capability and interaction. Adapted = identical capability, touch-native interaction. Better = the phone does more. Alternative = the web mechanism is impossible on the platform; the replacement is named.

| Web feature | iOS | Android | Parity |
| --- | --- | --- | --- |
| Four sections: Music, Videos, World Map, Import | NativeTabs: Music, Videos, Map, Library | Same | Same |
| GitHub link in sidebar | Settings › About, opens in `SFSafariViewController` | Custom Tabs | Same |
| Dataset loads at start, skeletons while computing | Same, pack decode in worker | Same | Same |
| Time presets (relative to today), year buttons, custom range, reset | Pills + native menu + native range picker; empty ranges name the export's last day | Chips + Material `DateRangePicker` | Adapted |
| Shared filter across Music and Videos | Same (Zustand store) | Same | Same |
| Music stat tiles (4) | 2×2 grid | 2×2 grid | Same |
| Favorite artists (rank, plays, est. time, likes, share bar, vs snap) | Rows + sort menu; every column reachable | Same | Adapted |
| Row opens artist profile | Form sheet; long-press context menu with preview | Bottom sheet; long-press menu | Better |
| Artist affinity chart with Brush zoom | Pinch / pan on the chart + range handle | Same | Adapted |
| Artist top tracks over time + top tracks table | Same in sheet | Same | Same |
| Snapshot compare picker, compare trend, delta column | Native menu, Skia trend, delta in rows | Same | Same |
| Taste over time, Absolute / Share, legend isolate | Segmented control, tap-isolate, scrub tooltip | Same | Adapted |
| Track eras | Same | Same | Same |
| Releases card | Not ported; deleted from web too (§0.6) | Not ported | n/a |
| Top tracks (25) | Same | Same | Same |
| Videos stat tiles, channels with first watch + unattributed footnote | Same, first watch as secondary line | Same | Same |
| Viewing trend, peak hours (peak in orange), weekdays | Same | Same | Same |
| Watch-time calendar with hover counts | Horizontal scroll, tap a day for count | Same | Adapted |
| World map: dots / heat / heat by plays | Segmented control, Skia | Same | Same |
| Map zoom and pan (wheel, drag, double-click, +/− buttons) | Pinch, pan, double-tap, reset button | Same | Adapted |
| Map hover tooltip per place | Tap a place: card with artists | Same | Adapted |
| Origins table with precision chips and MusicBrainz name-mismatch hint | Same | Same | Same |
| Origin lookup: toggle, run, cancel, progress, clear cache, TTL refresh | ON by default, switch in Settings; one-time notice sheet; "Enable" button on dependent features while off (same on web after W1); map header; background continuation best effort (§5) | Same default and switch; foreground service with progress notification | Better on Android, Alternative on iOS for long background runs |
| Drag and drop files onto the page | Not possible on iPhone in practice. Alternative: system picker (multi-select, Drive), "Open in" from Files, Mail, Safari downloads. iPad drag and drop is post-v1 | Not possible on phones. Alternative: picker, "Open with" | Alternative |
| Drop a whole Takeout folder | Alternative, and better: import the Takeout `.zip` directly | Same | Better |
| Content-based classification, batch labels, identical-file collapse, remove row | Same (core code unchanged) | Same | Same |
| Add vs Replace, remembered choice, snapshot before replace, zero-row guard | Segmented control, destructive alert | Segmented buttons, dialog | Same |
| Progress copy (read / normalize / persist) | Same text from `progressText` | Same | Same |
| Post-import report (new, already imported, total, likes, skipped) | Same | Same | Same |
| Load example data | Bundled asset (works offline) | Same | Same |
| Imported dataset meta + Clear data | Same, destructive confirm | Same | Same |
| Liked playlist upload / clear | Picker or "Open in"; auto-routed from zip | Same | Same |
| Snapshots: save named, list, delete | Same, swipe to delete | Same, long-press to delete | Same |
| Browser storage card (usage, quota, eviction-protected) | Alternative: app data size + "Include in device backup" switch (eviction does not exist) | Same | Alternative |
| PNG export of any chart (12px margin, `#0d0d0d`) | Share sheet, Save to Photos, Save to Files | Sharesheet, save to gallery | Better |
| Keyboard navigation, focus rings, aria labels | VoiceOver labels, Dynamic Type | TalkBack labels, font scale | Adapted |
| Error boundary | Same, with a "Copy diagnostics" action | Same | Same |
| Data never leaves the device except the origin lookup | Same, plus the anonymous version check (§6.10); App Store label "Data Not Collected" (see §9 caveat) | Same; Play data safety | Same |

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
| Share extension for the same types | `expo-sharing` receiving | **Experimental**; Apple does not officially support the way it opens the main app | M4, behind a flag, off by default |
| Background continuation of the origin lookup | Local Expo module wrapping `BGContinuedProcessingTask` (iOS 26+, system progress UI) | Apple API is new; forum reports of unpredictable expiry, so best effort, resume on next open | M7 |
| Home Screen quick actions (Import, On this day, World map) | `expo-quick-actions` (community, by Evan Bacon) | README lists up to SDK 54; verified on SDK 58 in M10 | M10 |
| Face ID lock, blur in app switcher | `expo-local-authentication` + privacy overlay | Stable | M8 |
| Liquid Glass app icon (dark, tinted) | Icon Composer asset | Verify Expo config at M2 | M2 |

### 5.2 Android

| Feature | How | Status (Dec 2026) | Phase |
| --- | --- | --- | --- |
| Material bottom navigation, Material Symbols | NativeTabs | Stable (SDK 58) | M2 |
| Edge-to-edge | Default; mandatory when targeting Android 16 | Stable | M2 |
| Predictive back (sheets, stacks, back-to-home) | New native stack (react-native-screens 4.25+) | Experimental in SDK 56, re-check at M2 | M2 |
| Filter chips, segmented buttons, switches, dialogs, `DateRangePicker`, modal bottom sheet | `@expo/ui` Jetpack Compose | Stable (SDK 56), `DateRangePicker` added in SDK 58 | M5-M8 |
| Home screen widgets (Compose subset, Material colors, interactions) | `expo-widgets` with `enableAndroid` | Added in SDK 58, no stability label yet. Fallback: `react-native-android-widget` (renders views to an image) | M10 |
| "Open with" for zip / json / csv | `ACTION_VIEW` intent filters | Stable | M4 |
| Share target for the same types | `expo-sharing` intent filters (`ACTION_SEND`, `ACTION_SEND_MULTIPLE`) | Experimental (SDK 55) | M4, behind a flag, off by default |
| Origin lookup in the background | Foreground service (`dataSync` type) with a progress notification; promoted to an Android 16 Live Update (`Notification.ProgressStyle`) when eligible | Platform APIs stable; no Expo wrapper, so a small local Kotlin module | M7 |
| App shortcuts (static, dynamic, pinnable) | `expo-quick-actions` | Same caveat as iOS | M10 |
| Themed (monochrome) icon, splash screen API | App config | Stable | M2 |
| Biometric lock, optional hide in recents | `expo-local-authentication`, `FLAG_SECURE` (off by default, it also blocks screenshots) | Stable | M8 |

### 5.3 Rejected

- **Live Activities / Dynamic Island:** there is no live event in a static export, and the continued-processing system UI already covers the only long task.
- **Apple Maps / Google Maps tiles for the world map:** tile loading is network traffic and breaks local-first. The map stays a bundled Skia render, like web.
- **Push notifications:** no server exists. The only notifications are local (lookup progress, import finished while backgrounded).
- **iCloud / Google Drive sync of the library:** a second data-carrying network feature. The library export file (§6.9) covers moving devices.
- **EAS Update (over-the-air JS updates):** the app would call an Expo server at launch. Store releases plus the minimum-version gate (§6.10) cover the need.
- **Custom domain and redirect repository for the website** (§2.7 step 6).

### 5.4 Post-v1 (planned, not in M0-M11)

- iPad split view, sidebar and full tables (`@expo/ui` `NavigationSplitView`); iPad drag and drop of files.
- Android large screens and foldables: navigation rail, two panes at 600dp+.
- Siri, Shortcuts, Spotlight, Apple Intelligence via `expo-app-intents` (alpha in SDK 58).
- Android "Match wallpaper colors" (`useMaterialColors`), off by default.
- Light content theme, on web and mobile together.
- Turning the share extension / share target flag on by default once `expo-sharing` receiving is stable.

---

## 6. Screens (see the mockups)

### 6.1 Music
Large title "Music" with the active range and play count underneath. Pill row (All time, 7 days, 30 days, 365 days, then dataset years), calendar button with a native menu (Custom range…, Reset, Compare with snapshot ›). Presets count back from today; an empty range says when the data ends. 2×2 stat tiles. Cards in web order: Favorite artists, Compare (when a snapshot is selected), Taste over time (segmented Absolute / Share), Track eras, Top tracks. Every card header carries a share button where web has "PNG". Header search filters artists and tracks.

### 6.2 Artist sheet
Opens from a row tap (form sheet / bottom sheet; medium detent shows totals and the affinity chart, large shows everything). Totals line ("1,284 plays · est. 74h 54m · All time"), Play frequency with scrub tooltip and pinch zoom, Top tracks over time, Top tracks. Context menu on long-press: Open, Share card, Copy name.

### 6.3 Videos
Same header pattern. Stat tiles (Videos watched, Channels, Range), Top channels with first-watch secondary line and the unattributed footnote, Viewing trend, Watch-time calendar (horizontal scroll, newest month visible first), Peak viewing hours (peak orange), Day of week.

### 6.4 World Map
The lookup starts on first open, and the one-time notice sheet appears over the map (§2.6). If the user turned the lookup off, the tab shows an empty state with an "Enable artist origin lookup" button. Otherwise: title with "1,912 / 3,255 artists placed" or live progress with a stop button. Segmented Dots / Heat / Heat · plays. Pinch, pan, double-tap, reset. Tapping a place opens a small card (place, plays, artists). Below: Artist origins list with precision chips and mismatch hints.

### 6.5 Library (the web Import page)
Import card (Choose files, Import Takeout .zip, Load example) and the staging list with role badges, per-row remove and the Add / Replace control. Then grouped rows: Imported dataset (meta + Clear data), Liked playlist, Snapshots, Artist origins, Export library. Gear button to Settings.

### 6.6 Settings (new on mobile, collects what web spreads over the Import page)
Artist origins (switch, on by default; run now, cache, last updated, clear cache), Privacy (Face ID / biometric lock, hide in app switcher), Storage (app data size, device backup switch, export / import library), Widgets (data range), About (version, update status, "Check for updates" switch on by default, GitHub, licenses).

### 6.7 Empty state and onboarding
Three-step Takeout explainer (same steps as the README: "YouTube and YouTube Music" only, history as JSON, history only), a button that opens takeout.google.com in the in-app browser, then "Choose files" / "Load example".

### 6.8 Widgets and system surfaces
- **On this day** (small / medium, Lock Screen rectangular): "Dec 9 · 2024 · Khruangbin - Texas Sun · 6 plays". The worker precomputes 14 days of entries at each import, so the widget changes daily without the app running.
- **Top artists** (medium / large): all-time or a chosen year, bars in the brand palette.
- **Listening calendar** (large): the last full months of the export as a heat grid.
- Every widget carries "Data until Sep 5, 2026" so staleness is visible, never hidden.

### 6.9 Move library between devices (both platforms and web)
Export the current pack plus likes and origins as one file through the share sheet (web: a download), import it on another phone or on the website. Row ids are identical everywhere (§2.2), so `add` mode merges cleanly. No cloud sync.

### 6.10 Update gate (mobile)
- **Source:** `apps/web/public/version.json`, deployed with the website, e.g. `{ "latest": "1.4.0", "minimum": "1.2.0", "ios": "<App Store URL>", "android": "<Play URL>" }`. A release bumps `latest`. A release that changes a data format an older build would misread (pack codec, SQLite schema, export file) also bumps `minimum`. The library export file (`packages/core/src/codec/libraryFile.ts`, `LIBRARY_FILE_VERSION`) is such a data format: a build refuses a file whose version is newer than its own with an "Update Musalytics" message, so a version bump ships with a raised `minimum`.
- **Switch:** "Check for updates" in Settings › About, ON by default. When off, no request is made, the banner never shows and the blocking view is lifted, including a cached block.
- **Check:** on launch and on return to foreground, at most once per 24h, with a short timeout. The last answer is cached in SQLite. A build that is currently blocked checks on every launch and foreground, without the 24h wait, so lowering `minimum` frees it on the next open.
- **Installed version below `minimum`:** full-screen blocking view ("This version can no longer read your library safely. Update to continue.") with a button to the store page. No dismiss.
- **Installed version below `latest` only:** dismissable "Update available" banner at the top of the Library tab, shown again after 7 days.
- **Offline, timeout or malformed file:** never blocks. The cached answer still applies, so a build already known to be below `minimum` stays blocked offline.

---

## 7. Phased roadmap

Estimates are focused days for one developer.

### Phase M0 - Accounts and spikes (4-5 days)
- [ ] Check that "Musalytics" is free on both stores and in a basic trademark search. (human: search Play, the App Store and a trademark register before creating the store records)
- [ ] Google Play Console account; reserve the package name `io.github.raphvallee.musalytics`; EAS project. (Apple Developer Program waits until M11, §0.9.) (human: create the Play Console account and app, `eas login` + `eas init`)
- [x] Spike A, compute: worklets worker runtime runs core `musicDashboard` and `videoDashboard` over a 120k-row synthetic set on a low-end Android (4GB RAM). Record cold and warm timings and JS-thread long tasks. Bundle Mode only on a clear pass; otherwise fallback B (§2.3). (evidence: dev route `musalytics://dev/engine`, numbers in §13. Bundle Mode ran but was not a clear pass (Metro "Failed to get the SHA-1" errors without a Metro patch, no speed gain). Selected: fallback B, as a pre-bundled engine evaluated on a legacy worker runtime (§2.3). Caveat: emulator only; human: re-measure on a real 4GB Android)
- [x] Spike B, storage: 120k rows load path, pack (native read + copy + decode in worker) vs SQLite read + copy. Also test whether the worker runtime can open SQLite directly. Packs unless SQLite is clearly faster from the worker. (evidence: §13; pack 0.7s vs SQLite 27s, and the worker runtime has no `expo` / TurboModule globals, so it cannot open SQLite. Selected: packs)
- [x] Spike C, charts: Skia stacked area (9 series × 60 months) with scrub at 60fps; world map with 180 country paths plus pinch zoom. (evidence: dev route `apps/mobile/app/dev/charts.tsx`, commit `feat(mobile): add dev-only Skia charts spike screen (M0 spike C)`; numbers in §13. Selected: Skia + victory-native. Caveat: measured on the Pixel_10_Pro emulator only; human: re-measure on a real low-end Android)
- [x] Spike D, ingestion memory: streaming split of a 100MB synthetic export on the 4GB Android without OOM. (evidence: §13; 100.1MB in 26 FileHandle chunks of 4MB, 316,000 rows normalized and kept, no OOM, peak 783-806MB total PSS in a debug build. Caveat: emulator only; human: re-run on a real 4GB Android)
- [x] Spike E, styling: Uniwind with the token package on a clear pass, otherwise `StyleSheet`. (evidence: Uniwind 1.14.1 trial rendered on Android but was not a clear pass, see §13; trial reverted, not committed. Selected: `StyleSheet` + tokens)
- [ ] Spikes A-E also produce an EAS iOS Simulator build, to prove each library compiles for iOS. (iOS in M11, needs Mac or EAS: the `ios` CI job builds for the Simulator on every mobile PR, not yet run on GitHub; human: push the branch and check it, or `eas build --profile development-simulator --platform ios`)
- [x] **Checkpoint:** a measurements table appended to this doc, with the option each spike selected under the spike rule (§1). (evidence: §13 covers A-E. Every number is from the Pixel_10_Pro emulator; the real-device re-run is a human follow-up)

### Phase M1 - Monorepo + `packages/core` (3-4 days, pure refactor, web behavior unchanged)
- [x] PR 1, move only (§2.7 steps 1-5): `git mv` the website into `apps/web`; root `package.json` becomes the workspace root (`apps/*`, `packages/*`) with delegating scripts. (evidence: commit `refactor: move website into apps/web bun workspace`; check, typecheck, test, build, test:e2e 16/16 green; `bun run preview` served `/YoutubeAnalytics/` and `/YoutubeAnalytics/music` with 200 and assets 200. Deviation: `@types/geojson` and `@types/topojson-specification` became direct web devDependencies, the workspace install no longer hoists them)
- [x] PR 1: in `.github/workflows` (the folder stays at the root), point `deploy.yml` (404 fallback, Pages artifact) and `ci.yml` (build artifact, Playwright install and report) at `apps/web/`. Add `docs/**` and `apps/mobile/**` to the deploy `paths-ignore`. (evidence: same commit; not yet run on GitHub, see the PR 1 checkpoint)
- [x] PR 1: Biome excludes, `.gitignore`, `CLAUDE.md`, `README.md` updated to the new paths. (evidence: `!apps/web/public`, golden baseline path, docs paths; `bun run check` green)
- [ ] PR 1 checkpoint: CI green on the PR; after merge, the deploy run is green, and `https://raphvallee.github.io/YoutubeAnalytics/` plus a deep link load. (human: push the branch, open the PR, watch `ci.yml`, merge, then check the deploy run and the live site; all local gates are green)
- [x] PR 2: extract `packages/core` (§2.2) with the five ports; web adapters keep today's behavior. (evidence: commit `refactor(core): extract platform-free logic into packages/core`; core compiles with `lib: ["ES2023"]` and no DOM, `src/env.d.ts` lists the only globals; ports in `packages/core/src/ports.ts`, web adapters in `apps/web/src/lib/ports.ts`; `crypto.subtle` and the `@noble/hashes` adapter give identical ids on all 56,300 real rows; golden 146/146 identical to `main`. Also moved: `analytics/releases.ts` (still used by the web Releases card until §0.6 removes it). New core modules from §2.2 landed in `feat(core): add streaming, zip, pack and widget modules`; `scripts/verify-pack.ts` splits the real 23.6MB export in 4MB chunks identically to `JSON.parse` and round-trips its 56,300 rows through a 9.97MB pack)
- [x] PR 2: move the unit tests with their modules; golden and verify scripts import from core. (evidence: core 251 tests, web 24, tokens 3; scripts live in `packages/core/scripts`; `bun run golden` PASS 146/146 vs `main`, verify-ingest / verify-analytics / verify-youtube OK on the real file passed by path. Deviation: the 120k-row pack golden is a deterministic synthetic 20k-row fixture with a pinned SHA-1, since no real fixture is in git)
- [x] PR 2: pin one `react` version across the workspace (duplicate React breaks Metro) and add a check for it. (evidence: `react` / `react-dom` pinned to 19.2.8; `scripts/check-single-react.ts` runs in `bun run check` and fails on a range or a second resolved copy)
- [ ] PR 3, website rename (§2.7 step 6): title, header and README say Musalytics; repo renamed to `Musalytics`; `BASE` becomes `/Musalytics/`, with the e2e paths built from the base. Can land any time after PR 1. (done: title, header and README say Musalytics; `BASE` is one constant in `apps/web/site.ts` used by `vite.config.ts` and all 21 e2e `page.goto` calls. human: rename the repo, then flip `BASE` to `/Musalytics/` and update the literal `REPO_URL` in `App.tsx` and the README links in the same change)
- [ ] **Checkpoint:** `bun run check`, `typecheck`, `test`, `build`, `test:e2e` green; `bun run golden` reports identical analytics output; the Pages deploy serves the site at its base path (`/Musalytics/` once PR 3 lands), deep links included. (local part done: all five gates green, golden PASS 146/146 vs `main`, local preview serves base path and deep links. human: the live Pages deploy)

### Phase M2 - Mobile shell (4-5 days)
- [x] `apps/mobile` on Expo SDK 58 with Expo Router; NativeTabs (Music, Videos, Map, Library); stacks; Settings route. (evidence: commit `feat(mobile): add Expo SDK 58 shell with native tabs and brand components`; expo 58.1.2, RN 0.88.2, expo-router 58.0.35, `expo-dev-client`; routes in `apps/mobile/app`, one native stack per tab, Settings and `artist/[key]` as form sheets; the Settings Developer footer renders `formatDuration` from `@musalytics/core`, proving core imports at runtime. Deviation: React moved to 19.3.0 across the workspace, required by RN 0.88; single-react check green. Android verified; iOS in M11)
- [x] Token package wired; Geist and Geist Mono; dark canvas; SF Symbols / Material Symbols; brand components (Card, StatTile, Pill, ListRow, Skeleton, EmptyState). (evidence: `apps/mobile/src/theme` re-exports `@musalytics/tokens`; Geist / Geist Mono via `@expo-google-fonts` loaded with `useFonts` behind the splash (runtime load, not the config plugin); `expo-symbols` with SF + Material names; components in `apps/mobile/src/components` with 7 RNTL tests; gallery at `musalytics://dev/components`; empty states on all four tabs, Takeout explainer on Music and Library. Android verified; iOS in M11)
- [x] App icon (new brand mark), Liquid Glass icon variants, Android adaptive + monochrome icon, splash. (evidence: commit `feat(mobile): add brand mark, app icons and splash`; SVG sources in `apps/mobile/assets/brand`, PNGs from `bun run icons`; iOS light / dark / tinted icon PNGs in `app.json`; adaptive foreground + monochrome layers; `expo-splash-screen` on `#0a0a0a`. Deviation: no Icon Composer `.icon` file (needs a Mac; human: author it in M11). Android verified; iOS in M11)
- [x] Edge-to-edge, predictive back check, iOS scene lifecycle (required by the iOS 27 SDK), safe areas, max content width on tablets. (evidence: prebuild sets `edgeToEdgeEnabled=true`; `predictiveBackGestureEnabled: true` in `app.json`, back gesture closes sheets and stacks on the emulator; the SDK 58 prebuild template already ships the scene manifest, so no extra config; `Screen` uses automatic content insets and a centered 640px column. Android verified; iOS in M11)
- [ ] Development build through EAS on a physical Android device; iOS Simulator build through EAS. (done: `apps/mobile/eas.json` with development, development-simulator, preview and production profiles; a local Gradle debug build installs and runs on the Pixel_10_Pro emulator. human: `eas login`, `eas init`, then `eas build --profile development --platform android` on a phone and `eas build --profile development-simulator --platform ios`)
- [x] CI: `mobile` job (Biome, `tsc`, Jest via `jest-expo`, Android build, iOS Simulator build) in `ci.yml`. (evidence: commit `ci(mobile): add EAS profiles and mobile CI jobs`; `mobile` job on ubuntu runs `tsc`, Jest, prebuild and `assembleDebug`; `ios` job on macOS runs prebuild and an unsigned `xcodebuild` for the Simulator; both gated by a path filter. Biome already covers `apps/mobile` through the root `check` job. Not run on GitHub yet, see the checkpoint)
- [ ] **Checkpoint:** dev build installs on the Android phone; tabs, headers and sheets look native; empty states render; iOS Simulator build succeeds; CI green. (done on the emulator: dev build installs, Material tab bar with labels, stack headers, Settings and artist form sheets, empty states on all four tabs, screenshots taken. human: install on a physical phone, push the branch so the `mobile` and `ios` CI jobs run)

### Phase M3 - Engine: storage + worker (4-5 days)
- [x] SQLite schema v1 + migrations; prefs; dataset pack codec with round-trip and golden tests in core. (evidence: `apps/mobile/src/storage/schema.ts` (`yta.db`, WAL, `PRAGMA user_version`; meta, likes, snapshots, artist_origins, settings, pack_manifest), `prefs.ts` (core `Prefs` port on `settings`), pack codec tests from M1 in core; Jest runs the schema and prefs on real SQL through `node:sqlite`. Android verified (the app opens and migrates `yta.db`); iOS in M11)
- [x] Worker runtime host; port of `analyticsClient` (generation, cache, de-dupe) and `useAnalytics`. (evidence: `apps/mobile/src/engine/runtime.ts` (one worker runtime, `runOnRuntimeAsync`), `worker/engineCore.ts` owns the dataset, `analyticsClient.ts` + `useAnalytics.ts` ported with the protocol requests unchanged; Jest covers cache bound, de-dupe, generation drop and keep-previous-while-refreshing. Android verified; iOS in M11)
- [x] Commit protocol with temp file, manifest hash and startup validator. (evidence: `apps/mobile/src/storage/commit.ts`; the worker merges and encodes with SHA-1, RN writes `streams.pack.tmp`, one transaction writes `pack_manifest` + meta + likes, then rotation keeps `streams.prev.pack`; the validator finishes an interrupted rotation or falls back to the previous generation. Jest simulates a failed transaction, a crash before rotation, a corrupt pack and a lost library. Android verified (commit of 120k rows in 155ms, startup validation `ok`); iOS in M11)
- [ ] **Checkpoint:** 120k-row synthetic dataset loads in under 1s on the reference Android with no JS-thread task over 50ms; dashboard results equal the web output for the same fixture (shared golden). (done: shared golden `packages/core/src/fixtures/engineGolden.ts`, pinned digest matched by the core (web path) test and by the mobile engine through both the module and the evaluated worker bundle. Emulator, production JS bundle: load 729-790ms, worst JS stall 44-53ms (one 53ms stall in three runs); debug JS: 764-916ms, worst 43-80ms. Not checked because the reference device is a real low-end Android; on the emulator the 50-60ms stalls match its idle timer floor (52ms with nothing running), and the hand-off itself costs 9ms. human: measure on the reference phone. Dashboards after the `localeCompare` fix: music 363-482ms, video 205-222ms, see §13)

### Phase M4 - Import (6-8 days)
- [x] Picker (multi-select), Takeout `.zip` reader, streaming splitter, classification preflight UI (staging list parity). (evidence: commit `feat(mobile): add Takeout import with staging, zip and Open with`; `expo-document-picker` multi-select reading `content://` in place through a `File` ByteSource; core `zip.ts` gained `zipEntryDataRange` + `createEntryDecoder` so entries inflate in the worker; `apps/mobile/src/import/pump.ts` reads 4MB chunks one ahead with back-pressure; classification runs on the worker (`classify` / `probe*` ops) over a 512KB head + 64KB edges; `ImportReview` mirrors web (role badges, "on disk as", "in <archive>", same-name numbering, identical-bytes collapse); 16 Jest tests in `src/import/__tests__`. Deviations: no cache copy on Android (iOS still copies); a zip entry over 128KB is signed from its head only; Import is disabled while rows are still being checked. Android verified; iOS in M11)
- [x] Add / Replace with remembered choice, snapshot-before-replace, destructive confirm, zero-row guard. (evidence: `SegmentedControl` saves `import-mode` in Prefs (Replace survived a re-pick on the emulator); Replace copies `streams.pack` to a snapshot (`storage/snapshots.ts`, Jest) and then asks through a native destructive Alert; the worker refuses a batch with no history rows with the web copy; Maestro flows 07 and 09. Deviation: Load example also snapshots and confirms before it replaces. Android verified; iOS in M11)
- [x] Progress UI with `progressText`; post-import report; example data asset; likes routed from the batch. (evidence: progress card with core `progressText` ("Parsing & normalizing... (file 1 of 1)" then "Writing to local database..."); `ImportReport` (new streams, already imported, total, liked tracks added, skipped rows); example JSON bundled from `apps/web/public/dev`; playlist CSVs route to likes, from the batch and from inside a zip (Maestro 03 and 08); `expo-haptics` success / warning; empty Library opens takeout.google.com in the in-app browser. `formatBytes` moved to core, web re-exports it. Android verified; iOS in M11)
- [x] iOS document types ("Open in"); Android `ACTION_VIEW` intent filters; share extension and share target behind a flag, off by default. (evidence: `app.json` `CFBundleDocumentTypes` (json, zip, csv) and VIEW intent filters for `content` / `file` with json, zip and csv MIME types, present in the merged manifest; `app/+native-intent.tsx` stages incoming URIs; `adb shell am start -a android.intent.action.VIEW -d content://media/external/downloads/35 -t application/json` staged the file both warm and cold. `SHARE_TARGET_ENABLED = false` in `src/constants/features.ts`; `app.config.ts` adds the `expo-sharing` plugin only when it is true (checked with `expo config` both ways). Known gap: an Open with row is named after the URI tail ("35"), since expo-file-system exposes no display name. Note: `app.config.ts` imports a `.ts` file, so EAS needs Node 22.18+ or 24. Android verified; iOS document types and the share extension in M11)
- [x] Port the Playwright import specs to Maestro flows (same fixtures). (evidence: `apps/mobile/maestro` with `push-fixtures.sh` (same e2e fixtures plus a Takeout zip), subflows and flows 01-09 (empty state, import + every tab, playlist routing, accumulation, same-name numbering, identical collapse, Add / Replace, zip, zero-row guard); `maestro test apps/mobile/maestro` passed 9/9 in 13m24s on the emulator with Maestro 2.13.0. Note: stop `com.callstack.agentdevice.snapshothelper` first, it holds UiAutomation. Maestro is not in CI yet)
- [ ] **Checkpoint:** the real 23.5MB export imports on the Android phone with counts identical to web (56,300 kept, 39,744 music, 16,556 YouTube); a Takeout zip imports in one step; re-import in Add mode changes nothing. (done on the emulator: the real export picked in Replace mode gives 56,300 streams, 39,744 music, 16,556 YouTube in about 24s; re-import in Add gives 0 new, 56,300 already imported, total unchanged; `e2e-takeout.zip` stages history + playlist and imports in one step (9 streams, 2 liked tracks). human: repeat on the physical Android phone)

### Phase M5 - Music (7-9 days)
- [x] Filter bar (pills / chips, native menu, native range pickers), shared filter store, presets relative to today, empty-range state naming the export's last day. (evidence: commit `feat(mobile): add shared filter store, chips, native menus and range picker`; zustand `src/state/filters.ts` resolves through core `resolveRange`; `FilterChips` (All time, 7 / 30 / 365 days, dataset years, custom chip); header calendar `Stack.Toolbar.Menu` with Custom range, Reset, Compare with snapshot; Compose `DateRangePickerDialog` (UTC days). On the emulator (today 2026-12-10) 7 days shows "No plays in this range. Your data ends Sep 5, 2026." Deviations: iOS uses a SwiftUI sheet with two `DatePicker`s and `ActionSheetIOS` for in-card menus, untested. Android verified; iOS in M11)
- [x] Stat tiles, artist rows with sort menu and delta column, compare picker and trend. (evidence: 2x2 `StatTile`s; Favorite artists (rank, plays, est. time, likes when present, share bar, colored delta in web format `▲ 12%` / `new`) with Sort by Plays / Likes / Change vs snapshot / Name; picking a snapshot sends `loadSnapshot` to the engine, then the Skia compare trend (current solid, snapshot dashed). Android verified; iOS in M11)
- [x] Skia stacked area (Absolute / Share, tap-isolate legend, scrub tooltip), Track eras, Top tracks. (evidence: commit `feat(mobile): add Skia stacked area, trend and affinity charts`; long-press scrub with `Segment_Tick` haptics, tooltip shows the bucket, per-series values (or shares) and total; Sep 2024 Future 731 of 2,501 = 29% in Share mode; Track eras and Top tracks (25) render. Releases not ported, as planned. Android verified; iOS in M11)
- [x] Artist sheet with affinity chart (pinch / pan), eras, tracks; context menus; header search. (evidence: `app/artist/[key].tsx`: totals line, play frequency chart with scrub, pinch zoom, one-finger pan, overview strip with resize / move handles and Reset zoom, top tracks over time, top tracks; long-press row menu (Open, Share card, Copy name) with haptic; `Stack.SearchBar` filters artists and tracks ("rich" keeps Rich Amiri at rank 2 and his tracks). Android verified; iOS in M11)
- [x] Share-as-image on every card. (evidence: commit `feat(mobile): add reusable share-as-image card module`; `src/share/captureImage.ts` + `ShareableCard` (view-shot at 2x, Skia composite on `#0d0d0d` with a 12px margin, header actions hidden during capture); Share image opens the Android chooser with a preview, Save to gallery wrote `DCIM/musalytics-compare-...png`; artist sheet share sends the whole sheet. Reused by M9. Android verified; iOS in M11)
- [x] **Checkpoint:** every number on Music matches web for All time, a year slice and a custom range on the same dataset. (emulator: real export, 39,744 music plays. Method: a Bun script runs the same core functions the web worker calls (`musicDashboard`, `artistDashboard`, `resolveRange`) over the same `watch-history.json` with `TZ=UTC`, matching the emulator time zone, and the emulator screens were read against it. All time 39,744 / 3,287 artists / 10,377 tracks, Future 6,735, top track AINT NOTHING 115, Future peak Sep 2024 731; 2025 15,235 / 1,579 / 4,949, Future 2,490, Rich Amiri 1,309; custom 2025-03-01 to 2025-06-30 6,537 / 881 / 2,753, Future 753, Lil Skies 734. All equal. human: repeat on the physical phone in its own time zone)

### Phase M6 - Videos (4-5 days)
- [x] Stat tiles, channel rows with first watch and footnote, trend line, Skia heatmap calendar, hour and weekday bars with peak highlight. (evidence: commit `feat(mobile): build the Videos dashboard with Skia calendar and bars`; `src/videos/VideosDashboard.tsx` sends the web `videoDashboard` request through `useAnalytics`; stat tiles (Videos watched, Channels, full-width Range), Top channels rows with "First watch yyyy-mm-dd" secondary line, Show all 25 and the web unattributed footnote; Viewing trend reuses the Skia `TrendLineChart`; `charts/HeatmapCalendar.tsx` draws one Skia canvas per 12 months with one path per heat level (token ramp), scrolls sideways and opens on the newest month, tap a day for "88 streams · Aug 31, 2026"; `charts/BarsChart.tsx` with long-press scrub, peak hour in `series[1]` orange; header `Stack.SearchBar` filters channels ("prime" keeps The PrimeTime at rank 3); share-as-image on all five cards (calendar shared through the Android chooser). 9 Jest tests in `src/videos/__tests__`. Deviation: the trend subtitle names the real bucket ("Views per week" for short ranges), the web says "per year" there. Android verified; iOS in M11)
- [x] **Checkpoint:** numbers match web; calendar respects the range (out-of-range cells blank, as on web). (emulator: real export, same Bun-script method as M5: core `resolveRange`, `autoBucket`, `videoDashboard` over `watch-history.json` with `TZ=UTC`. All time 16,556 views / 7,518 channels / 958 unattributed, Joe Bartolozzi 384 (first 2024-10-10), peak hour 15 = 1,402, Aug 31, 2026 = 88 streams; 2025 5,939 / 2,938 / 451, Lacy 190, peak 15 = 556; custom 2025-03-12 to 2025-06-18 2,365 / 1,262 / 222, Lacy 107, peak hour 3, Mar 12 = 77 and Jun 18 = 25 streams while Mar 1-11 and Jun 19-30 render blank and ignore taps. All equal. human: repeat on the physical phone in its own time zone)

### Phase M7 - World Map + origins (6-8 days)
- [x] Skia map from the same projection (`geoEqualEarth`, 960×500 fit), dots / heat / heat-plays, land-clipped glow, pinch / pan / double-tap / reset, place card. (evidence: commit `feat(mobile): build the World Map with origin lookup in the background`; `src/map/geometry.ts` fits `geoEqualEarth` to [[10,10],[950,490]] on the sphere (Jest: center at about 480 / 250, zoom parity with core `mapZoom`, hit test); `src/map/WorldMap.tsx` caches the merged land path at module level, records markers into one `SkPicture` per mode, heat clips a blur mask to land; Dots / Heat / Heat · plays segments; pinch, pan when zoomed, double-tap zoom 1.8x, Reset zoom button; tapping Tallahassee showed "172 all-time plays · 1 artist, Boston Richey" with a ring. Android verified; iOS in M11)
- [x] Origins list with precision chips and mismatch hints. (evidence: `OriginListRow` in `src/map/MapDashboard.tsx` mirrors the web order (`originRows`, resolved first by plays, code-point ties), rank, precision chip (City / Region / Country), origin text, share bar, MusicBrainz name when it differs ("resolved X"), 10 rows then +50; share-as-image on both cards. Android verified; iOS in M11)
- [x] Default and switch: lookup ON by default, one-time notice sheet on first open, Settings switch, "Enable artist origin lookup" empty state on every dependent feature while off (§2.6). (evidence: `src/state/origins.ts` (absent pref = on, web key `origin-lookup-optin`); `app/origins-notice.tsx` form sheet (OK / Turn off) shown once when the Map tab gains focus; Settings > Artist origins: switch, status with placed count, Run now / Stop lookup, Clear cache with "Last updated", TTL footer; while off the Map shows "The map needs artist origins" + Enable button and the Library row reads "Lookup is off. Tap to enable artist origin lookup". Android verified; iOS in M11)
- [x] Lookup engine on the RN runtime (1 req/s, backoff, per-row persistence, TTL, cancel). (evidence: `src/origins/lookup.ts` (MusicBrainz search, then Open-Meteo geocode, core `originFromLookups`), queue ranked on the worker (`originTargets` op, core `rankOriginTargets`, fresh = not stale under the 6-month TTL), each row upserted into SQLite `artist_origins` before the next request, `AbortSignal` cancel; User-Agent `Musalytics/<version> ( https://github.com/raphvallee/YoutubeAnalytics )`; 10 Jest tests plus 2 core tests. Deviation: MusicBrainz answered about a third of requests with 503 from this network, so the pacer starts at 1 req/s and slows to at most 1 per 3s after a 503 / 429, recovering 250ms per success, and retries back off 5 / 10 / 15s then 30s up to 23 times. Measured minimum gap between MusicBrainz requests: 1.47s. Android verified; iOS in M11)
- [x] Android foreground service + progress notification (+ Live Update when eligible); iOS continued-processing task, best effort, resume on open (implemented now, verified on iOS in M11). (evidence: local Expo module `apps/mobile/modules/origin-lookup`: Kotlin `OriginLookupService` (`dataSync`, low-importance channel, Stop action, tap opens the map), `Notification.ProgressStyle` with `EXTRA_REQUEST_PROMOTED_ONGOING` on API 36+ (dumpsys: `flags=...FOREGROUND_SERVICE|PROMOTED_ONGOING`, `template=ProgressStyle`), `setProgress` below; `POST_NOTIFICATIONS` asked on 13+ without blocking the first request; JS sleeps through the module's native `Handler`, since RN pauses JS timers in the background. Swift `BGContinuedProcessingTaskRequest` (iOS 26+) with `BGTaskSchedulerPermittedIdentifiers`, untested. A run that did not end on its own sets `origin-run-pending` and resumes on the next launch without opening the Map (verified). Android verified; iOS in M11)
- [ ] **Checkpoint:** on a fresh install the map fills without any extra tap; turning the switch off stops all requests and shows the Enable state; a full run against the real dataset survives backgrounding on Android without re-querying cached artists. (done on the emulator: `pm clear`, import of the real export (56,300 / 39,744 / 16,556), zero origin requests before the Map opened, then the first request right on open, the notice sheet, and the map filling (23, 34, 74 places); switch off at 00:09:34, no request in the following minute, foreground service gone, Enable states on Map and Library; re-enabled from the Library row. Backgrounded with Home for 12 minutes: 107 MusicBrainz requests (37 answered 503) and 68 geocodes, the Live Update notification stayed, the process and service stayed alive; reopening showed the same run at 70 / 3,234 with 74 places; Stop then Run now queued 3,162 = 3,287 minus the 125 cached, so cached artists were not re-queried. Not checked because a full run of 3,287 artists takes hours at 1 req/s (longer with the 503s) and was not run to the end. human: let a full run finish on the physical Android phone; Play Console `dataSync` foreground-service declaration before release)

### Phase M8 - Library + Settings parity + update gate (4-5 days)
- [x] Dataset meta card, Clear data, likes upload / clear, snapshots save / rename / delete. (evidence: commit `feat(mobile): add Library cards, Settings parity, privacy lock, backup and update gate`; `src/library/LibrarySections.tsx`: `DatasetCard` (the nine web meta fields; Clear data asks through a destructive Alert, then `clearDataset` drops manifest, meta and the three pack files while likes and snapshots stay, as on web), `LikesCard` (multi-pick CSV / JSON through `parseLikesUploads`, `setLikes` writes SQLite and sends `setLikes` to the engine; Clear likes), `SnapshotsCard` + `app/snapshot-name.tsx` form sheet (save with a name or the default, rename with `?id=`); rows: long-press Material menu on Android (`SnapshotRow.tsx`), swipe actions plus long-press sheet on iOS (`SnapshotRow.ios.tsx`). On the emulator with the real export: saved "Before M8 test" (56,300 rows), renamed it "M8 renamed", deleted it after the confirm ("No snapshots yet.", only `streams.pack` left in packs); the e2e playlist CSV stored 2 liked tracks, Clear likes emptied them; Clear data showed "Nothing imported" with likes kept and an empty packs folder, then the re-import gave 56,300 again. Jest: rename / delete, clear keeps likes and snapshots, likes replace / clear, upload parser. Android verified; iOS swipe in M11)
- [x] Settings: origins, privacy lock, app-switcher blur, storage and backup switch, About with update status. (evidence: same commit; `app/settings.tsx` groups Artist origins (M7), Privacy, Storage, Widgets, About. Biometric lock (`src/privacy`, expo-local-authentication, off by default): turning it on needs an enrolled biometric and one successful prompt. On the emulator after `locksettings set-pin` and a fingerprint enrolled with `adb emu finger touch 1`, the switch turned on after a finger touch; a relaunch showed the system "Unlock Musalytics" prompt over the "Musalytics is locked" cover, a finger touch unlocked it; 10s in the background did not relock, 65s did (timeout 60s, `lockOnResume` Jest-tested). Hide in app switcher (expo-screen-capture, off by default): on Android `dumpsys window` showed `fl=... SECURE` on the main window and `screencap` came back black, off removed it; iOS uses the app-switcher overlay, untested. Storage: app data size (9.1-10.3MB), "Include in device backup" switch (off by default, §2.4); with it on, `files/backup/library.db` (94KB) was written, `bmgr backupnow` on the LocalTransport sent about 95KB, so the ~10MB packs were excluded, and after `pm clear` + `bmgr restore` the relaunch had an empty library with likes and 123 / 129 origins kept. Widgets: data range menu (All time or a dataset year, saved for M10; 2025 then All time on the emulator). About: version 0.1.0, update status row (tap checks now), "Check for updates" switch, Source code on GitHub (opened in the in-app browser), Open-source licenses (194 runtime packages, generated by `bun run licenses` and checked in CI). Export / import library row is a stub, `TODO(M9)`. Android verified; iOS in M11)
- [x] Update gate (§6.10): `apps/web/public/version.json`, "Check for updates" switch (on by default), check with 24h cache, blocking view below `minimum`, dismissable banner below `latest`, never blocks offline without a cached block, never blocks with the switch off. (evidence: same commit; pure decision logic in `src/update/gate.ts` with 26 Jest cases (version parse and compare, malformed files, the three version cases, dismiss and 7-day snooze, offline / timeout / malformed keeping the cache, cached block offline, switch off lifting a cached block, 24h throttle, blocked re-check, clock set back); `src/update/store.ts` fetches `versionUrl()` (`https://raphvallee.github.io` + `BASE` from `apps/web/site.ts`) with a 5s abort and caches the answer in the `settings` table; `UpdateBlocker` is a `Modal` with no dismiss, `UpdateBanner` sits at the top of Library. Deviation: a blocked build re-checks on every launch and foreground, without the 24h wait. Deviation: the iOS store link in `version.json` is a search URL until the App Store listing exists (M11))
- [x] Amend `BLUEPRINT.md` locked decision #0 and `CLAUDE.md` to name the two network features (§2.6). (evidence: `docs/BLUEPRINT.md` §0 "External API calls" row and the `CLAUDE.md` intro now name the origin lookup and the mobile version check)
- [x] **Checkpoint:** every control on the web Import page has a mobile home (checklist against `ImportView.tsx`); the gate blocks, warns and stays silent for the three version cases, offline, and with the switch off. (emulator, real export. `ImportView.tsx` control by control: heading and description = Library title and Import card subtitle; drop zone / click to browse = Choose files (multi-select), Import Takeout .zip, and Open with / Open in; progress copy = progress row with `progressText`; staging list (role badges, remove, Add / Replace, Import / Cancel, notice) = `ImportReview` plus Add files; replace confirm with snapshot first = native destructive Alert; result card = `ImportReport`; Example data = Load example; error banner = error box; Imported dataset card + Clear data = `DatasetCard`; `LikesUpload` = `LikesCard`; `SnapshotManager` (name, save, delete) = `SnapshotsCard` + snapshot-name sheet, plus rename; `OriginLookupCard` = Settings › Artist origins and the Library origins row; Browser storage card (usage, quota, eviction-protected) = Settings › Storage app data size and backup switch (eviction does not exist on mobile, §2.4). Gate, with a local `version.json` served on :8099 through `adb reverse` and the dev-only URL override in Settings › Developer: 0.1.0 / 0.1.0 gave "Up to date", no banner; latest 0.2.0 showed "Update available: 0.2.0" and the Library banner, which dismissed; latest 0.3.0 / minimum 0.2.0 showed the full-screen "Update required" view over the Settings sheet, back did nothing; airplane mode with the server stopped, relaunch: still blocked (cached block); back to 0.1.0 / 0.1.0 and online: unblocked on the next launch; airplane mode with no cache (real URL): status "last check failed: ... UnknownHostException", no block; switch off with the blocking file served: "Update check is off", a relaunch made no request (server log unchanged) and showed no banner or block; switch back on: one request right away and the block came back. Not shown on the device: lifting a block with the switch, since the blocker has no way to reach Settings by design; Jest covers it. human: repeat the gate and biometric lock on iOS in M11; deploy `version.json` with the website before the first store release)

### Phase M9 - Sharing and data portability (2-3 days)
- [x] Chart image export (12px margin, `#0d0d0d`, 2x scale) to share sheet / Photos / Files. (evidence: commit `feat(mobile): share the image export menu and hide scrub tooltips in captures`; the M5 module (`captureImage.ts`: view-shot at 2x, Skia composite on `chart.exportBackground` `#0d0d0d` with a 12px margin) now runs through one `useImageExport` hook on every `ShareableCard` (Music, Videos, Map) and the artist sheet. Menu: Share image, Save to gallery (Android) / Save to Photos (iOS), plus Save to Files on iOS through the share sheet. Gaps fixed: the artist sheet had no Save to gallery, and a pinned scrub tooltip could be captured; a `CaptureContext` now clears the scrub index while a capture runs. On the emulator: Videos › Top channels › Save to gallery wrote `DCIM/musalytics-top-channels-....png` (837x1389, dark margin, share button absent); artist sheet (Future) › Save to gallery wrote `DCIM/musalytics-future-....png` (837x1276, both charts and legend on `#0d0d0d`). Not shown on the device: a capture taken while a tooltip is pinned. Deviation: iOS Save to Files goes through the share sheet's "Save to Files" action, no separate document picker. Android verified; iOS in M11)
- [x] Library export / import file (mobile and web). (evidence: commit `feat: add a versioned library export file on web and mobile`; core `codec/libraryFile.ts`: a zip (fflate, deterministic, mtimes pinned) holding `musalytics-library.json` (format, `LIBRARY_FILE_VERSION` 1, createdAt, app platform + version, dataset meta, counts, pack version, size + SHA-1 per entry), `streams.pack` (MUSP v1), `likes.json`, `origins.json`; decode checks every size and SHA-1 (fflate does not verify CRCs), refuses a newer version with "Update Musalytics", 11 round-trip / tamper / version / merge tests. Core `detect` gained a `library` role, so a library file is a row in the normal import batch on both platforms: same staging list ("Library" badge, "1 library file", reason "Musalytics library - N streams, L liked tracks, O artist origins (exported YYYY-MM-DD from ...)"), same Add / Replace with snapshot-before-replace; rows merge by id, likes by key, origins newest `resolvedAt` wins (web Dexie and mobile SQLite upsert), and the file's own provenance (files, dropped, duplicates) carries over so Replace reproduces the meta card. Web: "Library file" card on the Import page with Export library (download `musalytics-library-YYYY-MM-DD.zip`), import through the same drop zone / file input; Dexie export and origin-merge tests; Playwright "a library file exported here imports into a fresh browser with the same numbers". Mobile: Export library row in Library and Settings › Storage writes the file on the worker and opens the share sheet (Android chooser showed Quick Share, Drive, Bluetooth, Gmail); import through Choose files, Open with, or Settings › Import a library file; Jest replace-then-add and damaged-file cases. Deviation: one combined zip rather than separate files, so one share target carries everything. Android verified; iOS in M11)
- [x] **Checkpoint:** a library exported from the website imports on a phone and shows identical numbers. (emulator + `bun run dev` with Chromium in UTC: the real export imported on the website, Export library gave a 3.6MB file (56,300 streams); `adb push` to Downloads, Library › Clear data, Choose files picked it, Replace import. Phone meta card: 56,300 / 39,744 music / 16,556 YouTube / 580 unattributed / 0 duplicates / 0 dropped / 1 file, same as web. Music All time 39,744 plays / 3,287 artists / 10,377 tracks / 2318h 24m, 2025 15,235 / 1,579 / 4,949 / 888h 42m; Videos All time 16,556 / 7,518 channels, 2025 5,939 / 2,938. All equal to the website. Reverse direction: the phone's export (3.0MB, 56,300 streams, 1 like, 129 origins) imported into a fresh browser gave the same meta card, "1 liked tracks stored." and the same eight tile values. Known gap: in the debug build the phone spends about 90s decoding the 56,300-row file and about 20s writing one, on the worker thread; human: time it in a release build on the physical phone)

### Phase M10 - OS integration (4-5 days)
- [x] Widgets on both platforms (On this day, Top artists, Calendar) with precomputed timelines. (evidence: `expo-widgets` 58.0.33 on both platforms, Android through `enableAndroid` (no fallback needed); payloads from core `buildWidgetPayloads` (`packages/core/src/analytics/widgets.ts`, 11 Vitest tests) built on the worker (`widgetPayloads` op) after load, after each commit and on a Settings > Widgets range change (`apps/mobile/src/widgets/refresh.ts`); 14 days of On this day (3 picks per day), top 5 artists in the brand series palette, last 3 full months as a heat grid, "Data until <date>" on all three; taps open `musalytics://on-this-day` (new form sheet) and `musalytics://music`; iOS adds the Lock Screen rectangular family and a timeline entry per local midnight (`widgetUpdates`, Jest). Deviations: Glance has no timelines, so the Android widget keeps the 14 days and picks today with `new Date()` at render, and `plugins/withWidgetUpdatePeriod.ts` sets On this day to an hourly update period (the plugin writes 0); one resizable Android On this day widget instead of small/medium; the `onThisDay` tie-break compares titles with `<` because `localeCompare` is slow on Hermes. Emulator screenshots of all three widgets on the home screen. Android verified; iOS in M11)
- [x] Quick actions / app shortcuts. (evidence: `expo-quick-actions` 6.0.2 works on SDK 58 (its README stops at 54); Import Takeout, On this day, World Map with vector icons from `plugins/withShortcutIcons.ts` and SF Symbols on iOS (`apps/mobile/src/navigation/quickActions.ts`, Jest). Deviation: own routing hook instead of `expo-quick-actions/router`, because actions and widget links that arrive while the app is in the background were lost; navigation now waits for AppState `active`. Android verified (warm); iOS in M11)
- [x] Haptics pass. (evidence: one helper `apps/mobile/src/lib/haptics.ts`; selection on chart scrub and leaderboard rows, success on import, warning on Replace and on clearing the library, light impact on Pill, SegmentedControl, ModeSegments and FilterChips changes. Android verified (emulator, no vibration motor feedback); human: feel check on a real phone)
- [x] **Checkpoint:** widgets refresh after an import and change daily without opening the app; quick actions deep-link to the right tab. (Verified on Android; iOS in M11.) (evidence (emulator): widgets refresh on every load and commit ("[widgets] refreshed in 2440ms on the worker: 14 days from 2026-12-12, 5 artists (all time), 3 months"); choosing 2026 in Settings turned the widget into "Top artists, 2026" (Future 813); with the app force-stopped, the clock moved to Dec 13 and a system widget update turned "On this day, Dec 12" into "On this day, Dec 13" with new picks, MainActivity never started; long-press on the icon shows the three shortcuts, each opened the right tab or sheet from the background; an On this day widget tap opened its sheet. Cold start from a shortcut or widget lands on the dev-client launcher, so the cold path is unverified (human: check in a release build, and on a real phone). M11: cold path verified on the release build, see M11 performance item)

### Phase M11 - iOS testing, quality and release (7-9 days)
- [ ] Join the Apple Developer Program; reserve the bundle id and the App Store record. (human: Apple account, then fill the `submit.production.ios` placeholders in `apps/mobile/eas.json`)
- [ ] iOS pass on the Mac (Simulator) and an iPhone (development build): every M2-M10 checkpoint re-run on iOS, including import counts, background continuation and widgets. (iOS in M11, needs Mac: no iOS testing was possible on Windows; the iOS code paths (widgets timeline, BGContinuedProcessingTask, quick actions, SF Symbols, `ModeSegments.ios.tsx`) are written but untested)
- [x] Accessibility: VoiceOver / TalkBack chart summaries (same text as the web `aria-label`s), Dynamic Type, Reduce Motion. (evidence: chart summaries now come from one module, core `lib/chartLabels.ts` (Vitest), used by the web `aria-label`s and the mobile `accessibilityLabel`s (world map per mode, stacked areas, calendar, bars, trend and compare trend, affinity); the affinity chart adds a hint for its gestures; `ListRow` is one accessible element with role button or text and a long-press hint; Pill, FilterChips and `SegmentedControl` already had roles and states, Android `ModeSegments` are Compose segmented buttons with native radio semantics. `AppText` caps `maxFontSizeMultiplier` per variant (stat and mono 1.3, label and caption 1.5, body 2, titles uncapped). Reduce Motion: `Skeleton` drops the shimmer and `FilterChips` scrolls without animation under `useReducedMotion()`; the Skia charts have no entry animation. Emulator: the accessibility tree (agent-device snapshot) shows the same strings as web, e.g. "Watch-time calendar: 56,300 streams across 891 active days, busiest day 274 streams." and "Stacked area chart over time: Future, Rich Amiri, ..."; `font_scale` 1.3 screenshot of Music shows no clipped or overlapping text; then restored to 1.0. TalkBack itself was not driven (the tree it reads was checked instead). Android verified (emulator); iOS in M11, needs Mac: VoiceOver and Dynamic Type)
- [ ] Performance budgets: cold start, tab switch, filter change at 120k rows (port of the web Phase 10 smoke). (done on the emulator, release build: budgets table in §13 "M11 release-build budgets"; cold start, filter change, import and export pass; tab switch: the 0.6-5s stall (every Skia canvas of the tab got a new GPU surface on each return, allocated and drawn on the UI thread) is fixed by a `react-native-skia` patch that keeps a detached canvas's surface (`patches/react-native-skia@2.15.7.patch`), so a return to a tab creates no surface; what is left on the emulator is its frame-composition floor (about 150-250ms a frame on the loaded host, the same on the Skia-free Library tab), so the 100ms bar is still not met there (§13). Fixed on the way: worker imports gave different row ids from web (no `URL` on the worker runtime), and a cold widget tap opened its sheet without the tabs (`unstable_settings.anchor`). Cold start from the World Map shortcut and from the On this day widget (process killed first) both open the right screen. `src/engine/perf.ts` logs `[perf]` and `[longtask]` lines in dev builds and in release builds built with `EXPO_PUBLIC_PERF=1`. human: re-measure on a real low-end Android, especially tab switch and the first visit of a tab)
- [ ] Maestro smoke in CI on an Android emulator for every PR; iOS on a nightly macOS job. (done locally: `ci.yml` `mobile` job now builds the release APK (embedded bundle) and uploads it; new `mobile-e2e` job (needs `mobile`) enables KVM, installs Maestro 2.13.0, boots an API 35 x86_64 emulator with `reactivecircus/android-emulator-runner@v2`, installs the APK, runs `push-fixtures.sh` and `maestro test apps/mobile/maestro` with a JUnit report and debug output uploaded on failure. New `mobile-nightly.yml` (cron 03:00 UTC + manual): iOS Simulator Release build, a booted Simulator, Maestro flow 01 (the other flows drive the Android picker). `actionlint` 1.7.7 clean on both. On the emulator against the release APK the whole suite passed 9/9 in 10m49s. Fixed on the way: the flows still asserted the pre-M8 Library summary row and the fixture split "4 music, 5 YouTube", which was the worker `URL` bug (web and Bun give 5 music, 4 YouTube); they now read the dataset card, whose stats are one accessible element each ("Total streams, 9"); `stage.yaml` scrolls back to the picker button; flow 02 retaps a tab lost during a tab-switch stall; `push-fixtures.sh` no longer aborts on a second run. human: push the branch and watch the first `mobile-e2e` run and a nightly iOS run; neither has run on GitHub)
- [ ] Store assets, privacy declarations, TestFlight and Play internal testing, then production. (done: `apps/mobile/store/listing.md` (name, short and full description with "For your Google Takeout YouTube history", keywords, categories, no YouTube marks), `apps/mobile/store/privacy.md` (App Store "Data Not Collected" with its caveats and fallback answer, Play data safety answers, the `dataSync` foreground service declaration text, privacy policy text), Android screenshots from the release build on the synthetic 120k dataset (invented names, no personal data, no YouTube logo) in `apps/mobile/store/screenshots/android/`; `eas.json` `submit.production` with Android `track: internal`, `releaseStatus: draft` and iOS placeholders. human: Play Console app + service account key at `apps/mobile/secrets/play-service-account.json` (gitignored), Apple account and App Store record, privacy policy URL and contact email, the FGS video, iPhone screenshots, then `eas build --profile production` and `eas submit`)
- [ ] **Checkpoint:** both store builds approved; crash-free beta week. (human: store approval and a beta week need the accounts and real testers)

### Phase W1 - Bring the website to the same phone identity (3-5 days, after M5)
- [x] Responsive layout under 640px: bottom tab bar instead of the sidebar, chip-style filter row, row-style leaderboards. (evidence: commit `feat(web): add the phone layout under 640px`; `useIsPhone` (`(max-width: 639.98px)`) switches markup, `sm:` classes switch styling. `App.tsx`: sidebar `hidden sm:flex`, fixed bottom tab bar (Music, Videos, Map, Import, lucide icons, `#262626` pill on the active tab, safe-area padding, `viewport-fit=cover`). `TimeFilterToolbar`: one scrolling row of pill chips (custom range chip when active, All time, 7 / 30 / 365 days, dataset years newest first) plus a calendar button opening From / To and Reset. `LeaderRows.tsx`: rank, name, secondary line, mono count, gray share bar, native `<select>` "Sort by" (artists: Plays / Likes / Change vs snapshot / Name with the delta trailing; tracks: Plays / Track / Artist; channels: Views / First watch / Name with "First watch" secondary line and the unattributed footnote). Playwright `phone.spec.ts` at 390x844: tabs navigate with `aria-current`, the sidebar is hidden, no `<table>` in Favorite artists, chips change the range, and `scrollWidth <= clientWidth` with `scrollX` 0 on Music, Videos and Import. Screenshots at 390 and 1280 looked at: phone matches the app identity, desktop unchanged)
- [x] `.zip` import and library export / import on web (core code from M4 / M9). (evidence: commit `feat(web): import a Google Takeout .zip`; the ingestion worker's new `expand` request opens a dropped or picked file with core `listZipEntries` / `takeoutEntries` / `readZipEntryBytes` (off the UI thread) and stages each watch-history JSON and `playlists/*.csv` as a normal row; library zips (manifest present) stay whole; a zip without Takeout entries says so; the staging list shows "Extracted N files from X.zip". Playwright builds a deflated Takeout zip in the test (localized folders, a history file, a playlist CSV, an ignored subscriptions CSV): 9 streams and 2 liked tracks imported. Library export / import is from M9; "Export library" is visible and tapped-reachable on the 390px Import page (same spec))
- [x] Remove the Releases card (§0.6). (evidence: commit `refactor: remove the Releases card and release analytics`; `ReleaseLeaderboard.tsx`, `NO_RELEASES`, core `analytics/releases.ts` and the unused `MbRelease` type deleted (nothing else used them); `golden-setup` no longer extracts releases and `bench-ab` drops its one-off timing. The golden never covered releases, so no baseline change: `bun run golden:setup && bun run golden` = PASS 146/146 byte-identical. Fixed on the way: `golden-setup` now also extracts `topByPlays`, which the baseline `queries.ts` imports; without it `bun run golden` failed to load)
- [x] Origin lookup on web: default stays ON; add the one-time notice dialog and the "Enable artist origin lookup" empty states shown while it is off (§2.6). (evidence: commit `feat(web): add the origins notice and enable states`; the switch moved into the origins store (`enabled`, `setEnabled`: off aborts the run at once, on restarts it), same `origin-lookup-optin` key, absent = on. `OriginsNotice` is a native modal `<dialog>` with the mobile copy (web wording "kept in this browser", "Import page › Artist origins"), OK / Turn off, Escape also counts; dismissal stored as `origin-notice-seen` = "1", the mobile key. While off, the Map page (map, origins list, placed counter) shows one "Enable artist origin lookup" state and the Import page's placed counter reads "Lookup is off." with the same button. Playwright: notice appears on the first map open, OK hides it, absent after reload with the key set; Turn off writes "0" and shows the Enable button; the desktop smoke checks the Enable state, clicks it and sees the map. Also fixed the M6 web bug: the Videos trend subtitle is now `Views per ${bucket}` ("Views per week" for short ranges))

**Total:** about 55-72 focused days for M0-M11, plus 3-5 for W1. The UI rewrite (M5-M7) is the largest block, as expected from §0.1.

---

## 8. Testing and CI

| Layer | Tool | Gate |
| --- | --- | --- |
| `packages/core` | Vitest (existing ~240 tests move here) + golden oracle scripts | Every PR |
| `apps/web` | Existing Vitest + Playwright | Every PR (unchanged) |
| `apps/mobile` units | Jest (`jest-expo`) + React Native Testing Library, run through `bun run` | Every PR |
| `apps/mobile` builds | Android release build + iOS Simulator build (`mobile-native.yml`) | PRs touching native inputs (app config, config plugins, local modules, `apps/mobile/package.json`, assets, patches, Maestro flows), every mobile merge to main (Android; iOS only for a native fingerprint main has not built), or on demand. JS-only PRs get `tsc` + Jest in `ci.yml`. A run skips what an earlier run already proved: the same mobile inputs (verified-inputs cache, or the merged PR's run), the same native fingerprint (`apps/mobile/scripts/fingerprint.ts`: no iOS build, and Android swaps the JS into a cached release APK with `scripts/ci-repack-apk.sh`) |
| Mobile E2E | Maestro flows mirroring the Playwright smoke (import fixture, visit every tab, assert non-empty charts) | Android emulators with the native builds above (from M4), the flows split over 4 parallel shards by `maestro/ci-run.sh`; iOS nightly from M11, skipped on nights whose mobile inputs already passed |
| Cross-platform equality | One golden fixture, results compared between web and mobile engines | Every PR touching core |
| Performance | 120k synthetic dataset, JS-thread long-task monitor in dev builds (`src/engine/perf.ts`, also in release builds built with `EXPO_PUBLIC_PERF=1`) | Release checklist |

New gates go into `.github/workflows/ci.yml`, as the repo rules require.

---

## 9. Distribution

- **Accounts:** Google Play Console ($25 once) in M0. Apple Developer Program ($99/year) in M11.
- **Builds:** EAS Build (cloud macOS for iOS), EAS Submit, auto-incremented build numbers. No EAS Update (§5.3).
- **Privacy declarations:** no account, no tracking, no third-party SDKs. The origin lookup is on by default (with a switch and a one-time notice) and sends artist names to MusicBrainz and place names to Open-Meteo; the version check is on by default (with a switch) and sends no data beyond the request itself. Apple's "Data Not Collected" covers data that is not retained beyond servicing the request, but declare it carefully and keep the notice sheet; Google Play's data safety form needs the same care.
- **Review risks:** the app name and any YouTube marks (§0.2); screenshots must not show the YouTube logo.

---

## 10. Risks and spikes

| Risk | Likelihood | Impact | Mitigation |
| --- | --- | --- | --- |
| Worklets Bundle Mode unstable in production | Medium | High | Spike A; fallback B is the default unless Bundle Mode clearly passes |
| Low-RAM Android OOM on large exports | High without streaming | High | Streaming splitter is mandatory on mobile (Spike D) |
| Skia chart performance or gesture conflicts inside scroll views | Medium | Medium | Spike C; charts scrub only after a long-press, so vertical scroll keeps working |
| iOS-only bugs found late, because real iOS testing starts in M11 | Medium | Medium | iOS Simulator build on every mobile PR; M11 budgets a full iOS re-run of every checkpoint |
| `expo-sharing` receiving stays experimental or breaks on a new iOS | Medium | Low | Document types ("Open in") are the official path; the share extension is behind a flag, off by default |
| `expo-widgets` Android immature | Medium | Low | `react-native-android-widget` fallback |
| `BGContinuedProcessingTask` expires unpredictably | Medium | Low | Lookups are resumable by design (per-row persistence) |
| Update gate locks users out by mistake (bad `version.json`) | Low | High | Malformed file never blocks; `minimum` only changes with a data-format change; checkpoint tests the three cases |
| Store rejection over naming / trademark | Low (renamed to Musalytics) | High | Name check in M0; no YouTube logo in screenshots |
| Pages deploy breaks after the move into `apps/web` | Medium | High | Move-only PR; artifact paths updated in both workflows; CI e2e runs on the moved build; revert the merge if the deploy fails (§2.7) |
| Old `/YoutubeAnalytics/` links 404 after the repo rename | High | Low | Accepted. Users' data is unaffected (same origin) |
| Duplicate React versions in the monorepo | Medium | Medium | Single pinned version + check script |
| Web regressions during core extraction | Low | High | M1 is a pure refactor gated by golden output + full web CI |

---

## 11. Decision log (2026-12-10)

Every v0.1 open question, with its final answer. Nothing here is open.

| # | Question | Answer |
| --- | --- | --- |
| 1 | Name | Musalytics, website included |
| 2 | Bundle id | `io.github.raphvallee.musalytics` |
| 3 | Framework | Expo + React Native (Capacitor rejected) |
| 4 | Monorepo | Website moves into `apps/web`, workflows updated so Pages keeps deploying (§2.7) |
| 5 | Site URL | Keep `/YoutubeAnalytics/` for now; rename the repo to `Musalytics` soon (M1 PR 3). No redirect repo, no custom domain |
| 6 | Presets | Relative to today on both platforms, as on web. Not anchored to the export end |
| 7 | Releases card | Deleted from web (W1), not ported |
| 8 | iPad / tablets | Run the phone layout in v1; split view and nav rail post-v1 |
| 9 | Light theme | Dark-only in v1 |
| 10 | Network defaults | Both network features (origin lookup, version check) ON by default, each with a switch in Settings. The map is a core feature. One-time notice sheet; "Enable" button on dependent features while the lookup is off |
| 11 | Web phone layout | Phase W1, after M5 |
| 12 | OTA updates | No EAS Update. Minimum-version gate + dismissable banner via `version.json`, behind the "Check for updates" switch (on by default) |
| 13 | iOS testing | Build both platforms from M0; test on Android only until M11, then on a Mac and an iPhone |
| 14 | Apple account | Joined in M11 |
| 15 | Spike outcomes | Inconclusive means the safest option: fallback B, packs, `StyleSheet` |
| 16 | Receiving files | "Open in" / "Open with" on; share extension / target behind a flag, off by default |
| 17 | v1 OS integrations | Widgets, quick actions, biometric lock + app-switcher blur. App Intents / Spotlight post-v1 |
| 18 | Material You | Post-v1 |
| 19 | Portability | Library export file; no cloud sync |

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

---

## 13. M0 measurements

Measured 2026-12-10 on the `Pixel_10_Pro` emulator (Android 17, x86_64 debug dev build, Metro attached). Debug builds and emulator GPU and input injection both cost frames, so these numbers are a floor, not a verdict. Real-device numbers are still owed (human). Frame timing comes from a `useFrameCallback` meter on the spike screen (`musalytics://dev/charts`).

| Spike | Scenario | Result | Selected |
| --- | --- | --- | --- |
| C, charts | Idle, stacked area + map mounted | 56-58 fps | |
| C, charts | Stacked area, 9 series × 60 months, long-press scrub (activates after 250ms) | avg 56-58 fps, worst 1s window 54-56 fps, 4-6% of frames over 25ms | Skia + victory-native |
| C, charts | World map, 176 country paths (`geoEqualEarth`), pinch ×3, pan, pinch 0.5 | avg 43-46 fps, worst 1s window 39-42 fps, 25-28% of frames over 25ms | Skia; recheck on a device in M7 |
| C, charts | Same map, all countries merged into one path (2 draws) | avg 46 fps, worst 1s window 41-43 fps | No real gain, so the cost is not path count |
| E, styling | Uniwind 1.14.1 + Tailwind 4.3.3 in the dev build | Renders correctly on Android in the monorepo; +217 modules (2466 to 2683); `@theme` had to be hand-copied from tokens; Jest needs a CSS mapper and sees no class styles | `StyleSheet` + tokens (not a clear pass) |
| A, compute | Bundle Mode (worklets 0.13.0, `bundleMode` + `getBundleModeMetroConfig`, debug JS), 120k synthetic rows | Works, but Metro fails with "Failed to get the SHA-1 for .../.worklets/<n>.js" until it is reloaded several times (the fix is a Metro patch). `musicDashboard` cold 4198-6396ms, warm 4369-5099ms; `videoDashboard` 329-347ms; worst JS stall during a query 51-159ms | Not a clear pass |
| A, compute | Fallback B: legacy worker runtime evaluating the pre-bundled engine (debug JS) | `musicDashboard` cold 5031ms, warm 4409ms; `videoDashboard` 217-221ms; worst JS stall 35-72ms | |
| A, compute | Fallback B, production JS bundle (`expo start --no-dev --minify` on the debug native build) | `musicDashboard` cold 4659ms, warm 3588ms, `videoDashboard` 207-210ms; worst JS stall 37-53ms, at most 1 task over 50ms. Same `musicDashboard` on the JS thread: 4214ms (all of it would be a frozen UI). Bun on the dev PC: 136-152ms music, 36-48ms video. Runtime creation (evaluates the 35KB engine bundle) blocks the JS thread 95ms once, behind the splash | **Fallback B** (spike rule) |
| B, storage | Pack: `File.bytes()` (7.5MB, 120k rows) + ArrayBuffer copy into the worker + `decodePack` there | Read 91-124ms, copy+decode 576-759ms (decode 561-626ms), total 686-881ms; worst JS stall 49-84ms (debug JS), 50ms (production JS) | **Packs** |
| B, storage | SQLite: `getAllAsync` of the same 120k rows + map + copy into the worker (debug JS) | Read 6774ms, map 178ms, copy into the worker 20006ms, total 26960ms; worst JS stall 18348ms. Setup insert took 255s | |
| B, storage | SQLite from the worker runtime | The worker runtime has no `expo`, `nativeModuleProxy` or `__turboModuleProxy` global, so expo-sqlite cannot be opened there | |
| D, ingestion | 100.1MB synthetic export, 26 `FileHandle.readBytes` chunks of 4MB, `JsonArrayStream` + `normalizeEntry` + SHA-1 ids on the worker, rows kept (debug JS) | 316,000 rows in 49.1-50.6s, worst JS stall 60-62ms (2-4 over 50ms); total PSS 429MB idle, peak 783MB (first run) and 806MB (second run, heap not yet collected); no OOM | Streaming split works |
| A, compute | Dashboard profile on the worker, production JS, 120k rows, before the fix | `topTracks` 3142ms of the ~3.5s `musicDashboard`; 20k `localeCompare` calls 805-1093ms (about 40-55us each, Hermes on Android goes through the platform collator) against 1ms for 20k `<` compares; `getFullYear` x120k 16-18ms, `bucketKey` x120k 63-76ms, `normalize("NFKD")` x2k 9-10ms, template keys x120k 22ms, other dashboard parts 20-99ms each. The same 3.6-4.7s was measured with debug JS and with the production bundle, and 4.2s on the RN main runtime (Metro bytecode), so neither dev mode nor `eval` is the cause | |
| A, compute | After the fix: `topByPlays` (core) sorts only the rows that can reach the top N, so the name tie-break runs on a few dozen rows instead of ~4,000 | `musicDashboard` cold 482ms, warm 363ms; `videoDashboard` cold 205ms, warm 222ms; client cache hit 0ms; worst JS stall 36-43ms during queries. Web output unchanged: `bun run golden` PASS 146/146, shared engine golden unchanged | Under the ~500ms target |
| M3, load | Startup path: open `yta.db`, validate the pack hash (native SHA-1), read, load into the engine; 120k rows | Production JS: 729-790ms, worst JS stall 41-60ms; the pack hand-off to the worker costs 9ms of JS-thread time. The idle baseline on this emulator (3s, nothing running) already shows a 52ms worst stall, so the 50ms-class stalls are the emulator's timer floor, not the load. Debug JS: 764-916ms, worst 43-80ms. Cold app start (racing app init behind the splash): 2053ms, worst 302ms | |
| M3, commit | Synthetic 120k pack committed: tmp write, one transaction, rotation, engine adopts | 155ms (debug JS) | |

Notes:

- The scrub drag in the test ran vertically at a fixed x, because the device tool drags between element centers. The long press activated and the tooltip moved ("Last scrubbed month 31 of 60"), but a horizontal scrub was not measured.
- `world-atlas` 110m has 177 countries; `@musalytics/core/lib/geo` drops Antarctica, so the map draws 176.
- Deviation: victory-native 44 peers on `react-native-skia` (the renamed Skia package), not `@shopify/react-native-skia`, so the app uses `react-native-skia` 2.15.7 instead of the 2.14.0 that Expo SDK 58 lists.
- Spikes A, B, D and the M3 numbers come from the dev route `musalytics://dev/engine` (`apps/mobile/app/dev/engine.tsx`), with a JS-thread long-task monitor (`src/engine/longTasks.ts`: a 16ms timer measuring its own lateness) and `adb shell dumpsys meminfo` polled once a second for memory. The synthetic rows come from `packages/core/src/fixtures/synthetic.ts` (deterministic).
- Windows release build (M11): `react-native-gesture-handler`'s `RelWithDebInfo` CMake step failed with "CreateProcess error=2" because its `prefab_command.bat` path passes 260 characters inside the Bun isolated-install tree (`subst` does not help, Gradle resolves the real path). `apps/mobile/scripts/windows-short-build.gradle` (a Gradle init script, nothing in the repo layout changes) moves that library's build directory and CMake staging directory to a short folder, `<repo drive>:/musalytics-build` by default (`MUSALYTICS_SHORT_BUILD` overrides it; it must be on the same drive as the repo, because the RN Gradle plugin builds relative paths). For the length of the build the script itself makes the library's `android/build` a junction to that folder (its CMakeLists reads `./build/generated/...`) and removes the junction when the build ends, failed or not (a Gradle dataflow action; `rmdir` without `/s`, so only the link goes). Nothing is created by hand and `node_modules` is left as `bun install` made it; the short folder only holds build output and can be deleted at any time. From `apps/mobile/android`: `./gradlew -I ../scripts/windows-short-build.gradle assembleRelease -PreactNativeArchitectures=x86_64`. Debug builds do not need the script. The APK is signed with the debug keystore (Expo's template). CI on Linux does not need it.
- Fixed before M5: `musicDashboard` was about 28 times slower on the emulator's Hermes than in Bun. The profile row above traced it to `String.prototype.localeCompare` (40-55us a call on Hermes for Android) in the leaderboard tie-break sorts. `packages/core/src/analytics/topByPlays.ts` now sorts only the candidates for the top N, which gives byte-identical output (stable sort, property-tested against a full sort). Any new `localeCompare` over thousands of rows on mobile hits the same cost.
- Bundle Mode trial config (not committed): `babel.config.js` with `babel-preset-expo` `{ worklets: false }` plus `react-native-worklets/plugin` `{ bundleMode: true, strictGlobal: true, importForwarding: { relativePaths: ["mobile/src/engine"] } }`, and `metro.config.js` wrapped in `getBundleModeMetroConfig`.
- Windows-only build note: the Android SDK CMake 3.22.1 ships ninja 1.10.2, which fails on the long isolated-install paths ("build.ninja still dirty after 100 tries"). Point `cmake.dir` in `apps/mobile/android/local.properties` at CMake 4.1.2 and set `CMAKE_POLICY_VERSION_MINIMUM=3.5`. CI on Linux does not need this.

### M11 release-build budgets

Measured 2026-12-12 on the `Pixel_10_Pro` emulator (Android 17, x86_64) with a release APK (Hermes bytecode, embedded bundle, built with `EXPO_PUBLIC_PERF=1 EXPO_PUBLIC_ENGINE_BENCH=1` so the `[perf]` / `[longtask]` lines and the `musalytics://dev/engine` route are on). The host was under heavy unrelated load, so the numbers are pessimistic; real-device numbers are still owed (human). "First data" is the first painted dashboard answer after the JS bundle starts, from `tracePaint` in `useAnalytics`; "answer" is request to answer on the worker; long tasks are JS-thread stalls over 50ms.

| Scenario | Budget | Measured | Result |
| --- | --- | --- | --- |
| Cold start, real export (56,300 rows) | Data on screen within 2.5s of process start | `am start` TotalTime 771-991ms (4074ms on the first launch after install); first data 1365-1616ms after bundle start, about 1.95s after process start; `musicDashboard` answer 359-447ms; startup long tasks 60-390ms (all four tabs mount at startup) | Pass |
| Cold start, 120k synthetic | Within 3s | TotalTime 734-878ms; first data 1480-1951ms after bundle start, about 2.45s after process start; music answer 484-602ms, video 740-1136ms | Pass |
| Filter change, 56,300 rows, new range | Painted within 500ms | music 170-182ms, video 219-236ms (answer to paint); long tasks 53-169ms | Pass (long tasks over 50ms) |
| Filter change, 120k, new range | Painted within 500ms | 365 days: music 217ms, video 347ms; long tasks up to 143ms | Pass (long tasks over 50ms) |
| Filter change, cached range | Within 150ms | 85-96ms; render long tasks 107-167ms | Pass (long tasks over 50ms) |
| Tab switch, 56,300 rows | No JS stall over 100ms | Before (M11 run): Videos 1.48-1.66s, Music 0.56-1.1s, Map about 0.27s + 0.69s; before, re-measured 2026-12-12 on a more loaded host: Videos 3.4-4.9s (6 new surfaces), Music 1.8-1.9s (2), Map 1.8-2.2s (1). After the Skia patch: 0 new surfaces on every return; worst stall Videos 0.18-0.44s, Music 0.18-0.48s, Map 0.22-0.91s, against 0.15-0.44s on the Skia-free Library tab in the same runs (later runs on a degrading host: up to 1.6s on Videos, 0.43s on Library) | **Fail on the emulator** (stall cut by 3-10x; what is left is the emulator's frame floor) |
| Import, real 23.5MB `watch-history.json`, empty library | Within 30s | read + parse 7.2-8.0s, merge + encode 2.3-3.4s, commit 170ms, total 10.1-11.5s; long tasks at most 81-157ms | Pass |
| Import, library file (3.6MB, 56,300 rows) | Within 15s | read + parse 2.8-3.1s, merge + encode 2.0s, commit 145-159ms, total 5.0-5.2s; then "New streams 0, Already imported 56,300" | Pass |
| Library export (56,300 rows, likes, origins) | Within 15s | 3,668,732 bytes, encode 9.1s (zip level 6 + SHA-1 on the worker), total 9.3s; long tasks at most 68ms | Pass |
| Commit, 120k synthetic pack | Within 1s | 170ms (synthesize + encode 3.5s on the worker before it) | Pass |

Notes:

- Tab switch, investigation (perfetto trace with `gfx view` atrace, release build, real export): React was not involved. NativeTabs keep every tab's React tree mounted (no render, no `useAnalytics` request and no `[perf] paint` line on a switch), but react-native-screens detaches the inactive tab's fragment views, and a detached `TextureView` releases its `SurfaceTexture`. Each return gave every canvas a new surface: `onSurfaceTextureAvailable` for the 6 Videos canvases (trend, 3 calendar chunks, 2 bar charts) inside one 3.2-3.4s `Choreographer#doFrame`, almost all of it `dequeueBuffer` / `allocateHelper` (80-270ms per buffer, 2-3 buffers per canvas) and the first `eglSwapBuffers`, synchronously on the UI thread. RN timers run on that thread, so the `[longtask]` probe reported it as a JS stall. Path building and data were not the cost (paths are already memoized per result).
- Tab switch, fix: `patches/react-native-skia@2.15.7.patch` (applied by `bun install`, `patchedDependencies` in the root `package.json`). `SkiaTextureView` returns `false` from `onSurfaceTextureDestroyed` when the view is only detached, keeps the `SurfaceTexture` (and with it the native window and EGL surface Skia draws into), and hands it back with `setSurfaceTexture` in `onAttachedToWindow`, reporting a size change that happened while detached. It releases the surface when React Native drops the view or replaces its backing view. A hidden tab that redraws (a range change on another tab) draws into the kept surface and shows the new picture on return. `HeatmapCalendar` now keys its 12-month canvases by position, so a new range reuses them instead of creating new surfaces (a new 2946x360 surface cost about 1.2s on this emulator). Cost: a visited tab keeps its canvas buffers while hidden (graphics memory, about 3 buffers per canvas). Still owed: the first visit of a tab in a process creates its surfaces (Videos about 5s on this emulator), and a range change that changes a canvas's size reallocates it.
- Tab switch, what is left: in a trace of a return to Videos after the fix the UI thread runs 311ms in the first 3s and the JS thread 103ms; the rest is the UI thread waiting (`postAndWait`) on a RenderThread that needs 150-250ms per full-screen frame (`eglSwapBuffersWithDamageKHR`, `waitForBufferRelease`; `dumpsys gfxinfo` 50th percentile 150ms for any frame of the app). The Library tab, which has no Skia, shows the same stalls. That is the emulator's composition floor on this host, which was heavily loaded (the emulator later died with an NVIDIA driver kernel exception in `qemu-system-x86_64`), so the 100ms bar is judged on a phone (human).
- Measuring note: taps for these numbers went through `adb shell input tap`. `agent-device find` / `press` take an accessibility snapshot, which runs on the app's UI thread and added 100-250ms stalls of its own.
- Row ids before M11: worker imports produced the right counts but different row ids from web for every row with a video link (328 of 56,300 shared with a web library file). The worker runtime has no `URL` global, so `extractVideoId` threw and fell back to the title. Core now parses the host and the `v` parameter without `URL` (`packages/core/src/lib/url.ts`, Vitest against WHATWG `URL`), `URL` / `URLSearchParams` are gone from `env.d.ts`, and a Jest test evaluates the engine bundle with both globals removed. After the fix a JSON import followed by the web library file adds 0 and finds 56,300 already imported. Golden PASS 146/146.
- Cold-start deep links on the release build: the World Map shortcut and a pinned shortcut open the Map tab from a force-stopped app; an On this day widget tap after `am crash` (a real cold start; `am force-stop` leaves the app stopped, and Glance taps then do nothing) opened the sheet as the only screen, without tabs and under the status bar. `unstable_settings = { anchor: "(tabs)" }` in `app/_layout.tsx` fixed it: the sheet now opens over the tabs. A configuration change that recreates the activity (for example a font scale change) replays the launch URL and reopens the sheet once; accepted.
