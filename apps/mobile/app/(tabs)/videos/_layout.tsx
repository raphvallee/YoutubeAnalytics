import { Stack } from "expo-router";

import { tabStackOptions } from "@/navigation/stackOptions";

export default function VideosStack() {
	return (
		<Stack screenOptions={tabStackOptions}>
			<Stack.Screen name="index" options={{ title: "Videos" }} />
		</Stack>
	);
}
