/**
 * Privacy settings (docs/MOBILE.md §5.1, §5.2, §6.6), both OFF by default:
 *
 * - Biometric lock: `expo-local-authentication`, locked on launch and after
 *   `LOCK_AFTER_MS` in the background. The system prompt allows the device
 *   PIN / passcode as fallback, so a failed sensor never locks the owner out.
 * - Hide in app switcher: iOS blurs the app-switcher snapshot
 *   (`enableAppSwitcherProtectionAsync`); Android sets `FLAG_SECURE`
 *   (`preventScreenCaptureAsync`), which blanks the recents thumbnail and
 *   also blocks screenshots and screen recording, hence off by default.
 */

import * as LocalAuthentication from "expo-local-authentication";
import * as ScreenCapture from "expo-screen-capture";
import { AppState, Platform } from "react-native";
import { create } from "zustand";

import { getPrefs } from "@/state/prefs";

import { lockedOnLaunch, lockOnResume } from "./lock";

export const BIOMETRIC_LOCK_KEY = "biometric-lock";
export const HIDE_SWITCHER_KEY = "hide-app-switcher";

interface PrivacyState {
	hydrated: boolean;
	lockEnabled: boolean;
	hideInSwitcher: boolean;
	locked: boolean;
	authenticating: boolean;
	init(): Promise<void>;
	unlock(): Promise<boolean>;
	/** Turning the lock on asks for one successful authentication first. */
	setLockEnabled(on: boolean): Promise<string | null>;
	setHideInSwitcher(on: boolean): void;
}

async function applySwitcherProtection(on: boolean): Promise<void> {
	try {
		if (Platform.OS === "ios") {
			if (on) await ScreenCapture.enableAppSwitcherProtectionAsync(0.8);
			else await ScreenCapture.disableAppSwitcherProtectionAsync();
		} else if (on) {
			await ScreenCapture.preventScreenCaptureAsync("privacy");
		} else {
			await ScreenCapture.allowScreenCaptureAsync("privacy");
		}
	} catch (err) {
		console.warn("[privacy] app switcher protection:", err);
	}
}

/** Why the lock cannot be turned on, or null when it can. */
async function lockUnavailableReason(): Promise<string | null> {
	// A PIN-only device is fine: the prompt falls back to the device credential.
	const level = await LocalAuthentication.getEnrolledLevelAsync();
	if (level === LocalAuthentication.SecurityLevel.NONE) {
		return "Set up a screen lock (and a fingerprint or face) in the system settings first.";
	}
	return null;
}

function authenticate() {
	return LocalAuthentication.authenticateAsync({
		promptMessage: "Unlock Musalytics",
		cancelLabel: "Cancel",
	});
}

let initing: Promise<void> | null = null;

export const usePrivacyStore = create<PrivacyState>((set, get) => ({
	hydrated: false,
	lockEnabled: false,
	hideInSwitcher: false,
	locked: false,
	authenticating: false,

	init() {
		initing ??= (async () => {
			try {
				const prefs = await getPrefs();
				const lockEnabled = prefs.get(BIOMETRIC_LOCK_KEY) === "1";
				const hideInSwitcher = prefs.get(HIDE_SWITCHER_KEY) === "1";
				set({
					lockEnabled,
					hideInSwitcher,
					locked: lockedOnLaunch(lockEnabled),
				});
				if (hideInSwitcher) await applySwitcherProtection(true);
			} finally {
				// Never keep the app behind the splash because prefs failed.
				set({ hydrated: true });
			}
		})();
		return initing;
	},

	async unlock() {
		if (get().authenticating) return false;
		set({ authenticating: true });
		try {
			const result = await authenticate();
			if (result.success) set({ locked: false });
			return result.success;
		} catch {
			return false;
		} finally {
			set({ authenticating: false });
		}
	},

	async setLockEnabled(on) {
		if (on) {
			const reason = await lockUnavailableReason();
			if (reason) return reason;
			set({ authenticating: true });
			try {
				const result = await authenticate();
				if (!result.success) return null;
			} finally {
				set({ authenticating: false });
			}
		}
		set({ lockEnabled: on, locked: false });
		(await getPrefs()).set(BIOMETRIC_LOCK_KEY, on ? "1" : null);
		return null;
	},

	setHideInSwitcher(on) {
		set({ hideInSwitcher: on });
		void getPrefs().then((p) => p.set(HIDE_SWITCHER_KEY, on ? "1" : null));
		void applySwitcherProtection(on);
	},
}));

/** Lock again after a long enough stay in the background. */
export function startPrivacyWatch(): () => void {
	let backgroundedAt: number | null = null;
	const sub = AppState.addEventListener("change", (state) => {
		const store = usePrivacyStore.getState();
		if (state === "background") {
			// The system authentication screen (device PIN fallback) can send
			// the app to the background; that is not the user leaving.
			if (!store.authenticating) backgroundedAt = Date.now();
			return;
		}
		if (state !== "active") return;
		if (
			lockOnResume({
				enabled: store.lockEnabled,
				backgroundedAt,
				now: Date.now(),
			})
		) {
			usePrivacyStore.setState({ locked: true });
		}
		backgroundedAt = null;
	});
	return () => sub.remove();
}
