/**
 * The one place the website's GitHub Pages base path is defined. Vite's
 * `base`, the router basename (through `import.meta.env.BASE_URL`) and the
 * Playwright smoke test all derive from it.
 *
 * Musalytics rename (docs/MOBILE.md §2.7 step 6): change this to
 * "/Musalytics/" in the same change that renames the GitHub repository, never
 * before - the Pages URL follows the repository name, so flipping it early
 * breaks the live site.
 */
export const BASE = "/YoutubeAnalytics/";
