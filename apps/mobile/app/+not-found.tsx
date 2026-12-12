import { Link, Stack } from "expo-router";

import { EmptyState } from "@/components/EmptyState";
import { Screen } from "@/components/Screen";

export default function NotFound() {
	return (
		<Screen>
			<Stack.Screen options={{ headerShown: true, title: "Not found" }} />
			<EmptyState title="This page does not exist">
				<Link href="/music">Back to Music</Link>
			</EmptyState>
		</Screen>
	);
}
