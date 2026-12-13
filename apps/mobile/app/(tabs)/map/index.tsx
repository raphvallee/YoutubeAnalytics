import { useRouter } from "expo-router";

import { Button } from "@/components/Button";
import { EmptyState } from "@/components/EmptyState";
import { Icon } from "@/components/Icon";
import { Screen } from "@/components/Screen";
import { Skeleton } from "@/components/Skeleton";
import { MapDashboard } from "@/map/MapDashboard";
import { useLibraryStatus } from "@/state/library";

export default function MapScreen() {
	const status = useLibraryStatus();
	const router = useRouter();

	if (status === "loading") {
		return (
			<Screen>
				<Skeleton height={16} width="45%" />
				<Skeleton height={36} />
				<Skeleton height={220} />
				<Skeleton height={320} />
			</Screen>
		);
	}

	if (status === "ready") return <MapDashboard />;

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
