import { Stack } from "expo-router";

import { tabStackOptions } from "@/navigation/stackOptions";

export default function LibraryStack() {
	return (
		<Stack screenOptions={tabStackOptions}>
			<Stack.Screen name="index" options={{ title: "Library" }} />
		</Stack>
	);
}
