# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

Local-first analytics web app for Google Takeout YouTube / YouTube Music exports (`watch-history.json`). Everything runs in the browser - **no external API calls except two user-approved network features**, each on by default with its own switch: (1) the Phase 7 artist-origin lookup via MusicBrainz + Open-Meteo geocoding (web and mobile, cached locally), and (2) the mobile app's update check, one GET of `apps/web/public/version.json` from the website at most once per 24h with no user data (`docs/MOBILE.md` §2.6, §6.10). `docs/BLUEPRINT.md` is the governing design doc with locked decisions, data-schema analysis, and a phased roadmap. Read its §0 (locked decisions) and §5 (phases) before starting work.

### Workflow rules

- **Always use the `milestone-completion` skill** when implementing or verifying blueprint phases; check off items in `docs/BLUEPRINT.md` §5 as they are completed, with evidence.
- **Bun is the only package manager and runner - NEVER use npm for anything.** No `npm install`, no `npm run`, no `npx` - always `bun install`, `bun run`, `bunx`. Never npm/yarn/pnpm.
- Hosting is GitHub Pages (project site at `https://raphvallee.github.io/YoutubeAnalytics/`), deployed via `.github/workflows/deploy.yml`.
- Pull requests are gated by `.github/workflows/ci.yml`: a path filter, then `lint` (every PR), `web` (typecheck/test) and `e2e` (vite build, then the Playwright smoke) in parallel and `mobile` (tsc, engine/licenses checks, Jest), each only when its paths change (`web`/`mobile`/`e2e` ignore whitespace-only changes outside YAML, `lint` does not). Add new gates there, not only in `deploy.yml`. The slow native jobs (Android release build + Maestro, iOS Simulator build) live in `.github/workflows/mobile-native.yml` and run only for native-input changes, mobile merges to main, or `gh workflow run mobile-native.yml --ref <branch>`; its `plan` job skips work earlier runs already proved (same mobile inputs, same Expo native fingerprint), see the workflow's header.

## Commands

```bash
bun install            # install (frozen lockfile in CI)
bun run dev            # Vite dev server
bun run typecheck      # tsc -b (also runs as part of build)
bun run test           # vitest run (all tests)
cd apps/web && bunx vitest run src/lib/storage.test.ts   # single test file
bun run test:e2e       # Playwright smoke (needs `bunx playwright install chromium` once)
bun run check          # oxfmt --check (format + import sorting) + oxlint + single-React check
bun run format         # oxfmt (formats in place)
bun run lint:fix       # oxlint --fix (safe fixes only)
bun run build          # typecheck + vite build (CI gate = check + typecheck + test + build, plus test:e2e on PRs)
bun run preview        # serve apps/web/dist/ locally
```

## Critical constraints

- **Base path rule**: every URL is basename-relative. `BASE = '/YoutubeAnalytics/'` in `apps/web/site.ts` (read by `apps/web/vite.config.ts` and the Playwright smoke test; flip it to `/Musalytics/` only together with the GitHub repo rename) and `<BrowserRouter basename={import.meta.env.BASE_URL}>` in `apps/web/src/main.tsx` must stay in sync. Never hardcode absolute paths (`/music`, `/favicon.svg`) - they 404 on Pages.
- **`watch-history.json` in the repo root is real personal data** - gitignored, never commit it or any fixture derived from a full real file without asking. Test fixtures should be small grep-selected slices.
- **oxfmt and oxlint exclude `apps/web/public/`** (data files, incl. the example export), the native projects, `.expo` and `*.generated.ts` (`ignorePatterns` in `.oxfmtrc.json` / `.oxlintrc.json`). Generated files are checked by their own `--check` scripts instead.
- **`packages/core` is pure TS: no DOM, no React Native** (its tsconfig has no DOM lib; `src/env.d.ts` lists the only globals allowed). Platform APIs go through the ports in `packages/core/src/ports.ts` (SHA-1, ByteSource, abortError, Prefs, newId); web adapters live in `apps/web/src/lib/ports.ts`.
- **One React version**: `react` / `react-dom` are pinned exactly; `bun run check` also runs `scripts/check-single-react.ts`.
- TypeScript is strict + `noUncheckedIndexedAccess`, TS 6 (no `baseUrl` - it errors; use `paths` alone).
- oxfmt enforces tabs + double quotes and sorts imports; it also formats Markdown, YAML, JSON, HTML and CSS. A husky pre-commit hook (`.husky/pre-commit`, installed by `bun install` via `prepare`) runs lint-staged: `oxlint --fix` then `oxfmt` on staged JS/TS, `oxfmt` on everything else, and re-stages the result. Errors without a safe fix block the commit. Lint suppressions use `// oxlint-disable-next-line <rule> -- <reason>`.

## Architecture

Bun workspaces monorepo (`docs/MOBILE.md` §2.1): the website lives in `apps/web` (`@musalytics/web`), the platform-free logic in `packages/core` (`@musalytics/core`, imported as `@musalytics/core/<path>`), design tokens in `packages/tokens`. The root `package.json` only delegates scripts, so every command above runs from the repo root. `.github/workflows`, `docs/`, `.oxlintrc.json`, `.oxfmtrc.json` and the single `bun.lock` stay at the root.

Three-layer SPA (Vite 8 + React 19 + TS):

1. **Ingestion** (Phase 1, worker + client in `apps/web/src/ingestion/`, pure parsing in `packages/core/src/ingestion/`): Web Worker parses Takeout JSON (`File.text()` + `JSON.parse`; ≤100MB ceiling, no streaming parser yet), normalizes to `StreamRecord`, dedupes by `sha1(time + videoId)`, bulk-inserts into Dexie (IndexedDB). Normalization details in BLUEPRINT §2 - including locale-prefix stripping (`"Vous avez regardé X"` - the real export is French) and the `"Release - Topic"` artist trap.
2. **Storage** (`apps/web/src/db/`): Dexie tables `streams` + `meta` (+ likes / snapshots / artistOrigins). Data persists across sessions; `navigator.storage.persist()` (probed in `apps/web/src/lib/storage.ts`) prevents eviction. Aggregations are pure O(n) passes in `packages/core/src/analytics/` - no query engine, no WASM (dataset is ~56k rows / ≤100MB).
3. **UI**: `apps/web/src/pages/` - four routes (`/music`, `/video`, `/map`, `/import`) with a sidebar (`apps/web/src/App.tsx`), replaced by a bottom tab bar, chip filters and row leaderboards under 640px (`useIsPhone`, MOBILE.md Phase W1). shadcn/ui v4 (base-ui flavor) + Tailwind v4, dark-mode-first. Charts: Recharts. Shared time-filter state: Zustand store (planned).

**Analytics run in a worker, not on the UI thread** (Phase 9). Pages get their numbers through `useAnalytics` (`apps/web/src/state/useAnalytics.ts`) from the analytics worker (`apps/web/src/analytics/analytics.worker.ts`), which owns the dataset and reads IndexedDB itself - never add a `useMemo` that scans `records`, or a `records`-driven component prop, or page navigation blocks the thread for hundreds of ms at real dataset sizes. The dataset store still keeps `records` in memory, but only for what genuinely needs rows on the UI thread (snapshot saves, origins ranking). Every request in `packages/core/src/analytics/protocol.ts` must survive `structuredClone`.

Blueprint phases 0-9 are implemented. Read `docs/BLUEPRINT.md` §5 for what each phase covers and why.
