/**
 * iOS-only local module: sets the "excluded from backup" flag on a folder
 * (docs/MOBILE.md §2.4). Android needs no code, its backup rules are static
 * (plugins/withBackupRules.ts). `null` on Android and in Jest.
 */

import { requireOptionalNativeModule } from "expo";

declare class BackupExclusionNativeModule {
	/** False when the path does not exist or the flag could not be set. */
	setExcluded(path: string, excluded: boolean): boolean;
}

export const BackupExclusionNative =
	requireOptionalNativeModule<BackupExclusionNativeModule>("BackupExclusion");
