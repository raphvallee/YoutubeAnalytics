import { Stack } from "expo-router";

import { tabStackOptions } from "@/navigation/stackOptions";

export default function MusicStack() {
	return (
		<Stack screenOptions={tabStackOptions}>
			<Stack.Screen name="index" options={{ title: "Music" }} />
		</Stack>
	);
}
