import { Stack, useRouter } from "expo-router";
import { Alert } from "react-native";
import { Card } from "@/components/Card";
import { HeaderButton } from "@/components/HeaderButton";
import { ListRow } from "@/components/ListRow";
import { Screen } from "@/components/Screen";
import { TakeoutOnboarding } from "@/components/TakeoutOnboarding";

/** Import arrives in M4; until then the buttons say so. */
function notYet() {
	Alert.alert("Coming soon", "Importing Takeout files is not available yet.");
}

export default function LibraryScreen() {
	const router = useRouter();
	return (
		<Screen testID="library-screen">
			<Stack.Screen
				options={{
					headerRight: () => (
						<HeaderButton
							ios="gearshape"
							android="settings"
							label="Settings"
							onPress={() => router.push("/settings")}
						/>
					),
				}}
			/>
			<TakeoutOnboarding onChooseFiles={notYet} onLoadExample={notYet} />
			<Card title="On this phone">
				<ListRow title="Imported dataset" subtitle="Nothing imported" />
				<ListRow title="Liked playlist" subtitle="None" />
				<ListRow title="Snapshots" subtitle="0 saved" />
				<ListRow title="Artist origins" subtitle="0 placed" last />
			</Card>
		</Screen>
	);
}
