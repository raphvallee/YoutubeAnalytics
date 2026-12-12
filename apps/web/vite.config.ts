/// <reference types="vitest/config" />
import path from "node:path";

import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

import { BASE } from "./site.ts";

// https://vite.dev/config/
export default defineConfig({
	// GitHub Pages project site: https://<user>.github.io<BASE> (see site.ts)
	base: BASE,
	plugins: [react(), tailwindcss()],
	resolve: {
		alias: {
			"@": path.resolve(import.meta.dirname, "./src"),
		},
	},
	test: {
		environment: "node",
		include: ["src/**/*.test.ts"],
		// Lets `index.css?raw` load as text (the tokens test reads it).
		css: { include: [/index\.css/] },
	},
});
