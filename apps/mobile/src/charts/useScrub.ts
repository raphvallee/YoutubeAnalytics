/**
 * Long-press scrub for the Skia charts (§3.4 "Hover tooltips": long-press
 * scrub with selection haptics, tap to pin).
 *
 * The gesture runs on the UI thread. It crosses to React only when the bucket
 * under the finger changes, which is also when the selection haptic fires.
 * After release the tooltip stays pinned on the last bucket; a tap clears it.
 */

import * as Haptics from "expo-haptics";
import { useCallback, useContext, useEffect, useMemo, useState } from "react";
import { Platform } from "react-native";
import {
	Gesture,
	type LegacyComposedGesture,
	type LegacyPanGesture,
} from "react-native-gesture-handler";
import {
	type SharedValue,
	useAnimatedReaction,
	useSharedValue,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { CaptureContext } from "@/share/CaptureContext";
import { indexAtX } from "./geometry";

export interface Scrub {
	/** Long-press scrub plus tap-to-clear, for charts with no other gesture. */
	gesture: LegacyComposedGesture;
	/** The long-press pan alone, to compose with other gestures. */
	pan: LegacyPanGesture;
	/** Bucket index under the finger (or pinned), null when nothing shows. */
	index: number | null;
	/** UI-thread copy of the index, -1 when nothing shows. */
	shared: SharedValue<number>;
	clear(): void;
}

export interface ScrubOptions {
	/** Buckets on the x axis. */
	count: number;
	/** Plot width in points (x = 0 is the first bucket). */
	width: number;
	/** Left edge of the plot inside the gesture view. */
	left: number;
	/**
	 * Maps a plot x to a bucket index; defaults to the full-width layout. The
	 * zoomable chart passes its window here.
	 */
	toIndex?: (x: number) => number;
}

export function useScrub({ count, width, left, toIndex }: ScrubOptions): Scrub {
	const [index, setIndex] = useState<number | null>(null);
	const shared = useSharedValue(-1);
	// A pinned tooltip and scrub line never end up in an exported image.
	const capturing = useContext(CaptureContext);
	useEffect(() => {
		if (capturing) shared.value = -1;
	}, [capturing, shared]);

	const onChange = useCallback((next: number) => {
		setIndex(next < 0 ? null : next);
		if (next < 0) return;
		// Android haptic constants on Android (§3.4), selection feedback on iOS.
		void (Platform.OS === "android"
			? Haptics.performAndroidHapticsAsync(Haptics.AndroidHaptics.Segment_Tick)
			: Haptics.selectionAsync());
	}, []);

	useAnimatedReaction(
		() => shared.value,
		(next, prev) => {
			if (next !== prev) scheduleOnRN(onChange, next);
		},
	);

	const { gesture, pan } = useMemo(() => {
		const pick = (x: number) => {
			"worklet";
			const px = x - left;
			return toIndex ? toIndex(px) : indexAtX(px, count, width);
		};
		const scrub = Gesture.Pan()
			.activateAfterLongPress(250)
			.onStart((e) => {
				shared.value = pick(e.x);
			})
			.onUpdate((e) => {
				shared.value = pick(e.x);
			});
		const tap = Gesture.Tap().onEnd(() => {
			shared.value = -1;
		});
		return { gesture: Gesture.Exclusive(scrub, tap), pan: scrub };
	}, [count, width, left, toIndex, shared]);

	const clear = useCallback(() => {
		shared.value = -1;
	}, [shared]);

	return {
		gesture,
		pan,
		index: !capturing && index !== null && index < count ? index : null,
		shared,
		clear,
	};
}
