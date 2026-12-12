import ExpoModulesCore

/**
 * iOS backs up the app's Documents and Library folders by default. The
 * Musalytics backup policy (docs/MOBILE.md §2.4) keeps pack files and the
 * live database out of it and lets only the `backup/` copy in, which is what
 * Android's backup rules do; this sets the per-folder flag. Untested until
 * M11 (iOS testing starts on a Mac).
 */
public class BackupExclusionModule: Module {
  public func definition() -> ModuleDefinition {
    Name("BackupExclusion")

    Function("setExcluded") { (path: String, excluded: Bool) -> Bool in
      let cleaned = path.hasPrefix("file://") ? String(path.dropFirst(7)) : path
      var url = URL(fileURLWithPath: cleaned.removingPercentEncoding ?? cleaned)
      guard FileManager.default.fileExists(atPath: url.path) else { return false }
      var values = URLResourceValues()
      values.isExcludedFromBackup = excluded
      do {
        try url.setResourceValues(values)
        return true
      } catch {
        return false
      }
    }
  }
}
