package expo.modules.bitshields

import android.content.Context
import android.net.Uri
import org.json.JSONObject
import org.mozilla.geckoview.AllowOrDeny
import org.mozilla.geckoview.GeckoResult
import org.mozilla.geckoview.GeckoSession
import org.mozilla.geckoview.GeckoSession.ContentDelegate.ContextElement
import org.mozilla.geckoview.GeckoSession.PermissionDelegate.ContentPermission
import org.mozilla.geckoview.GeckoSession.PermissionDelegate.MediaSource
import org.mozilla.geckoview.GeckoSessionSettings
import org.mozilla.geckoview.WebExtension
import org.mozilla.geckoview.WebRequestError
import org.mozilla.geckoview.WebResponse
import java.util.UUID

/**
 * One tab's page in the engine. A window a page opened (a sign-in, a new-tab
 * link) is a GeckoPage too: it waits here until the app has made a tab for it,
 * and keeps its link to the page that opened it. Main thread only.
 */
class GeckoPage(private val context: Context, val private: Boolean) {
  companion object {
    private val pages = LinkedHashSet<GeckoPage>()
    private val windows = HashMap<String, GeckoPage>() // token -> a window without a tab yet

    fun all(): List<GeckoPage> = pages.toList()
    fun takeWindow(token: String): GeckoPage? = windows.remove(token)
    fun dropWindow(token: String) { windows.remove(token)?.close() }
    /** Android may end the app at any moment now: save what there is, then what the engine still has. */
    fun saveAll() = all().forEach { it.saveNow(); it.hurry = true; it.askState() }
    fun pauseAll() = all().forEach { it.session.setActive(false) }
    fun closeAll() = all().forEach { it.close() }
    fun forgetHistory() = all().forEach { it.state = null; if (it.session.isOpen) it.session.purgeHistory() }

    // Sites that sign you in for other sites, and need their own cookies there (SIGN_IN_HOSTS in App.js).
    private val SIGN_IN = Regex("(^|\\.)(google\\.[a-z.]+|youtube\\.com|gmail\\.com|googleusercontent\\.com|microsoftonline\\.com|live\\.com|microsoft\\.com|office\\.com|apple\\.com|icloud\\.com|amazon\\.[a-z.]+|facebook\\.com|instagram\\.com|github\\.com|okta\\.com|auth0\\.com|goshippo\\.com|claude\\.ai|anthropic\\.com)$", RegexOption.IGNORE_CASE)

    private var asks = 0
    private val answers = HashMap<Int, GeckoResult<AllowOrDeny>>()
    /** The app's answer to onShouldStart. */
    fun answer(id: Int, allow: Boolean) { answers.remove(id)?.complete(if (allow) AllowOrDeny.ALLOW else AllowOrDeny.DENY) }
  }

  val session: GeckoSession = GeckoSession(GeckoSessionSettings.Builder().usePrivateMode(private).suspendMediaWhenInactive(false).build())

  /** Where events go; anything earlier waits. */
  var listener: ((String, Map<String, Any?>) -> Unit)? = null
    set(value) {
      field = value
      if (value != null) { val early = queue.toList(); queue.clear(); early.forEach { value(it.first, it.second) } }
    }
  private val queue = ArrayList<Pair<String, Map<String, Any?>>>()

  var tab = "" // the app's id
  var key = "" // names the saved Back history
  var url = ""
    private set
  private var title = ""
  private var back = false
  private var forward = false
  private var loading = false
  private var engineTab: Int? = null
  private val early = ArrayList<String>() // scripts for a page that isn't there yet
  private var state: GeckoSession.SessionState? = null
  private var saving = false
  private var hurry = false // save the next state at once
  private var gone = false
  private val granted = ArrayList<ContentPermission>() // answers that end with the page

  init {
    pages.add(this)
    GeckoEngine.pagesExtension?.let { listen(it) }
    session.navigationDelegate = Navigation()
    session.progressDelegate = Progress()
    session.contentDelegate = Content()
    session.permissionDelegate = Permissions()
    session.promptDelegate = GeckoPrompts(this)
    session.scrollDelegate = object : GeckoSession.ScrollDelegate {
      override fun onScrollChanged(s: GeckoSession, x: Int, y: Int) { if (watchScroll) emit("onPageScroll", mapOf("y" to y)) }
    }
  }

  var watchScroll = false

  private fun emit(name: String, data: Map<String, Any?> = emptyMap()) {
    val to = listener
    if (to != null) to(name, data) else if (queue.size < 200) queue.add(name to data)
  }

  /** What react-native-webview calls a navigation state. */
  private fun nav() = mapOf("url" to url, "title" to title, "loading" to loading, "canGoBack" to back, "canGoForward" to forward)

