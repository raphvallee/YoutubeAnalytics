import { useRouter } from "expo-router";

import { Button } from "@/components/Button";
import { EmptyState } from "@/components/EmptyState";
import { Icon } from "@/components/Icon";
import { Screen } from "@/components/Screen";
import { Skeleton } from "@/components/Skeleton";
import { useLibraryStatus } from "@/state/library";
import { VideosDashboard } from "@/videos/VideosDashboard";

export default function VideosScreen() {
	const status = useLibraryStatus();
	const router = useRouter();

	if (status === "loading") {
		return (
			<Screen>
				<Skeleton height={16} width="45%" />
				<Skeleton height={32} />
				<Skeleton height={168} />
				<Skeleton height={320} />
			</Screen>
		);
	}

	if (status === "ready") return <VideosDashboard />;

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
