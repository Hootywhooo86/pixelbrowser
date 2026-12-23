package expo.modules.bitshields

import android.content.Context
import android.content.ContextWrapper
import android.content.res.Resources
import android.os.Build
import android.webkit.WebView
import androidx.webkit.WebSettingsCompat
import androidx.webkit.WebViewFeature

/**
 * Dark websites, with WebView's own darkening: it uses a site's dark version
 * when there is one, recolours the rest, and leaves photos and videos alone.
 *
 * WebView only darkens pages in an app whose theme is dark, which it reads from
 * the WebView's context (android:isLightTheme). So every tab gets a context
 * whose theme can be switched for that tab alone.
 */
object BitDark {
  class TabContext(base: Context) : ContextWrapper(base) {
    var dark = false
    private var darkTheme: Resources.Theme? = null

    override fun getTheme(): Resources.Theme {
      if (!dark) return super.getTheme()
      return darkTheme ?: resources.newTheme().also {
        it.setTo(super.getTheme())
        it.applyStyle(R.style.BitWebDark, true)
        darkTheme = it
      }
    }
  }

  // android:isLightTheme exists since Android 10.
  fun supported(): Boolean = Build.VERSION.SDK_INT >= 29 &&
    try { WebViewFeature.isFeatureSupported(WebViewFeature.ALGORITHMIC_DARKENING) } catch (e: Throwable) { false }

  /** Main thread. Off leaves the page the way the site and phone want it. */
  fun set(view: WebView, on: Boolean) {
    if (!supported()) return
    val context = find(view.context) ?: return
    if (context.dark == on) return
    // Theme first: WebView reads it again when the setting changes.
    context.dark = on
    WebSettingsCompat.setAlgorithmicDarkeningAllowed(view.settings, on)
  }

  private fun find(context: Context?): TabContext? {
    var c = context
    while (c is ContextWrapper) {
      if (c is TabContext) return c
      c = c.baseContext
    }
    return null
  }
}
