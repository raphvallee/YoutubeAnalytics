/**
 * Dynamic layer over `app.json`: what depends on the feature flags in
 * `src/constants/features.ts` (so a flag flips native config and the JS code
 * path together), plus the local plugins (backup rules, the hourly "On this
 * day" widget update, the app shortcut icons).
 */

import type { ConfigContext, ExpoConfig } from "expo/config";

import { withBackupRules } from "./plugins/withBackupRules.ts";
import { withShortcutIcons } from "./plugins/withShortcutIcons.ts";
import { withWidgetUpdatePeriod } from "./plugins/withWidgetUpdatePeriod.ts";
import { SHARE_TARGET_ENABLED } from "./src/constants/features.ts";

/** What the share target accepts: Takeout history, playlists and zips. */
const SHARE_MIME_TYPES = [
	"application/json",
	"application/zip",
	"application/x-zip-compressed",
	"text/csv",
	"text/comma-separated-values",
];

export default ({ config }: ConfigContext): ExpoConfig => {
	const plugins = [...(config.plugins ?? [])];
	if (SHARE_TARGET_ENABLED) {
		plugins.push([
			"expo-sharing",
			{
				ios: {
					enabled: true,
					activationRule: { supportsFileWithMaxCount: 10 },
				},
				android: {
					enabled: true,
					singleShareMimeTypes: SHARE_MIME_TYPES,
					multipleShareMimeTypes: SHARE_MIME_TYPES,
				},
			},
		]);
	}
	return withWidgetUpdatePeriod(
		withShortcutIcons(withBackupRules({ ...config, plugins } as ExpoConfig)),
	);
};
