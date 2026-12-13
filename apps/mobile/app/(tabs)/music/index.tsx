import { useRouter } from "expo-router";

import { Screen } from "@/components/Screen";
import { Skeleton } from "@/components/Skeleton";
import { TakeoutOnboarding } from "@/components/TakeoutOnboarding";
import { MusicDashboard } from "@/music/MusicDashboard";
import { useLibraryStatus } from "@/state/library";

export default function MusicScreen() {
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

	if (status === "ready") return <MusicDashboard />;

	return (
		<Screen testID="music-screen">
			<TakeoutOnboarding
				onChooseFiles={() => router.navigate("/library")}
				onLoadExample={() => router.navigate("/library")}
			/>
		</Screen>
	);
}
