/**
 * Share-as-image (§4 "PNG export of any chart"): the phone version of the web
 * PNG button. Reusable by any screen (M9 builds on it).
 *
 * 1. `react-native-view-shot` rasterizes the view at 2x its size in points.
 * 2. Skia composites it on the export background (`#0d0d0d`) with a 12pt
 *    margin, as the web export does, and encodes a PNG.
 * 3. The PNG goes to the system share sheet (`expo-sharing`) or the gallery
 *    (`expo-media-library`, write-only permission).
 */

import { chart } from "@musalytics/tokens";
import { File, Paths } from "expo-file-system";
import * as MediaLibrary from "expo-media-library";
import * as Sharing from "expo-sharing";
import type { ComponentRef, RefObject } from "react";
import type { View } from "react-native";
import { ImageFormat, Skia } from "react-native-skia";
import { captureRef } from "react-native-view-shot";

/** The host instance a `View` ref points at. */
export type ViewHandle = ComponentRef<typeof View>;

export const EXPORT_MARGIN = 12;
export const EXPORT_SCALE = 2;

/** "Favorite artists" -> "musalytics-favorite-artists". */
export function exportFileStem(title: string): string {
	const slug = title
		.toLowerCase()
		.normalize("NFKD")
		.replace(/[̀-ͯ]/g, "")
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-+|-+$/g, "")
		.slice(0, 48);
	return slug ? `musalytics-${slug}` : "musalytics";
}

/** Output size in pixels of a view of `w` x `h` points. */
export function exportSize(
	w: number,
	h: number,
): { width: number; height: number } {
	return {
		width: Math.round((w + EXPORT_MARGIN * 2) * EXPORT_SCALE),
		height: Math.round((h + EXPORT_MARGIN * 2) * EXPORT_SCALE),
	};
}

function measure(view: ViewHandle): Promise<{ width: number; height: number }> {
	return new Promise((resolve) => {
		view.measure((_x, _y, width, height) => resolve({ width, height }));
	});
}

/** Rasterize `ref` into a PNG file in the cache directory. */
export async function captureViewToPng(
	ref: RefObject<ViewHandle | null>,
	title: string,
): Promise<File> {
	const view = ref.current;
	if (!view) throw new Error("Nothing to capture");
	const { width, height } = await measure(view);
	const shotUri = await captureRef(ref, {
		format: "png",
		result: "tmpfile",
		width: width * EXPORT_SCALE,
		height: height * EXPORT_SCALE,
	});
	const shot = new File(shotUri);
	try {
		const encoded = Skia.Data.fromBytes(await shot.bytes());
		const image = Skia.Image.MakeImageFromEncoded(encoded);
		if (!image) throw new Error("Could not read the captured image");
		const size = exportSize(width, height);
		const surface = Skia.Surface.MakeOffscreen(size.width, size.height);
		if (!surface) throw new Error("Could not create an image surface");
		const canvas = surface.getCanvas();
		canvas.drawColor(Skia.Color(chart.exportBackground));
		const m = EXPORT_MARGIN * EXPORT_SCALE;
		canvas.drawImageRect(
			image,
			Skia.XYWHRect(0, 0, image.width(), image.height()),
			Skia.XYWHRect(m, m, size.width - m * 2, size.height - m * 2),
			Skia.Paint(),
		);
		surface.flush();
		const png = await surface
			.makeImageSnapshot()
			.encodeToBytes(ImageFormat.PNG, 100);
		const out = new File(
			Paths.cache,
			`${exportFileStem(title)}-${Date.now()}.png`,
		);
		out.create({ overwrite: true });
		out.write(png);
		return out;
	} finally {
		if (shot.exists) shot.delete();
	}
}

export async function shareImage(file: File, title: string): Promise<void> {
	await Sharing.shareAsync(file.uri, {
		mimeType: "image/png",
		UTI: "public.png",
		dialogTitle: title,
	});
}

/** Save to the gallery. Resolves false when the user denies access. */
export async function saveImageToGallery(file: File): Promise<boolean> {
	const permission = await MediaLibrary.requestPermissionsAsync(true, [
		"photo",
	]);
	if (!permission.granted) return false;
	await MediaLibrary.Asset.create(file.uri);
	return true;
}
