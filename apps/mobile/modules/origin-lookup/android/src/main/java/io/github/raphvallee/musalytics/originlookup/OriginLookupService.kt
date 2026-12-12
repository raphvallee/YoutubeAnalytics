package io.github.raphvallee.musalytics.originlookup

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.net.Uri
import android.os.Build
import android.os.IBinder

/**
 * Foreground service (type dataSync) that keeps the app process alive while
 * the artist-origin lookup runs in the background, and shows its progress
 * (docs/MOBILE.md §5.2). On Android 16 the notification uses
 * `Notification.ProgressStyle` and requests promotion, so the system can show
 * it as a Live Update; elsewhere it is a plain progress notification.
 *
 * The service does no work itself: the lookup loop stays in JS. Its Stop
 * action and the dataSync timeout are forwarded to JS, which cancels the run
 * and stops the service.
 */
class OriginLookupService : Service() {
  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    when (intent?.action) {
      ACTION_STOP -> {
        OriginLookupModule.instance?.emitStopRequested("notification")
          ?: stopSelf()
      }
      else -> {
        val title = intent?.getStringExtra(EXTRA_TITLE) ?: "Looking up artist origins"
        val text = intent?.getStringExtra(EXTRA_TEXT) ?: ""
        lastTitle = title
        val notification = build(this, 0, 0, text)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
          startForeground(
            NOTIFICATION_ID,
            notification,
            ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC,
          )
        } else {
          startForeground(NOTIFICATION_ID, notification)
        }
      }
    }
    // The JS loop owns the work: never restart the service on its own.
    return START_NOT_STICKY
  }

  /** Android 15+: dataSync services get about 6 hours a day. */
  override fun onTimeout(startId: Int, fgsType: Int) {
    OriginLookupModule.instance?.emitStopRequested("timeout")
    stopSelf()
  }

  override fun onDestroy() {
    running = false
    super.onDestroy()
  }

  companion object {
    const val ACTION_START = "io.github.raphvallee.musalytics.originlookup.START"
    const val ACTION_STOP = "io.github.raphvallee.musalytics.originlookup.STOP"
    const val EXTRA_TITLE = "title"
    const val EXTRA_TEXT = "text"
    private const val CHANNEL_ID = "origin-lookup"
    private const val NOTIFICATION_ID = 7107
    private const val ACCENT = 0xFF3987E5.toInt()

    @Volatile
    private var running = false

    @Volatile
    private var lastTitle = "Looking up artist origins"

    fun updateProgress(context: Context, done: Int, total: Int, text: String) {
      if (!running) return
      val manager = context.getSystemService(NotificationManager::class.java)
      manager.notify(NOTIFICATION_ID, build(context, done, total, text))
    }

    private fun ensureChannel(context: Context) {
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
      val manager = context.getSystemService(NotificationManager::class.java)
      if (manager.getNotificationChannel(CHANNEL_ID) != null) return
      // LOW: silent, but not MIN (a Live Update needs more than MIN).
      val channel = NotificationChannel(
        CHANNEL_ID,
        "Artist origin lookup",
        NotificationManager.IMPORTANCE_LOW,
      )
      channel.description = "Progress while the map looks up where your artists come from"
      channel.setShowBadge(false)
      manager.createNotificationChannel(channel)
    }

    private fun build(context: Context, done: Int, total: Int, text: String): Notification {
      running = true
      ensureChannel(context)
      val flags = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
      // Tapping the notification opens the Map tab.
      val open = Intent(Intent.ACTION_VIEW, Uri.parse("musalytics://map"))
        .setPackage(context.packageName)
        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
      val contentIntent = PendingIntent.getActivity(context, 0, open, flags)
      val stopIntent = PendingIntent.getService(
        context,
        1,
        Intent(context, OriginLookupService::class.java).setAction(ACTION_STOP),
        flags,
      )

      val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        Notification.Builder(context, CHANNEL_ID)
      } else {
        @Suppress("DEPRECATION")
        Notification.Builder(context)
      }
      builder
        .setSmallIcon(R.drawable.ic_origin_lookup)
        .setContentTitle(lastTitle)
        .setContentText(text)
        .setOngoing(true)
        .setOnlyAlertOnce(true)
        .setShowWhen(false)
        .setCategory(Notification.CATEGORY_PROGRESS)
        .setColor(ACCENT)
        .setContentIntent(contentIntent)
        .addAction(
          Notification.Action.Builder(null, "Stop", stopIntent).build(),
        )
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        builder.setForegroundServiceBehavior(Notification.FOREGROUND_SERVICE_IMMEDIATE)
      }

      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.BAKLAVA) {
        // Android 16: ProgressStyle + a promotion request, which the system
        // turns into a Live Update (status bar chip, lock screen) when the
        // user and the device allow it.
        val segmentLength = if (total > 0) total else 1
        val style = Notification.ProgressStyle()
          .setStyledByProgress(true)
          .setProgressSegments(
            listOf(Notification.ProgressStyle.Segment(segmentLength).setColor(ACCENT)),
          )
        if (total > 0) {
          style.setProgress(done.coerceIn(0, total))
        } else {
          style.setProgressIndeterminate(true)
        }
        builder.setStyle(style)
        builder.extras.putBoolean(Notification.EXTRA_REQUEST_PROMOTED_ONGOING, true)
        if (total > 0) {
          builder.setShortCriticalText("${(done * 100L / total).toInt()}%")
        }
      } else {
        builder.setProgress(total, done.coerceAtMost(total), total == 0)
      }
      return builder.build()
    }
  }
}
