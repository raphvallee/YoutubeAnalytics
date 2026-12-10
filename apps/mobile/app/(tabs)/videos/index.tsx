import { useRouter } from "expo-router";
import { Button } from "@/components/Button";
import { EmptyState } from "@/components/EmptyState";
import { Icon } from "@/components/Icon";
import { Screen } from "@/components/Screen";

export default function VideosScreen() {
	const router = useRouter();
	return (
		<Screen testID="videos-screen">
			<EmptyState
				icon={<Icon ios="play.rectangle" android="smart_display" />}
				title="No videos yet"
				message="Top channels, viewing trend, the watch-time calendar and peak hours appear here once your watch history is imported."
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
