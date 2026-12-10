/**
 * Fails when the workspace could load two copies of React.
 *
 * Metro (mobile) and Vite (web) both break in confusing ways when two React
 * versions end up in one bundle ("Invalid hook call"), so the monorepo pins a
 * single exact version (docs/MOBILE.md §7 M1). This checks both places where
 * a second copy could come from:
 *
 *  1. every workspace package.json that declares react / react-dom pins the
 *     same exact version (no ranges), and react-dom equals react;
 *  2. bun.lock resolves exactly one version of each, including nested copies
 *     (`some-pkg/react` keys).
 *
 *   bun scripts/check-single-react.ts   (part of `bun run check`)
 */

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dir, "..");
const PACKAGES = ["react", "react-dom"] as const;
const errors: string[] = [];

// 1. Declared versions.
const manifests = ["package.json"];
for (const group of ["apps", "packages"]) {
	let names: string[] = [];
	try {
		names = readdirSync(join(root, group));
	} catch {
		continue;
	}
	for (const name of names) manifests.push(join(group, name, "package.json"));
}

const declared = new Map<string, Set<string>>();
for (const rel of manifests) {
	let pkg: Record<string, Record<string, string> | undefined>;
	try {
		pkg = JSON.parse(readFileSync(join(root, rel), "utf8"));
	} catch {
		continue;
	}
	for (const field of [
		"dependencies",
		"devDependencies",
		"peerDependencies",
	] as const) {
		for (const dep of PACKAGES) {
			const spec = pkg[field]?.[dep];
			if (!spec) continue;
			if (field !== "peerDependencies" && !/^\d+\.\d+\.\d+$/.test(spec)) {
				errors.push(
					`${rel}: ${field}.${dep} is "${spec}", pin an exact version`,
				);
			}
			if (field !== "peerDependencies") {
				const set = declared.get(dep) ?? new Set<string>();
				set.add(spec);
				declared.set(dep, set);
			}
		}
	}
}

// 2. Resolved versions in the lockfile.
const lock = readFileSync(join(root, "bun.lock"), "utf8");
const resolved = new Map<string, Set<string>>();
for (const dep of PACKAGES) {
	// Matches `"react": ["react@19.2.8", ...` and nested `"pkg/react": [...`.
	const re = new RegExp(
		String.raw`"(?:[^"]*/)?${dep}": \["${dep}@([^"]+)"`,
		"g",
	);
	const set = new Set<string>();
	for (const m of lock.matchAll(re)) set.add(m[1] as string);
	resolved.set(dep, set);
}

for (const dep of PACKAGES) {
	const d = [...(declared.get(dep) ?? [])];
	const r = [...(resolved.get(dep) ?? [])];
	if (d.length > 1)
		errors.push(`${dep} declared with several versions: ${d.join(", ")}`);
	if (r.length > 1)
		errors.push(`bun.lock resolves several ${dep} versions: ${r.join(", ")}`);
	if (d.length === 1 && r.length === 1 && d[0] !== r[0]) {
		errors.push(`${dep}: declared ${d[0]} but bun.lock resolves ${r[0]}`);
	}
}
const react = [...(resolved.get("react") ?? [])][0];
const reactDom = [...(resolved.get("react-dom") ?? [])][0];
if (react && reactDom && react !== reactDom) {
	errors.push(`react ${react} and react-dom ${reactDom} differ`);
}

if (errors.length > 0) {
	console.error("single-react check failed:");
	for (const e of errors) console.error(`  - ${e}`);
	process.exit(1);
}
console.log(
	`single-react check: react ${react ?? "(none)"}, react-dom ${reactDom ?? "(none)"}`,
);
