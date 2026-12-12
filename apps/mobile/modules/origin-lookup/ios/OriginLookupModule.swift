import BackgroundTasks
import ExpoModulesCore

/**
 * iOS side of the artist-origin lookup's background support
 * (docs/MOBILE.md §5.1). Best effort, untested until M11:
 *
 * - `start` submits a `BGContinuedProcessingTask` (iOS 26+), which lets the
 *   run keep going after the user leaves the app, with the system's own
 *   progress UI. The system may expire it at any time; the JS loop then
 *   simply resumes on the next open (every resolved artist is already on
 *   disk, so nothing is re-queried).
 * - `sleep` is a GCD timer, so the 1 request per second pacing does not
 *   depend on JS timers while the app is in the background.
 * - `onStopRequested` fires when the user cancels the task from the system UI.
 */
public class OriginLookupModule: Module {
  private var currentTask: AnyObject?
  private var registeredIdentifier: String?
  private var pendingTitle = "Looking up artist origins"
  private var pendingSubtitle = ""

  public func definition() -> ModuleDefinition {
    Name("OriginLookup")

    Events("onStopRequested")

    AsyncFunction("sleep") { (ms: Double, promise: Promise) in
      DispatchQueue.main.asyncAfter(deadline: .now() + max(0, ms) / 1000.0) {
        promise.resolve(nil)
      }
    }

    Function("start") { (title: String, text: String) -> Bool in
      self.pendingTitle = title
      self.pendingSubtitle = text
      if #available(iOS 26.0, *) {
        return self.submitContinuedTask()
      }
      return false
    }

    Function("update") { (done: Int, total: Int, text: String) in
      if #available(iOS 26.0, *) {
        guard let task = self.currentTask as? BGContinuedProcessingTask else { return }
        task.progress.totalUnitCount = Int64(max(total, 1))
        task.progress.completedUnitCount = Int64(min(done, max(total, 1)))
        task.updateTitle(self.pendingTitle, subtitle: text)
      }
    }

    Function("stop") {
      if #available(iOS 26.0, *) {
        if let task = self.currentTask as? BGContinuedProcessingTask {
          task.setTaskCompleted(success: true)
        }
      }
      self.currentTask = nil
    }
  }

  @available(iOS 26.0, *)
  private func submitContinuedTask() -> Bool {
    // The identifier must match the wildcard in Info.plist
    // (BGTaskSchedulerPermittedIdentifiers: <bundle id>.origins.*).
    let bundleId = Bundle.main.bundleIdentifier ?? "io.github.raphvallee.musalytics"
    let identifier = "\(bundleId).origins.lookup"
    if registeredIdentifier != identifier {
      let registered = BGTaskScheduler.shared.register(
        forTaskWithIdentifier: identifier,
        using: DispatchQueue.main
      ) { [weak self] task in
        guard let self, let task = task as? BGContinuedProcessingTask else {
          task.setTaskCompleted(success: false)
          return
        }
        self.currentTask = task
        task.expirationHandler = { [weak self] in
          // Expired or cancelled by the user: stop the JS run. Whatever is
          // left resumes on the next open.
          self?.sendEvent("onStopRequested", ["reason": "expired"])
          task.setTaskCompleted(success: false)
          self?.currentTask = nil
        }
      }
      if !registered { return false }
      registeredIdentifier = identifier
    }
    let request = BGContinuedProcessingTaskRequest(
      identifier: identifier,
      title: pendingTitle,
      subtitle: pendingSubtitle
    )
    // Start now or not at all: a queued run would start long after the user
    // left the map, which is not what they asked for.
    request.strategy = .fail
    do {
      try BGTaskScheduler.shared.submit(request)
      return true
    } catch {
      return false
    }
  }
}
