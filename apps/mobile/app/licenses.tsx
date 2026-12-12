/**
 * Open-source licenses (Settings › About). The list is generated from the
 * installed runtime dependencies by `bun run licenses`.
 */

import { openBrowserAsync } from "expo-web-browser";
import { FlatList, StyleSheet } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AppText } from "@/components/AppText";
import { ListRow } from "@/components/ListRow";
import { LICENSES } from "@/settings/licenses.generated";
import { colors, space } from "@/theme";

export default function LicensesScreen() {
	const insets = useSafeAreaInsets();
	return (
		<FlatList
			data={LICENSES}
			keyExtractor={(l) => `${l.name}@${l.version}`}
			style={styles.list}
			contentContainerStyle={[
				styles.content,
				{ paddingBottom: insets.bottom + space.xl },
			]}
			contentInsetAdjustmentBehavior="automatic"
			ListHeaderComponent={
				<AppText variant="label" tone="muted" style={styles.header}>
					Musalytics is built on {LICENSES.length} open-source packages.
				</AppText>
			}
			renderItem={({ item, index }) => (
				<ListRow
					title={item.name}
					subtitle={`${item.version} · ${item.license}`}
					onPress={
						item.url
							? () => void openBrowserAsync(item.url as string)
							: undefined
					}
					last={index === LICENSES.length - 1}
				/>
			)}
			testID="licenses-screen"
		/>
	);
}

const styles = StyleSheet.create({
	list: { flex: 1, backgroundColor: colors.background },
	content: { paddingHorizontal: space.lg },
	header: { paddingVertical: space.md },
});
