/**
 * True inside a view that is being rasterized for export (share-as-image).
 * Charts read it to drop their pinned scrub tooltip and line, so nothing
 * interactive ends up in the picture. Kept apart from the capture code so
 * charts do not pull in view-shot, Skia encoding or the media library.
 */

import { createContext } from "react";

export const CaptureContext = createContext(false);
