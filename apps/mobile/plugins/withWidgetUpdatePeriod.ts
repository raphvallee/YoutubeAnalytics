/**
 * Hourly re-render for the Android "On this day" widget (docs/MOBILE.md
 * §6.8). `expo-widgets` writes every widget's `appwidget-provider` with
 * `updatePeriodMillis="0"`, and Android has no widget timelines, so the
 * widget would keep showing the day it was last rendered. The widget holds
 * 14 days of entries and picks today's when it renders (`src/widgets`);
 * this plugin asks the system for an update every hour, so the entry changes
 * within an hour of midnight without the app running. The system does not
 * wake a sleeping device for it and enforces a 30 minute floor.
 *
 * Runs as a finalized mod, after `expo-widgets` has written its files.
 */

/// <reference types="node" />

import fs from "node:fs";
import path from "node:path";

import { type ConfigPlugin, withFinalizedMod } from "expo/config-plugins";

export const ON_THIS_DAY_INFO = "on_this_day_info.xml";
export const UPDATE_PERIOD_MS = 60 * 60 * 1000;

export const withWidgetUpdatePeriod: ConfigPlugin = (config) =>
	withFinalizedMod(config, [
		"android",
		async (c) => {
			const file = path.join(
				c.modRequest.platformProjectRoot,
				"app/src/main/res/xml",
				ON_THIS_DAY_INFO,
			);
			if (!fs.existsSync(file)) {
				throw new Error(
					`withWidgetUpdatePeriod: ${file} not found (did expo-widgets rename it?)`,
				);
			}
			const xml = fs.readFileSync(file, "utf8");
			const next = xml.replace(
				/android:updatePeriodMillis="\d+"/,
				`android:updatePeriodMillis="${UPDATE_PERIOD_MS}"`,
			);
			if (next === xml && !xml.includes(String(UPDATE_PERIOD_MS))) {
				throw new Error(
					"withWidgetUpdatePeriod: no updatePeriodMillis attribute to patch",
				);
			}
			fs.writeFileSync(file, next);
			return c;
		},
	]);
