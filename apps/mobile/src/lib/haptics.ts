/**
 * One place for haptic feedback (docs/MOBILE.md §5.1, §3.4). Android plays
 * the system haptic constants (they follow the user's touch-feedback
 * setting and the device's tuned effects), iOS the UIKit feedback
 * generators. Every call is fire-and-forget: a device without a vibrator, or
 * haptics turned off in system settings, simply gets nothing.
 *
 * Reduce Motion is not consulted: it governs animation, and both systems
 * already let the user turn touch feedback off on their own.
 */

import * as Haptics from "expo-haptics";
import { Platform } from "react-native";

const android = Platform.OS === "android";

function run(promise: Promise<void>): void {
	promise.catch(() => {});
}

/** A tick while scrubbing a chart from one point to the next. */
export function hapticSelection(): void {
	run(
		android
			? Haptics.performAndroidHapticsAsync(Haptics.AndroidHaptics.Segment_Tick)
			: Haptics.selectionAsync(),
	);
}

/** A pill, chip or segment changed the view (light impact). */
export function hapticChange(): void {
	run(
		android
			? Haptics.performAndroidHapticsAsync(Haptics.AndroidHaptics.Virtual_Key)
			: Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light),
	);
}

/** A long-press opened a context menu or sheet. */
export function hapticLongPress(): void {
	run(
		android
			? Haptics.performAndroidHapticsAsync(Haptics.AndroidHaptics.Long_Press)
			: Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium),
	);
}

/** An import (or another long task) finished well. */
export function hapticSuccess(): void {
	run(
		android
			? Haptics.performAndroidHapticsAsync(Haptics.AndroidHaptics.Confirm)
			: Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success),
	);
}

/** A destructive confirm is on screen (Replace, Clear data), or a run failed. */
export function hapticWarning(): void {
	run(
		android
			? Haptics.performAndroidHapticsAsync(Haptics.AndroidHaptics.Reject)
			: Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning),
	);
}