  private fun moved() { if (url.isNotEmpty()) emit("onNavigationStateChange", nav()) }

  // ---------- the app's side ----------

  fun load(uri: String) = GeckoEngine.settled { if (!gone && session.isOpen) session.loadUri(uri) }

  /** Puts the saved Back history back, if it was saved on this address. */
  fun restore(uri: String): Boolean {
    if (private || key.isEmpty()) return false
    return try {
      val saved = JSONObject(BitTabs.readText(context, key) ?: return false)
      if (saved.optString("url") != uri) return false
      val state = GeckoSession.SessionState.fromString(saved.getString("state")) ?: return false
      if (state.isEmpty()) return false
      GeckoEngine.settled { if (!gone && session.isOpen) session.restoreState(state) }
      true
    } catch (e: Throwable) { false }
  }

  fun reload() = GeckoEngine.settled { if (!gone && session.isOpen) session.reload() }

  fun inject(code: String) {
    val at = engineTab
    if (at != null) GeckoEngine.run(at, code) else if (early.size < 50) early.add(code)
  }

  fun close() {
    if (gone) return
    saveNow()
    gone = true
    askAgain()
    pages.remove(this)
    BitPermissions.dropFor(this)
    listener = null
    try { if (session.isOpen) session.close() } catch (e: Throwable) {}
  }

  /** The engine tells its history only now and then, unless it's asked. */
  private fun askState() { if (!private && !gone && session.isOpen) session.flushSessionState() }

  fun saveNow() {
    val s = state ?: return
    if (private || key.isEmpty() || gone) return
    // The address this history was at, which may be a page behind `url`.
    val at = try { s[s.currentIndex].uri } catch (e: Throwable) { return }
    if (at.startsWith("http")) BitTabs.saveText(context, key, JSONObject().put("url", at).put("state", s.toString()).toString())
  }

  // ---------- messages from the page ----------

  fun listen(ext: WebExtension) {
    session.webExtensionController.setMessageDelegate(ext, object : WebExtension.MessageDelegate {
      override fun onMessage(app: String, message: Any, sender: WebExtension.MessageSender): GeckoResult<Any>? {
        val m = message as? JSONObject ?: return null
        val top = sender.isTopLevel
        if (m.has("data")) emit("onMessage", mapOf("data" to m.optString("data"), "isMainFrame" to top, "url" to sender.url))
        else if (m.has("tab") && top) arrived(m.optInt("tab"), sender.url)
        return null
      }
    }, "bitPage")
  }

  /** A new page has replaced the last one, and scripts can run in it. */
  private fun arrived(at: Int, address: String) {
    engineTab = at
    if (address.startsWith("about:")) return
    BitPermissions.pageStarted(this)
    askAgain()
    BitShields.pageStarted(address)
    emit("onLoadStart", mapOf("url" to address, "title" to title, "loading" to true, "canGoBack" to back, "canGoForward" to forward))
    val run = early.toList()
    early.clear()
    run.forEach { GeckoEngine.run(at, it) }
    // A quick page has finished before its script could say it started.
    if (!loading) finished()
  }

  private fun finished() {
    emit("onLoadProgress", mapOf("progress" to 1.0, "url" to url))
    emit("onLoadEnd", nav())
    moved()
  }

  /** The engine remembers answers for good; "Allow once" must not. */
  private fun askAgain() {
    val storage = GeckoEngine.storage() ?: return
    granted.forEach { try { storage.setPermission(it, ContentPermission.VALUE_PROMPT) } catch (e: Throwable) {} }
    granted.clear()
  }

  // ---------- the engine's side ----------

