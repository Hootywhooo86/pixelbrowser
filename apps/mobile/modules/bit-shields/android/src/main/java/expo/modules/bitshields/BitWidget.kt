package expo.modules.bitshields

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.widget.RemoteViews
import java.util.UUID

/**
 * The home screen widget: search box, voice search and a new private tab.
 * Its layout, pictures and manifest entry come from plugins/with-widget.js.
 *
 * Each button opens an ordinary pixelbrowser:// address, and any app or web page
 * can open those too. They only ever open an empty tab. Voice search turns the
 * microphone on, so that one also carries a secret only this phone's widget has.
 */
class BitWidget : AppWidgetProvider() {
  override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
    val layout = id(context, "layout", "bit_widget")
    if (layout == 0) return
    val views = RemoteViews(context.packageName, layout)
    button(context, views, "bit_widget_search", "pixelbrowser://search")
    button(context, views, "bit_widget_voice", "pixelbrowser://voice?key=${key(context)}")
    button(context, views, "bit_widget_private", "pixelbrowser://private")
    manager.updateAppWidget(ids, views)
  }

  private fun button(context: Context, views: RemoteViews, name: String, address: String) {
    val view = id(context, "id", name)
    if (view == 0) return
    val intent = Intent(Intent.ACTION_VIEW, Uri.parse(address)).setPackage(context.packageName).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    views.setOnClickPendingIntent(view, PendingIntent.getActivity(context, 0, intent, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT))
  }

  @android.annotation.SuppressLint("DiscouragedApi") // the resources belong to the app, not this library
  private fun id(context: Context, type: String, name: String) = context.resources.getIdentifier(name, type, context.packageName)

  companion object {
    @Synchronized
    fun key(context: Context): String {
      val prefs = context.applicationContext.getSharedPreferences("bit-widget", Context.MODE_PRIVATE)
      return prefs.getString("key", null) ?: UUID.randomUUID().toString().also { prefs.edit().putString("key", it).commit() }
    }
  }
}
