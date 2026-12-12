/**
 * Local Expo module behind the artist-origin lookup's background support
 * (docs/MOBILE.md §5.1, §5.2). Android: a dataSync foreground service with a
 * progress notification (Live Update on Android 16). iOS: a
 * `BGContinuedProcessingTask`, best effort. Both: a native timer for pacing.
 *
 * Optional on purpose: Jest and any build without the native side get `null`,
 * and the lookup falls back to `setTimeout` and no notification.
 */

import { type NativeModule, requireOptionalNativeModule } from "expo";

export type StopReason = "notification" | "timeout" | "expired";

type OriginLookupEvents = {
	onStopRequested(event: { reason: StopReason }): void;
};

declare class OriginLookupNativeModule extends NativeModule<OriginLookupEvents> {
	sleep(ms: number): Promise<void>;
	/** Start the background session. False when the OS refused it. */
	start(title: string, text: string): boolean;
	update(done: number, total: number, text: string): void;
	stop(): void;
}

export const OriginLookupNative =
	requireOptionalNativeModule<OriginLookupNativeModule>("OriginLookup");
