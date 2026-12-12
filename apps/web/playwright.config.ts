import { defineConfig } from "@playwright/test";

const ci = Boolean(process.env.CI);

export default defineConfig({
	testDir: "tests/e2e",
	timeout: 30_000,
	// Every test gets its own browser context (fresh IndexedDB), so tests in
	// one file need not share a worker. On CI one worker per core: the two
	// 120k-row tests then run beside the short ones instead of after them.
	fullyParallel: true,
	workers: ci ? "100%" : undefined,
	use: {
		baseURL: "http://localhost:4173",
	},
	webServer: {
		command: "bun run preview --port 4173 --strictPort",
		port: 4173,
		reuseExistingServer: true,
	},
});
