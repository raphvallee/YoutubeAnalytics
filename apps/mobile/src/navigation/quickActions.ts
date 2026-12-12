/**
 * Home Screen quick actions (iOS) and app shortcuts (Android), docs/MOBILE.md
 * §5.1 / §5.2: Import Takeout, On this day, World Map, each deep-linking to
 * its screen. Built on `expo-quick-actions` (dynamic items, set at launch);
 * the Android icons are vector drawables from `plugins/withShortcutIcons.ts`,
 * iOS uses SF Symbols.
 */

import * as QuickActions from "expo-quick-actions";
import { type Href, router } from "expo-router";
import { useEffect } from "react";
import { AppState, Linking, Platform } from "react-native";

export interface AppShortcut {
	id: string;
	title: string;
	/** Route the action opens. */
	href: string;
	ios: `symbol:${string}`;
	/** Drawable name written by the config plugin. */
	android: string;
}

export const APP_SHORTCUTS: readonly AppShortcut[] = [
	{
		id: "import",
		title: "Import Takeout",
		href: "/library",
		ios: "symbol:square.and.arrow.down",
		android: "shortcut_import",
	},
	{
		id: "on-this-day",
		title: "On this day",
		href: "/on-this-day",
		ios: "symbol:calendar",
		android: "shortcut_on_this_day",
	},
	{
		id: "map",
		title: "World Map",
		href: "/map",
		ios: "symbol:globe",
		android: "shortcut_map",
	},
];

/** The items handed to the OS, for one platform. */
export function quickActionItems(os: string): QuickActions.Action[] {
	return APP_SHORTCUTS.map((s) => ({
		id: s.id,
		title: s.title,
		icon: os === "ios" ? s.ios : s.android,
		params: { href: s.href },
	}));
}

/** Publish the shortcuts. Cheap and idempotent, so it runs every launch. */
export function setQuickActions(): void {
	QuickActions.setItems(quickActionItems(Platform.OS)).catch((err) =>
		console.warn("[quick-actions] setItems failed", err),
	);
}

/** The route a quick action opens, or null for an unknown action. */
export function quickActionHref(action: QuickActions.Action): string | null {
	const href = action.params?.href;
	return typeof href === "string" && href.startsWith("/") ? href : null;
}

/**
 * The in-app route of a `musalytics://` link (a widget tap), or null for
 * anything else: other schemes, the dev client's own links.
 */
export function deepLinkHref(url: string): string | null {
	const match = /^musalytics:\/\/([^?#]*)/i.exec(url);
	if (!match) return null;
	const path = (match[1] ?? "").replace(/^\/+/, "");
	if (path.startsWith("expo-development-client")) return null;
	return `/${path}`;
}

/**
 * Route quick actions (the one that launched the app, then any later one)
 * and widget deep links that arrive while the app is in the background. A
 * warm Android shortcut or widget tap reaches JS before the activity
 * resumes, and a navigation made then does not show: each waits until the
 * app is active. Foreground links are left to Expo Router. Not the
 * package's `expo-quick-actions/router` hook: it imports a private
 * `expo-router/build/hooks` path that this Expo Router no longer exports.
 */
export function useQuickActionNavigation(): void {
	useEffect(() => {
		let pending: { remove(): void } | null = null;
		const navigateWhenActive = (href: string, always: boolean) => {
			pending?.remove();
			pending = null;
			const navigate = () => setTimeout(() => router.navigate(href as Href));
			if (AppState.currentState === "active") {
				if (always) navigate();
				return;
			}
			const sub = AppState.addEventListener("change", (state) => {
				if (state !== "active") return;
				sub.remove();
				pending = null;
				navigate();
			});
			pending = sub;
		};
		const onAction = (action: QuickActions.Action) => {
			const href = quickActionHref(action);
			if (href) navigateWhenActive(href, true);
		};
		const onUrl = ({ url }: { url: string }) => {
			const href = deepLinkHref(url);
			if (href) navigateWhenActive(href, false);
		};
		if (QuickActions.initial) onAction(QuickActions.initial);
		const actionSub = QuickActions.addListener(onAction);
		const urlSub = Linking.addEventListener("url", onUrl);
		return () => {
			actionSub.remove();
			urlSub.remove();
			pending?.remove();
		};
	}, []);
}
