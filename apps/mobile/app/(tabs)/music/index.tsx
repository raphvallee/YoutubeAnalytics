import { useRouter } from "expo-router";
import { Screen } from "@/components/Screen";
import { Skeleton } from "@/components/Skeleton";
import { TakeoutOnboarding } from "@/components/TakeoutOnboarding";
import { useLibraryStatus } from "@/state/library";

export default function MusicScreen() {
	const status = useLibraryStatus();
	const router = useRouter();

	if (status === "loading") {
		return (
			<Screen>
				<Skeleton height={76} />
				<Skeleton height={220} />
			</Screen>
		);
	}

	return (
		<Screen testID="music-screen">
			<TakeoutOnboarding
				onChooseFiles={() => router.navigate("/library")}
				onLoadExample={() => router.navigate("/library")}
			/>
		</Screen>
	);
}
