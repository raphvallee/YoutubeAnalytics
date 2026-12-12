import { Redirect } from "expo-router";

/** The app opens on the Music tab. */
export default function Index() {
	return <Redirect href="/music" />;
}
