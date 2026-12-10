// jest-expo preset, plus Bun's isolated install layout: packages live under
// node_modules/.bun/<name>@<version>/node_modules/<name>, so `.bun` must not
// stop the transform (the same exception jest-expo makes for `.pnpm`).
/** @type {import('jest').Config} */
module.exports = {
	preset: "jest-expo",
	// Reanimated 4 / worklets ship a resolver that swaps their native
	// initializers for the web ones under Jest.
	resolver: require.resolve("react-native-reanimated/jest/resolver"),
	transformIgnorePatterns: [
		"/node_modules/(?!(.bun|.pnpm|react-native|@react-native|@react-native-community|expo|@expo|@expo-google-fonts|react-navigation|@react-navigation|@sentry/react-native|native-base|standard-navigation|victory-native|d3-.*|internmap))",
		"/node_modules/react-native-reanimated/plugin/",
		"/node_modules/@react-native/babel-preset/",
	],
	// Workspace packages (packages/core, packages/tokens) are transpiled too, and
	// Babel injects @babel/runtime helpers that only this app depends on.
	moduleNameMapper: {
		"^@babel/runtime/(.*)$": "<rootDir>/node_modules/@babel/runtime/$1",
	},
	// Only crawl source folders: the generated android/ tree is huge.
	roots: ["<rootDir>/src", "<rootDir>/app"],
	testPathIgnorePatterns: ["/node_modules/"],
};
