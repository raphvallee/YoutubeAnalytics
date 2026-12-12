/**
 * Where the update gate reads `version.json` (docs/MOBILE.md §6.10): the file
 * ships in `apps/web/public/` and is deployed with the website, so its URL
 * follows the site's one base-path constant and moves with the repo rename.
 */

import { BASE } from "../../../web/site";

export const SITE_ORIGIN = "https://raphvallee.github.io";

export function versionUrl(base: string = BASE): string {
	return `${SITE_ORIGIN}${base}version.json`;
}
