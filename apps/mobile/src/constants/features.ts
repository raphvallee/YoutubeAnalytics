/**
 * Feature flags, in one place (docs/MOBILE.md §1 "Receiving files").
 *
 * `app.config.ts` reads this file too, so a flag that needs native config
 * (a share extension, an intent filter) flips both the native project and
 * the JS code path together. Changing a native flag needs a new build.
 */

/**
 * Receive files from the system share sheet: an iOS Share Extension and an
 * Android `SEND` / `SEND_MULTIPLE` share target through `expo-sharing`.
 * Off by default: `expo-sharing` receiving is experimental, and "Open in" /
 * "Open with" (always on) is the supported path.
 */
export const SHARE_TARGET_ENABLED = false;
