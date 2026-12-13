/**
 * Native fingerprints for CI (.github/workflows/mobile-native.yml): one hash
 * per platform of everything the generated native project is made from
 * (`@expo/fingerprint`: app config, config plugins, autolinked native
 * modules, local modules), plus the root `patches/` folder, which the
 * fingerprint does not see from `apps/mobile`. Two commits with the same hash
 * compile the same native code, so CI can reuse a native build across them.
 *
 *   bun scripts/fingerprint.ts      # prints android=<hash> and ios=<hash>
 */

import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

import { createFingerprintAsync } from "@expo/fingerprint";

const projectRoot = resolve(import.meta.dir, "..");
const patchesDir = resolve(projectRoot, "../../patches");

const patches = createHash("sha1");
for (const name of readdirSync(patchesDir).sort()) {
	patches.update(name).update(readFileSync(join(patchesDir, name)));
}
const patchesHash = patches.digest("hex");

for (const platform of ["android", "ios"] as const) {
	const { hash } = await createFingerprintAsync(projectRoot, {
		platforms: [platform],
	});
	const combined = createHash("sha1")
		.update(hash)
		.update(patchesHash)
		.digest("hex");
	console.log(`${platform}=${combined}`);
}
