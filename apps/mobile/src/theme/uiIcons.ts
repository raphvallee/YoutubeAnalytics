/**
 * Image icons for native menus and Android header toolbars, which take image
 * sources rather than symbol names. Rendered by `bun run icons` from
 * Material Icons paths (scripts/render-icons.ts).
 */

import type { ImageSourcePropType } from "react-native";

export const uiIcons = {
	search: require("../../assets/icons/search.png"),
	dateRange: require("../../assets/icons/date-range.png"),
	moreVert: require("../../assets/icons/more-vert.png"),
	share: require("../../assets/icons/share.png"),
	download: require("../../assets/icons/download.png"),
	check: require("../../assets/icons/check.png"),
	openInNew: require("../../assets/icons/open-in-new.png"),
	copy: require("../../assets/icons/copy.png"),
} satisfies Record<string, ImageSourcePropType>;
