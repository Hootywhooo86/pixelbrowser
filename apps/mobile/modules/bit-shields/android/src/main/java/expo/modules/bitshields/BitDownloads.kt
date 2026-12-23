package expo.modules.bitshields

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import androidx.core.app.NotificationCompat
import java.io.File

/** Finished downloads in the phone's own Downloads folder, and their notifications. */
object BitDownloads {
  private const val CHANNEL = "bit-downloads"
  private const val DONE_CHANNEL = "bit-downloads-done"

  // Apps are only ever installed from inside Bit Browser, which checks first.
  private fun isApp(name: String, mime: String) =
    mime.contains("android.package", true) || Regex("\\.(apk|apks|apkm|xapk|aab)$", RegexOption.IGNORE_CASE).containsMatchIn(name.trim().trimEnd('.'))

  /**
   * Copies a downloaded file into Downloads. Returns its content:// address, or
   * null when this phone can't without the old storage permission (before Android 10).
   */
  fun publish(context: Context, path: String, name: String, mime: String): String? {
    if (Build.VERSION.SDK_INT < 29) return null
    val file = File(Uri.parse(path).path ?: path)
    val mine = file.canonicalPath.let { p -> listOf(context.filesDir, context.cacheDir).any { p.startsWith(it.canonicalPath + File.separator) } }
    if (!mine || !file.isFile) return null
    val title = name.replace(Regex("[\\\\/:*?\"<>|\\x00-\\x1f]"), "_").trim().trimStart('.').takeLast(120).ifEmpty { "download" }
    if (isApp(title, mime)) return null
    val resolver = context.contentResolver
    val values = ContentValues().apply {
      put(MediaStore.Downloads.DISPLAY_NAME, title)
      if (mime.isNotEmpty() && mime != "application/octet-stream") put(MediaStore.Downloads.MIME_TYPE, mime)
      put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS)
      put(MediaStore.Downloads.IS_PENDING, 1)
    }
    val uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values) ?: return null
    try {
      val out = resolver.openOutputStream(uri) ?: throw java.io.IOException("no output")
      out.use { o -> file.inputStream().use { it.copyTo(o) } }
      resolver.update(uri, ContentValues().apply { put(MediaStore.Downloads.IS_PENDING, 0) }, null, null)
      return uri.toString()
    } catch (e: Throwable) {
      try { resolver.delete(uri, null, null) } catch (e2: Throwable) {}
      throw e
    }
  }

  /** Deletes a copy made by publish(). Android only lets an app delete its own files. */
  fun unpublish(context: Context, uri: String): Boolean {
    if (Build.VERSION.SDK_INT < 29 || !uri.startsWith("content://media/")) return false
    return try { context.contentResolver.delete(Uri.parse(uri), null, null) > 0 } catch (e: Throwable) { false }
  }

  private fun manager(context: Context) = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

  /** Can it show notifications at all? */
  fun allowed(context: Context): Boolean = try { manager(context).areNotificationsEnabled() } catch (e: Throwable) { false }

  /** state: "running", "done" or "failed". progress: 0..100, or -1 when the size isn't known. */
  fun note(context: Context, id: String, name: String, state: String, progress: Int): Boolean {
    if (!allowed(context)) return false
    return try {
      val notes = manager(context)
      if (Build.VERSION.SDK_INT >= 26) {
        notes.createNotificationChannel(NotificationChannel(CHANNEL, "Downloads in progress", NotificationManager.IMPORTANCE_LOW).apply { setShowBadge(false) })
        notes.createNotificationChannel(NotificationChannel(DONE_CHANNEL, "Finished downloads", NotificationManager.IMPORTANCE_DEFAULT).apply { setSound(null, null) })
      }
      val running = state == "running"
      val builder = NotificationCompat.Builder(context, if (running) CHANNEL else DONE_CHANNEL)
        .setSmallIcon(if (running) android.R.drawable.stat_sys_download else if (state == "done") android.R.drawable.stat_sys_download_done else android.R.drawable.stat_notify_error)
        .setContentTitle(name)
        .setContentText(if (state == "done") "Downloaded. Tap to open." else if (state == "failed") "Download failed" else if (progress >= 0) "$progress%" else "Downloading")
        .setColor(0xff2dd4bf.toInt())
        .setOnlyAlertOnce(true)
        .setOngoing(running)
        .setAutoCancel(!running)
        .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
        .setContentIntent(open(context, id))
      if (running) builder.setProgress(100, progress.coerceIn(0, 100), progress < 0)
      notes.notify(id, 1, builder.build())
      true
    } catch (e: Throwable) {
      false
    }
  }

  fun clearNote(context: Context, id: String) { try { manager(context).cancel(id, 1) } catch (e: Throwable) {} }

  /** App start: progress left over from a download that ended with the app. */
  fun clearRunning(context: Context) {
    if (Build.VERSION.SDK_INT < 26) return
    try { manager(context).activeNotifications.filter { it.notification.channelId == CHANNEL }.forEach { manager(context).cancel(it.tag, it.id) } } catch (e: Throwable) {}
  }

  /** Goes through the app, which shows PDFs itself and asks before opening an app file. */
  private fun open(context: Context, id: String): PendingIntent {
    val uri = Uri.Builder().scheme("pixelbrowser").authority("download").appendPath(id).build()
    return PendingIntent.getActivity(context, 0, Intent(Intent.ACTION_VIEW, uri).setPackage(context.packageName).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
  }
}
