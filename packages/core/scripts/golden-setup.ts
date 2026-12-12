/**
 * Extract the current HEAD revision of every analytics module into
 * `packages/core/src/.golden-baseline/` so `scripts/golden-check.ts` and
 * `scripts/bench-ab.ts` can import the pre-change implementation beside the
 * current one and compare or time them over identical records.
 *
 * The baseline lives under `packages/core/src/` on purpose: its own relative
 * imports stay correct, and the `@/...` imports of revisions from before the
 * core package existed are rewritten to relative paths, so no extra build
 * config is needed. It is gitignored - never commit it, and never ship it.
 *
 * Each module is looked up at its current location first, then at the paths
 * it had before the monorepo move, so an older revision still works as a ref.
 *
 *   bun run golden:setup [ref]
 */

import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const MODULES = [
	"queries",
	"likes",
	"buckets",
	"youtube",
	"heatmap",
	"compare",
	"channelAttribution",
	"topByPlays",
];

/** Where the analytics modules lived over time, newest first. */
const CANDIDATES = [
	"packages/core/src/analytics",
	"apps/web/src/analytics",
	"src/analytics",
];

const pkg = join(dirname(fileURLToPath(import.meta.url)), "..");
const root = join(pkg, "..", "..");
const out = join(pkg, "src", ".golden-baseline");
mkdirSync(out, { recursive: true });

let ref = "HEAD";
const arg = process.argv[2];
if (arg) {
	// Compare against an explicit revision, e.g. a commit or a branch name.
	ref = arg;
}

function showAt(rev: string, path: string): string | null {
	try {
		return execFileSync("git", ["show", `${rev}:${path}`], {
			cwd: root,
			encoding: "utf8",
			maxBuffer: 8 * 1024 * 1024,
			stdio: ["ignore", "pipe", "ignore"],
		});
	} catch {
		return null;
	}
}

/**
 * Old revisions import through the web `@/` alias. The baseline sits one level
 * under `src/`, so `@/x/y` becomes `../x/y`, and `@/db/types` (which moved to
 * the core package as `model/types`) becomes `../model/types`.
 */
function rewriteAlias(source: string): string {
	return source.replace(
		/(["'])@\/([^"']+)\1/g,
		(_m, quote: string, spec: string) => {
			const target = spec === "db/types" ? "model/types" : spec;
			return `${quote}../${target}${quote}`;
		},
	);
}

for (const mod of MODULES) {
	let found: { path: string; source: string } | null = null;
	for (const dir of CANDIDATES) {
		const path = `${dir}/${mod}.ts`;
		const source = showAt(ref, path);
		if (source !== null) {
			found = { path, source };
			break;
		}
	}
	if (!found) throw new Error(`${mod}.ts not found at ${ref}`);
	writeFileSync(join(out, `${mod}.ts`), rewriteAlias(found.source), "utf8");
	console.log(`extracted ${found.path} @ ${ref}`);
}

console.log(`\nbaseline written to ${out} (${MODULES.length} modules)`);
console.log("next: bun run golden   # output-identity gate");
console.log("      bun run bench:ab # before/after timings");
