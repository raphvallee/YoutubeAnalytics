package io.github.raphvallee.musalytics.originlookup

import android.content.Intent
import android.os.Build
import android.os.Handler
import android.os.Looper
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * JS bridge for the artist-origin lookup's background support
 * (docs/MOBILE.md §5.2):
 *
 * - `start` / `update` / `stop` run [OriginLookupService], a dataSync
 *   foreground service whose notification shows the progress. Keeping a
 *   foreground service up is what keeps the process (and the JS loop) alive
 *   while the app is in the background.
 * - `sleep` is a timer on the main looper. React Native pauses JS timers when
 *   the activity pauses, so the lookup's 1 request per second pacing cannot use
 *   `setTimeout` once the app is backgrounded.
 * - `onStopRequested` fires when the notification's Stop action is tapped or
 *   the system times the service out; JS cancels the run and calls `stop`.
 */
class OriginLookupModule : Module() {
  private val handler = Handler(Looper.getMainLooper())

  override fun definition() = ModuleDefinition {
    Name("OriginLookup")

    Events("onStopRequested")

    OnCreate { instance = this@OriginLookupModule }

    OnDestroy {
      if (instance === this@OriginLookupModule) instance = null
    }

    AsyncFunction("sleep") { ms: Double, promise: Promise ->
      handler.postDelayed({ promise.resolve(null) }, ms.toLong().coerceAtLeast(0L))
    }

    Function("start") { title: String, text: String ->
      val context = appContext.reactContext ?: return@Function false
      val intent = Intent(context, OriginLookupService::class.java)
        .setAction(OriginLookupService.ACTION_START)
        .putExtra(OriginLookupService.EXTRA_TITLE, title)
        .putExtra(OriginLookupService.EXTRA_TEXT, text)
      try {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
          context.startForegroundService(intent)
        } else {
          context.startService(intent)
        }
        true
      } catch (e: Exception) {
        // Android 12+ refuses to start a foreground service from the
        // background; the run then continues only while the app is open.
        false
      }
    }

    Function("update") { done: Int, total: Int, text: String ->
      val context = appContext.reactContext ?: return@Function null
      OriginLookupService.updateProgress(context, done, total, text)
      null
    }

    Function("stop") {
      val context = appContext.reactContext ?: return@Function null
      context.stopService(Intent(context, OriginLookupService::class.java))
      null
    }
  }

  internal fun emitStopRequested(reason: String) {
    sendEvent("onStopRequested", mapOf("reason" to reason))
  }

  companion object {
    @Volatile
    internal var instance: OriginLookupModule? = null
  }
}
