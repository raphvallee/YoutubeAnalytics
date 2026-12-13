/**
 * The export half of share-as-image, shared by `ShareableCard` and the
 * artist sheet: hide what must stay out of the picture, rasterize, then share
 * or save.
 *
 * While `capturing` is true the captured subtree is wrapped in
 * `CaptureContext`: charts drop their pinned scrub tooltip and line
 * (`useScrub`), and the wrapper paints the export background, so the image is
 * the card on `#0d0d0d` with nothing interactive in it, like the web PNG.
 */

import { type RefObject, useState } from "react";
import { Alert, Platform, ToastAndroid } from "react-native";

import type { MenuItem } from "@/components/Menu";
import { uiIcons } from "@/theme/uiIcons";

import {
	captureViewToPng,
	saveImageToGallery,
	shareImage,
	type ViewHandle,
} from "./captureImage";

export { CaptureContext } from "./CaptureContext";

export type ExportTarget = "share" | "gallery" | "files";

const nextFrame = () =>
	new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

function notify(message: string): void {
	if (Platform.OS === "android") ToastAndroid.show(message, ToastAndroid.SHORT);
	else Alert.alert(message);
}

/** Menu entries for the share button, per platform (§4 "PNG button"). */
export function exportMenuItems(
	exportAs: (target: ExportTarget) => void,
): MenuItem[] {
	const items: MenuItem[] = [
		{
			label: "Share image",
			icon: uiIcons.share,
			onPress: () => exportAs("share"),
		},
		{
			label: Platform.OS === "ios" ? "Save to Photos" : "Save to gallery",
			icon: uiIcons.download,
			onPress: () => exportAs("gallery"),
		},
	];
	if (Platform.OS === "ios") {
		// iOS has no direct "write to Files" call: the share sheet's own
		// "Save to Files" action is the system path.
		items.push({ label: "Save to Files", onPress: () => exportAs("files") });
	}
	return items;
}

export function useImageExport(
	ref: RefObject<ViewHandle | null>,
	title: string,
) {
	const [capturing, setCapturing] = useState(false);

	const exportAs = async (target: ExportTarget) => {
		setCapturing(true);
		// Two frames: React hides the controls and tooltip, then the UI
		// thread draws the charts without their scrub line.
		await nextFrame();
		await nextFrame();
		try {
			const file = await captureViewToPng(ref, title);
			setCapturing(false);
			if (target === "gallery") {
				if (await saveImageToGallery(file)) {
					notify(
						Platform.OS === "ios" ? "Saved to Photos" : "Saved to gallery",
					);
				} else {
					notify("Allow photo access to save images");
				}
			} else {
				await shareImage(file, title);
			}
		} catch (err) {
			setCapturing(false);
			Alert.alert(
				"Could not export the image",
				err instanceof Error ? err.message : String(err),
			);
		}
	};

	return { capturing, exportAs };
}
