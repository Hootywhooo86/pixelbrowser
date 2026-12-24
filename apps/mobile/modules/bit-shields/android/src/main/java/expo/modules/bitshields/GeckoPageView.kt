package expo.modules.bitshields

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Bitmap
import android.graphics.Color
import android.view.View
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.Promise
import expo.modules.kotlin.viewevent.EventDispatcher
import expo.modules.kotlin.views.ExpoView
import org.mozilla.geckoview.GeckoSessionSettings
import org.mozilla.geckoview.GeckoView
import java.io.File
import java.io.FileOutputStream

/** A tab's page on screen. src/GeckoWebView.js gives it the shape of a WebView. */
@SuppressLint("ViewConstructor")
class GeckoPageView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
  companion object {
    val EVENTS = arrayOf(
      "onLoadStart", "onLoadProgress", "onLoadEnd", "onError", "onNavigationStateChange", "onMessage", "onPageScroll",
      "onRenderProcessGone", "onShouldStart", "onWindowClose", "onFullScreen", "onCustomMenuSelection"
    )
  }

  private val onLoadStart by EventDispatcher<Map<String, Any?>>()
  private val onLoadProgress by EventDispatcher<Map<String, Any?>>()
  private val onLoadEnd by EventDispatcher<Map<String, Any?>>()
  private val onError by EventDispatcher<Map<String, Any?>>()
  private val onNavigationStateChange by EventDispatcher<Map<String, Any?>>()
  private val onMessage by EventDispatcher<Map<String, Any?>>()
  private val onPageScroll by EventDispatcher<Map<String, Any?>>()
  private val onRenderProcessGone by EventDispatcher<Map<String, Any?>>()
  private val onShouldStart by EventDispatcher<Map<String, Any?>>()
  private val onWindowClose by EventDispatcher<Map<String, Any?>>()
  private val onFullScreen by EventDispatcher<Map<String, Any?>>()
  private val onCustomMenuSelection by EventDispatcher<Map<String, Any?>>()

  private fun send(name: String, data: Map<String, Any?>) {
    when (name) {
      "onLoadStart" -> onLoadStart(data)
      "onLoadProgress" -> onLoadProgress(data)
      "onLoadEnd" -> onLoadEnd(data)
      "onError" -> onError(data)
      "onNavigationStateChange" -> onNavigationStateChange(data)
      "onMessage" -> onMessage(data)
      "onPageScroll" -> onPageScroll(data)
      "onRenderProcessGone" -> onRenderProcessGone(data)
      "onShouldStart" -> onShouldStart(data)
      "onWindowClose" -> onWindowClose(data)
      "onFullScreen" -> onFullScreen(data)
    }
  }

  // Props.
  var private = false
  var tabName = "" // "bit-tab:<id>:<key>"
  var window = "" // a window a page opened, waiting for this tab
  var source: Map<String, Any?>? = null
  var active = true
  var desktop = false
  var watchScroll = false
  var menu: List<Map<String, String>> = emptyList()
  var pageColor = Color.WHITE

  private val gecko = GeckoView(context)
  private var page: GeckoPage? = null
  private var loaded: Map<String, Any?>? = null
  private var keyboard = 0 // how much of the page the keyboard covers
  private var closed = false

  init {
    gecko.setActivityContextDelegate { GeckoEngine.currentActivity() ?: context }
    addView(gecko, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT))
    ViewCompat.setOnApplyWindowInsetsListener(this) { _, insets -> fitKeyboard(insets); insets }
  }

  fun propsChanged() {
    if (closed) return
    val page = page ?: start()
    val name = tabName.split(':')
    if (name.size == 3) { page.tab = name[1]; page.key = name[2] }
    page.watchScroll = watchScroll
    val settings = page.session.settings
    val agent = if (desktop) GeckoSessionSettings.USER_AGENT_MODE_DESKTOP else GeckoSessionSettings.USER_AGENT_MODE_MOBILE
    if (settings.userAgentMode != agent) {
      settings.userAgentMode = agent
      settings.viewportMode = if (desktop) GeckoSessionSettings.VIEWPORT_MODE_DESKTOP else GeckoSessionSettings.VIEWPORT_MODE_MOBILE
    }
    gecko.coverUntilFirstPaint(pageColor)
    show(active)
    val next = source
    if (next != null && next != loaded) {
      val first = loaded == null
      loaded = next
      val uri = next["uri"] as? String ?: return
      // The window a page opened is loading by itself.
      if (first && adopted) return
      if (!(first && page.restore(uri))) page.load(uri)
    }
  }

  private var adopted = false

  private fun start(): GeckoPage {
    val runtime = GeckoEngine.start(context)
    val waiting = if (window.isNotEmpty()) GeckoPage.takeWindow(window) else null
    adopted = waiting != null
    val p = waiting ?: GeckoPage(context.applicationContext, private).also { it.session.open(runtime) }
    page = p
    p.listener = { name, data -> send(name, data) }
    GeckoEngine.currentActivity()?.let { activity ->
      p.session.selectionActionDelegate = GeckoSelectionMenu(activity, { menu.mapNotNull { m -> m["key"]?.let { it to (m["label"] ?: it) } } }) { key, text ->
        onCustomMenuSelection(mapOf("key" to key, "selectedText" to text))
      }
    }
    gecko.setSession(p.session)
    return p
  }

  private fun show(on: Boolean) {
    val p = page ?: return
    val look = if (on) View.VISIBLE else View.GONE
    if (gecko.visibility != look) gecko.visibility = look
    p.session.setActive(on)
    GeckoEngine.start(context).webExtensionController.setTabActive(p.session, on)
  }

  // ---------- from the ref ----------

  fun inject(code: String) { page?.inject(code) }
  fun reload() { page?.reload() }
  fun stop() { page?.session?.takeIf { it.isOpen }?.stop() }
  fun back() { page?.session?.takeIf { it.isOpen }?.goBack() }
  fun forward() { page?.session?.takeIf { it.isOpen }?.goForward() }

  /** A small picture of the page, for its card in the tab grid. */
  fun capture(width: Int, promise: Promise) {
    if (page?.session?.isOpen != true || !gecko.isAttachedToWindow) return promise.resolve(null)
    gecko.capturePixels().accept({ full ->
      if (full == null) promise.resolve(null)
      else try {
        val small = Bitmap.createScaledBitmap(full, width, (full.height.toFloat() * width / full.width).toInt().coerceAtLeast(1), true)
        val dir = File(context.cacheDir, "tabcards").apply { mkdirs() }
        dir.listFiles()?.filter { System.currentTimeMillis() - it.lastModified() > 3_600_000 }?.forEach { it.delete() }
        val file = File(dir, "tab-${System.currentTimeMillis()}.jpg")
        FileOutputStream(file).use { small.compress(Bitmap.CompressFormat.JPEG, 60, it) }
        promise.resolve("file://${file.absolutePath}")
      } catch (e: Throwable) { promise.resolve(null) }
    }, { promise.resolve(null) })
  }

  fun close() {
    if (closed) return
    closed = true
    try { gecko.releaseSession() } catch (e: Throwable) {}
    page?.close()
    page = null
  }

  // ---------- size ----------

  /** The page ends above the keyboard, so the box you type in stays in view. */
  private fun fitKeyboard(insets: WindowInsetsCompat) {
    val ime = insets.getInsets(WindowInsetsCompat.Type.ime()).bottom
    val at = IntArray(2)
    getLocationInWindow(at)
    val below = rootView.height - (at[1] + height)
    val covered = if (ime == 0) 0 else (ime - below).coerceIn(0, height)
    if (covered != keyboard) {
      keyboard = covered
      place()
    }
  }

  private fun place() {
    val w = width
    val h = (height - keyboard).coerceAtLeast(0)
    gecko.measure(MeasureSpec.makeMeasureSpec(w, MeasureSpec.EXACTLY), MeasureSpec.makeMeasureSpec(h, MeasureSpec.EXACTLY))
    gecko.layout(0, 0, w, h)
  }

  override fun onLayout(changed: Boolean, l: Int, t: Int, r: Int, b: Int) {
    ViewCompat.getRootWindowInsets(this)?.let { fitKeyboard(it) }
    place()
  }
}
