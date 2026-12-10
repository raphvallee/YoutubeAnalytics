import { useRouter } from "expo-router";
import { Button } from "@/components/Button";
import { EmptyState } from "@/components/EmptyState";
import { Icon } from "@/components/Icon";
import { Screen } from "@/components/Screen";

export default function MapScreen() {
	const router = useRouter();
	return (
		<Screen testID="map-screen">
			<EmptyState
				icon={<Icon ios="globe" android="public" />}
				title="No artists to place yet"
				message="The map shows where the artists you play come from. Import your watch history first."
				actions={
					<Button
						label="Go to Library"
						onPress={() => router.navigate("/library")}
						grow
					/>
				}
			/>
		</Screen>
	);
}
