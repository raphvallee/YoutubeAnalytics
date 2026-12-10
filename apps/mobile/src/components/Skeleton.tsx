import { useEffect } from "react";
import { type DimensionValue, StyleSheet, View } from "react-native";
import Animated, {
	cancelAnimation,
	Easing,
	interpolate,
	useAnimatedStyle,
	useSharedValue,
	withRepeat,
	withTiming,
} from "react-native-reanimated";
import { colors, radius } from "@/theme";

export type SkeletonProps = {
	width?: DimensionValue;
	height?: number;
	borderRadius?: number;
};

/** Loading placeholder with a shimmer sweep, run on the UI thread (§3.1). */
export function Skeleton({
	width = "100%",
	height = 16,
	borderRadius = radius.pill,
}: SkeletonProps) {
	const progress = useSharedValue(0);

	useEffect(() => {
		progress.value = withRepeat(
			withTiming(1, { duration: 1200, easing: Easing.inOut(Easing.ease) }),
			-1,
		);
		return () => cancelAnimation(progress);
	}, [progress]);

	const sweep = useAnimatedStyle(() => ({
		transform: [
			{ translateX: `${interpolate(progress.value, [0, 1], [-100, 100])}%` },
		],
	}));

	return (
		<View
			testID="skeleton"
			accessibilityLabel="Loading"
			style={[styles.base, { width, height, borderRadius }]}
		>
			<Animated.View style={[StyleSheet.absoluteFill, styles.shine, sweep]} />
		</View>
	);
}

const styles = StyleSheet.create({
	base: { backgroundColor: colors.muted, overflow: "hidden" },
	shine: { backgroundColor: "rgba(255, 255, 255, 0.06)", width: "60%" },
});
