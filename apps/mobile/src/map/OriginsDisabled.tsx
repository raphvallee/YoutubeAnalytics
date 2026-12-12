import { Button } from "@/components/Button";
import { EmptyState } from "@/components/EmptyState";
import { Icon } from "@/components/Icon";
import { useOriginsStore } from "@/state/origins";
import { colors } from "@/theme";

/**
 * What every origin-dependent feature shows while the lookup is switched off
 * (docs/MOBILE.md §2.6): one button turns it back on, and the cached origins,
 * still on disk, come straight back.
 */
export function OriginsDisabled({ title }: { title: string }) {
	const setEnabled = useOriginsStore((s) => s.setEnabled);
	const start = useOriginsStore((s) => s.start);
	return (
		<EmptyState
			icon={
				<Icon ios="globe" android="public" color={colors.mutedForeground} />
			}
			title={title}
			message="Artist origin lookup is off. It sends artist names to MusicBrainz and place names to Open-Meteo, nothing else."
			actions={
				<Button
					label="Enable artist origin lookup"
					testID="enable-origin-lookup"
					onPress={() => {
						setEnabled(true);
						void start();
					}}
					grow
				/>
			}
		/>
	);
}