  private inner class Navigation : GeckoSession.NavigationDelegate {
    override fun onLocationChange(s: GeckoSession, to: String?, perms: MutableList<ContentPermission>, gesture: Boolean) {
      if (to == null || to == "about:blank") return
      url = to
      moved()
    }

    override fun onCanGoBack(s: GeckoSession, can: Boolean) { if (back != can) { back = can; moved() } }

    override fun onCanGoForward(s: GeckoSession, can: Boolean) { if (forward != can) { forward = can; moved() } }

    override fun onLoadRequest(s: GeckoSession, r: GeckoSession.NavigationDelegate.LoadRequest): GeckoResult<AllowOrDeny>? {
      val web = r.uri.startsWith("http://", true) || r.uri.startsWith("https://", true)
      // The app asked for this itself, or it gets its own tab, which checks it.
      if (r.isDirectNavigation || r.uri.startsWith("about:")) return GeckoResult.allow()
      if (web && r.target == GeckoSession.NavigationDelegate.TARGET_WINDOW_NEW) return GeckoResult.allow()
      return ask(r, true)
    }

    // Ads in frames are stopped by the shield. Only links to other apps are asked about.
    override fun onSubframeLoadRequest(s: GeckoSession, r: GeckoSession.NavigationDelegate.LoadRequest): GeckoResult<AllowOrDeny>? =
      if (Regex("^(https?|about|blob|data|javascript|moz-extension|resource):", RegexOption.IGNORE_CASE).containsMatchIn(r.uri)) GeckoResult.allow() else ask(r, false)

    private fun ask(r: GeckoSession.NavigationDelegate.LoadRequest, top: Boolean): GeckoResult<AllowOrDeny> {
      val id = ++asks
      val result = GeckoResult<AllowOrDeny>()
      answers[id] = result
      emit("onShouldStart", mapOf("id" to id, "url" to r.uri, "isTopFrame" to top, "hasGesture" to r.hasUserGesture, "isRedirect" to r.isRedirect))
      // The app is busy: open web pages anyway, and nothing else.
      GeckoEngine.later(3_000) { Companion.answer(id, r.uri.startsWith("http", true)) }
      return result
    }

    override fun onNewSession(s: GeckoSession, uri: String): GeckoResult<GeckoSession>? {
      val child = GeckoPage(context, private)
      val token = UUID.randomUUID().toString()
      windows[token] = child
      GeckoEngine.later(30_000) { dropWindow(token) }
      GeckoEngine.eventSink?.invoke("onOpenTab", mapOf("url" to uri, "private" to private, "opener" to tab, "window" to token))
      return GeckoResult.fromValue(child.session)
    }

    override fun onLoadError(s: GeckoSession, uri: String?, e: WebRequestError): GeckoResult<String>? {
      loading = false
      emit("onError", mapOf("url" to (uri ?: url), "title" to title, "loading" to false, "canGoBack" to back, "canGoForward" to forward, "code" to -1, "description" to describe(e)))
      return null
    }
  }

  // In the words src/browser/load-errors.js knows.
  private fun describe(e: WebRequestError) = when (e.code) {
    WebRequestError.ERROR_UNKNOWN_HOST -> "ERR_NAME_NOT_RESOLVED"
    WebRequestError.ERROR_OFFLINE -> "ERR_INTERNET_DISCONNECTED"
    WebRequestError.ERROR_NET_TIMEOUT -> "ERR_TIMED_OUT"
    WebRequestError.ERROR_CONNECTION_REFUSED -> "ERR_CONNECTION_REFUSED"
    WebRequestError.ERROR_NET_RESET, WebRequestError.ERROR_NET_INTERRUPT -> "ERR_CONNECTION_RESET"
    WebRequestError.ERROR_SECURITY_SSL, WebRequestError.ERROR_SECURITY_BAD_CERT, WebRequestError.ERROR_BAD_HSTS_CERT -> "ERR_CERT"
    WebRequestError.ERROR_PROXY_CONNECTION_REFUSED, WebRequestError.ERROR_UNKNOWN_PROXY_HOST -> "ERR_PROXY_CONNECTION_FAILED"
    WebRequestError.ERROR_REDIRECT_LOOP -> "ERR_TOO_MANY_REDIRECTS"
    else -> "ERR_FAILED (${e.category}/${e.code})"
  }

  private inner class Progress : GeckoSession.ProgressDelegate {
    override fun onPageStart(s: GeckoSession, to: String) {
      loading = true
      if (!to.startsWith("about:")) emit("onLoadProgress", mapOf("progress" to 0.05, "url" to to))
    }

    override fun onProgressChange(s: GeckoSession, p: Int) { if (loading && p < 100) emit("onLoadProgress", mapOf("progress" to p / 100.0, "url" to url)) }

    override fun onPageStop(s: GeckoSession, ok: Boolean) {
      loading = false
      if (ok && url.isNotEmpty()) finished() else emit("onLoadProgress", mapOf("progress" to 1.0, "url" to url))
      askState()
    }

    override fun onSessionStateChange(s: GeckoSession, next: GeckoSession.SessionState) {
      state = next
      if (hurry) { hurry = false; saveNow(); return }
      if (saving) return
      saving = true
      GeckoEngine.later(1_500) { saving = false; saveNow() }
    }
  }

