import { openBrowserAsync } from "expo-web-browser";
import { StyleSheet, View } from "react-native";

import { colors, fonts, space } from "@/theme";

import { AppText } from "./AppText";
import { Button } from "./Button";
import { EmptyState } from "./EmptyState";
import { Icon } from "./Icon";

const TAKEOUT_URL = "https://takeout.google.com/";

/** Same steps as the README "Get your data" section (§6.7). */
export const TAKEOUT_STEPS = [
	'Deselect all, then select only "YouTube and YouTube Music".',
	'Under "Multiple formats", set history to JSON.',
	'Under "All YouTube data included", keep only history.',
] as const;

export type TakeoutOnboardingProps = {
	onChooseFiles?: () => void;
	onLoadExample?: () => void;
};

/**
 * First-run explainer for the Library and Music tabs. Import itself lands in
 * M4, so the two buttons are wired by the caller (no-ops until then).
 */
export function TakeoutOnboarding({
	onChooseFiles,
	onLoadExample,
}: TakeoutOnboardingProps) {
	return (
		<EmptyState
			icon={<Icon ios="square.and.arrow.down" android="download" />}
			title="Bring your YouTube history"
			message="Musalytics reads a Google Takeout export. Everything stays on this phone."
			actions={
				<>
					<Button label="Choose files" onPress={onChooseFiles} grow />
					<Button
						label="Load example"
						variant="secondary"
						onPress={onLoadExample}
						grow
					/>
				</>
			}
		>
			<View style={styles.steps}>
				{TAKEOUT_STEPS.map((step, i) => (
					<View key={step} style={styles.step}>
						<View style={styles.badge}>
							<AppText variant="mono" style={styles.badgeText}>
								{i + 1}
							</AppText>
						</View>
						<AppText variant="label" style={styles.stepText}>
							{step}
						</AppText>
					</View>
				))}
			</View>
			<Button
				label="Open takeout.google.com"
				variant="secondary"
				icon={
					<Icon
						ios="safari"
						android="open_in_new"
						size={16}
						color={colors.foreground}
					/>
				}
				onPress={() => {
					void openBrowserAsync(TAKEOUT_URL);
				}}
			/>
		</EmptyState>
	);
}

const styles = StyleSheet.create({
	steps: { alignSelf: "stretch", gap: space.sm, marginVertical: space.sm },
	step: { flexDirection: "row", gap: space.sm, alignItems: "flex-start" },
	badge: {
		width: 22,
		height: 22,
		borderRadius: 11,
		backgroundColor: colors.secondary,
		alignItems: "center",
		justifyContent: "center",
	},
	badgeText: { fontFamily: fonts.monoMedium, fontSize: 11 },
	stepText: { flex: 1, color: colors.foreground, paddingTop: 3 },
});