  private inner class Content : GeckoSession.ContentDelegate {
    override fun onTitleChange(s: GeckoSession, t: String?) { title = t ?: ""; moved() }
    override fun onCloseRequest(s: GeckoSession) = emit("onWindowClose")
    override fun onFullScreen(s: GeckoSession, on: Boolean) = emit("onFullScreen", mapOf("on" to on))
    override fun onCrash(s: GeckoSession) = died()
    override fun onKill(s: GeckoSession) = died()

    private fun died() {
      saveNow()
      engineTab = null
      emit("onRenderProcessGone")
    }

    override fun onExternalResponse(s: GeckoSession, r: WebResponse) {
      emit("onLoadProgress", mapOf("progress" to 1.0, "url" to url))
      GeckoEngine.eventSink?.invoke("onDownload", mapOf(
        "url" to r.uri,
        "token" to GeckoEngine.keep(r),
        "tab" to tab,
        "private" to private,
        "pageUrl" to url,
        "mimetype" to (GeckoEngine.header(r, "content-type") ?: "").substringBefore(';').trim(),
        "contentDisposition" to (GeckoEngine.header(r, "content-disposition") ?: ""),
        "contentLength" to (GeckoEngine.header(r, "content-length")?.toDoubleOrNull() ?: 0.0)
      ))
    }

    override fun onContextMenu(s: GeckoSession, x: Int, y: Int, e: ContextElement) {
      val link = e.linkUri?.takeIf { it.length <= 200_000 } ?: ""
      val image = e.srcUri?.takeIf { e.type == ContextElement.TYPE_IMAGE && it.length <= 200_000 } ?: ""
      if (link.isEmpty() && image.isEmpty()) return
      GeckoEngine.eventSink?.invoke("onLongPress", mapOf(
        "tab" to tab, "private" to private, "page" to url, "link" to link, "image" to image,
        "text" to (e.linkText ?: e.title ?: e.altText ?: "").trim().take(500)
      ))
    }
  }

  private inner class Permissions : GeckoSession.PermissionDelegate {
    private fun who() = BitPermissions.Who(this@GeckoPage, context, url, private, GeckoEngine.currentActivity())
    private fun host(address: String?) = try { Uri.parse(address ?: "").host.orEmpty() } catch (e: Throwable) { "" }

    override fun onContentPermissionRequest(s: GeckoSession, p: ContentPermission): GeckoResult<Int>? {
      val say = { ok: Boolean -> if (ok) ContentPermission.VALUE_ALLOW else ContentPermission.VALUE_DENY }
      return when (p.permission) {
        GeckoSession.PermissionDelegate.PERMISSION_GEOLOCATION -> {
          val result = GeckoResult<Int>()
          BitPermissions.ask(who(), host(p.uri), listOf("location")) { ok -> granted.add(p); result.complete(say(ok)) }
          result
        }
        GeckoSession.PermissionDelegate.PERMISSION_AUTOPLAY_AUDIBLE -> { granted.add(p); GeckoResult.fromValue(say(GeckoEngine.autoplay == "on")) }
        GeckoSession.PermissionDelegate.PERMISSION_AUTOPLAY_INAUDIBLE -> { granted.add(p); GeckoResult.fromValue(say(GeckoEngine.autoplay != "off")) }
        GeckoSession.PermissionDelegate.PERMISSION_PERSISTENT_STORAGE,
        GeckoSession.PermissionDelegate.PERMISSION_MEDIA_KEY_SYSTEM_ACCESS -> GeckoResult.fromValue(ContentPermission.VALUE_ALLOW)
        GeckoSession.PermissionDelegate.PERMISSION_STORAGE_ACCESS -> GeckoResult.fromValue(say(SIGN_IN.containsMatchIn(host(p.thirdPartyOrigin))))
        else -> GeckoResult.fromValue(ContentPermission.VALUE_DENY)
      }
    }

    override fun onMediaPermissionRequest(s: GeckoSession, uri: String, video: Array<MediaSource>?, audio: Array<MediaSource>?, callback: GeckoSession.PermissionDelegate.MediaCallback) {
      val camera = video?.filter { it.source == MediaSource.SOURCE_CAMERA }.orEmpty()
      val mic = audio?.filter { it.source == MediaSource.SOURCE_MICROPHONE }.orEmpty()
      val kinds = listOfNotNull("camera".takeIf { camera.isNotEmpty() }, "microphone".takeIf { mic.isNotEmpty() })
      if (kinds.isEmpty()) return callback.reject()
      BitPermissions.ask(who(), host(uri), kinds) { ok ->
        // The front camera first, like other browsers.
        val pick = camera.firstOrNull { (it.name ?: "").contains("front", true) } ?: camera.firstOrNull()
        if (ok) callback.grant(pick, mic.firstOrNull()) else callback.reject()
      }
    }

    override fun onAndroidPermissionsRequest(s: GeckoSession, names: Array<String>?, callback: GeckoSession.PermissionDelegate.Callback) {
      BitPermissions.androidOnly(context, names ?: emptyArray()) { if (it) callback.grant() else callback.reject() }
    }
  }
}
