package expo.modules.bitshields

import android.app.Activity
import android.app.Dialog
import android.graphics.Bitmap
import android.graphics.Color
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.os.Message
import android.text.TextUtils
import android.view.Gravity
import android.view.ViewGroup
import android.view.WindowManager
import android.webkit.CookieManager
import android.webkit.GeolocationPermissions
import android.webkit.HttpAuthHandler
import android.webkit.PermissionRequest
import android.webkit.RenderProcessGoneDetail
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView
import java.io.ByteArrayInputStream

/**
 * New windows opened by web pages.
 *
 * Sign-in buttons (Google, Apple, Microsoft…) open a pop-up that reports back
 * to the page through window.opener and then closes. react-native-webview can't
 * keep that link, so those open here: a real child WebView in a full-screen
 * dialog. Everything else is handed to the app to open as a normal tab, and a
 * window nobody tapped for isn't opened at all.
 *
 * WebView's `isDialog` is true for window.open calls that ask for a small window
 * (width, height, popup…), and false for target=_blank links and plain
 * window.open(url) (Chromium: disposition == NEW_POPUP).
 *
 * Main thread only.
 */
object BitPopups {
  const val NOT_HANDLED = 0
  const val OPENED = 1
  const val REFUSED = 2

  private val main = Handler(Looper.getMainLooper())
  private val open = ArrayList<Popup>()

  // Addresses that exist only to sign in.
  private val LOGIN_HOSTS = Regex(
    "^(accounts\\.google\\.com|accounts\\.youtube\\.com|appleid\\.apple\\.com|idmsa\\.apple\\.com|login\\.microsoftonline\\.com|login\\.live\\.com|login\\.microsoft\\.com|login\\.yahoo\\.com|login\\.salesforce\\.com|accounts\\.spotify\\.com|accounts\\.shopify\\.com|auth\\.openai\\.com|id\\.atlassian\\.com|auth\\.services\\.adobe\\.com|signin\\.aws\\.amazon\\.com|(.+\\.)?(auth0|okta|onelogin)\\.com)$",
    RegexOption.IGNORE_CASE
  )

  // "Sign in with…" pages on ordinary hosts (github.com/login/oauth/authorize, facebook.com/v19.0/dialog/oauth).
  private val LOGIN_PATHS = Regex("/(oauth2?|openid|openid-connect|saml2?|authorize)(/|$)", RegexOption.IGNORE_CASE)

  // Files (labels, invoices, PDFs) opened in a new window are downloads, not sign-ins.
  private val FILE_URL = Regex("\\.(pdf|zip|csv|xlsx?|docx?|png|jpe?g|gif|apk)([?#]|$)|/download|/label|[?&](download|attachment)=|amazonaws\\.com/", RegexOption.IGNORE_CASE)

  private fun isWeb(url: String) = url.startsWith("http://", true) || url.startsWith("https://", true)

  private fun isLogin(url: String): Boolean {
    val uri = try { Uri.parse(url) } catch (e: Throwable) { return false }
    return LOGIN_HOSTS.matches(uri.host ?: "") || LOGIN_PATHS.containsMatchIn(uri.path ?: "")
  }

  /** Should this new window keep its link to the page (dialog), rather than become a tab? */
  internal fun keepsOpener(url: String, isDialog: Boolean) = !FILE_URL.containsMatchIn(url) && (isDialog || isLogin(url))

  fun onCreateWindow(parent: WebView, chrome: WebChromeClient?, isDialog: Boolean, isUserGesture: Boolean, resultMsg: Message): Int {
    val transport = resultMsg.obj as? WebView.WebViewTransport ?: return REFUSED
    if (!isUserGesture) return learnUrl(parent, transport, resultMsg)
    val activity = BitShields.activityFor(parent) ?: return REFUSED
    val popup = try { Popup(parent, chrome, activity, isDialog) } catch (e: Throwable) { return REFUSED }
    open.add(popup)
    return try {
      transport.webView = popup.child
      resultMsg.sendToTarget()
      OPENED
    } catch (e: Throwable) {
      popup.finish()
      REFUSED
    }
  }

  /** The screen is going away: close every pop-up. */
  fun closeAll() { open.toList().forEach { it.finish() } }

  /**
   * Nobody tapped: don't open anything, just find out where it wanted to go so
   * the app can offer it. The hidden WebView runs no scripts, loads nothing
   * from the network, and is gone after a few seconds at most.
   */
  private fun learnUrl(parent: WebView, transport: WebView.WebViewTransport, resultMsg: Message): Int {
    val temp = try { WebView(parent.context) } catch (e: Throwable) { return REFUSED }
    var finished = false
    val finish = { url: String? ->
      if (!finished) {
        finished = true
        if (url != null) try { BitShields.popupBlockedListener?.invoke(url) } catch (e: Throwable) {}
        // Later, never from inside one of its own callbacks.
        main.post { destroy(temp) }
      }
    }
    return try {
      BitProfiles.inherit(parent, temp)
      temp.webViewClient = object : WebViewClient() {
        override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean = learned(request.url.toString())
        override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse =
          WebResourceResponse("text/plain", "utf-8", ByteArrayInputStream(ByteArray(0)))
        override fun onPageStarted(view: WebView, url: String?, favicon: Bitmap?) { if (url != null) learned(url) }
        override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean { finish(null); return true }
        private fun learned(url: String): Boolean {
          if (url.startsWith("about:")) return false // it may still go somewhere
          finish(url)
          return true
        }
      }
      main.postDelayed({ finish(null) }, 5_000)
      transport.webView = temp
      resultMsg.sendToTarget()
      OPENED
    } catch (e: Throwable) {
      finish(null)
      REFUSED
    }
  }

  private fun destroy(view: WebView) {
    try { view.stopLoading() } catch (e: Throwable) {}
    try { (view.parent as? ViewGroup)?.removeView(view) } catch (e: Throwable) {}
    try { view.destroy() } catch (e: Throwable) {}
  }

  private class Popup(private val opener: WebView, private val chrome: WebChromeClient?, private val activity: Activity, private val isDialog: Boolean) {
    val child = WebView(activity)
    private val private = BitProfiles.isPrivate(opener)
    private var finished = false
    private var shown = false
    private var decided = false // do we know yet whether this is a dialog or a tab?
    private val title = TextView(activity)
    private val dialog = object : Dialog(activity, android.R.style.Theme_DeviceDefault_NoActionBar) {
      // Also what Android 13+'s back gesture ends up calling.
      @Deprecated("old API") override fun onBackPressed() { if (!finished && child.canGoBack()) child.goBack() else finish() }
    }
    // A blank window the page fills in itself, or sends to a sign-in page later: show it after a moment.
    private val showBlank = Runnable { if (!decided) show() }

    init {
      try { setUp() } catch (e: Throwable) { destroy(child); throw e }
    }

    private fun setUp() {
      // First, before anything else touches the new WebView (see BitProfiles).
      BitProfiles.inherit(opener, child)
      val from = opener.settings
      child.settings.apply {
        javaScriptEnabled = true
        domStorageEnabled = true
        userAgentString = from.userAgentString
        javaScriptCanOpenWindowsAutomatically = true
        setSupportMultipleWindows(true)
        loadWithOverviewMode = true
        useWideViewPort = true
        builtInZoomControls = true
        displayZoomControls = false
        allowFileAccess = false
        allowContentAccess = false
      }
      try { CookieManager.getInstance().setAcceptThirdPartyCookies(child, !private) } catch (e: Throwable) {}
      BitMedia.enablePasskeys(child) // "Sign in with a passkey" inside sign-in pop-ups
      child.webViewClient = Client()
      child.webChromeClient = Chrome()
      // A pop-up that turns out to be a file (a label PDF, an invoice): hand it to
      // the app like any other download, which opens PDFs in the viewer.
      child.setDownloadListener { url, userAgent, contentDisposition, mimetype, contentLength ->
        val taken = try { BitShields.offerDownload(child, child.url ?: opener.url, url, userAgent, contentDisposition, mimetype, contentLength) } catch (e: Throwable) { false }
        if (!taken) tab(url)
        finish()
      }
      layOut()
      main.postDelayed(showBlank, 1_500)
    }

    private fun layOut() {
      val dp = activity.resources.displayMetrics.density
      title.apply {
        setTextColor(Color.parseColor("#f4f1ff"))
        textSize = 14f
        maxLines = 1
        ellipsize = TextUtils.TruncateAt.START // the end of an address is the part that matters
        setPadding((14 * dp).toInt(), 0, (8 * dp).toInt(), 0)
        text = hostOf(opener.url) ?: "New window"
      }
      // The app's own buttons: pixel letters on a face with a light top edge and
      // a dark bottom one.
      val letters = try {
        com.facebook.react.common.assets.ReactFontManager.getInstance().getTypeface("Jersey10", 0, activity.assets)
      } catch (e: Throwable) { null }
      val button = { label: String, face: String, light: String, ink: String, action: () -> Unit ->
        val edge = (2 * dp).toInt()
        val fill = { color: String -> android.graphics.drawable.ColorDrawable(Color.parseColor(color)) }
        Button(activity).apply {
          text = label
          isAllCaps = false
          maxLines = 1
          letters?.let { typeface = it }
          textSize = 20f
          includeFontPadding = false
          stateListAnimator = null // no soft shadow
          setTextColor(Color.parseColor(ink))
          minWidth = 0
          minimumWidth = 0
          background = android.graphics.drawable.LayerDrawable(arrayOf<android.graphics.drawable.Drawable>(fill("#07060d"), fill(light), fill(face))).apply {
            setLayerInset(1, 0, 0, 0, edge)
            setLayerInset(2, 0, edge, 0, edge)
          }
          setPadding((14 * dp).toInt(), 0, (14 * dp).toInt(), edge)
          setOnClickListener { action() }
        }
      }
      val asTab = button("Open as tab", "#3a3568", "#6a62a8", "#f4f1ff") {
        val url = child.url
        if (url != null && isWeb(url) && tab(url)) finish()
      }
      val close = button("Close", "#2dd4bf", "#8ff0e0", "#0b0b16") { finish() }
      val wrap = ViewGroup.LayoutParams.WRAP_CONTENT
      val full = ViewGroup.LayoutParams.MATCH_PARENT
      val header = LinearLayout(activity).apply {
        orientation = LinearLayout.HORIZONTAL
        gravity = Gravity.CENTER_VERTICAL
        setBackgroundColor(Color.parseColor("#141428"))
        setPadding(0, (6 * dp).toInt(), (8 * dp).toInt(), (6 * dp).toInt())
        addView(title, LinearLayout.LayoutParams(0, wrap, 1f))
        addView(asTab, LinearLayout.LayoutParams(wrap, (48 * dp).toInt()).apply { marginEnd = (8 * dp).toInt() })
        addView(close, LinearLayout.LayoutParams(wrap, (48 * dp).toInt()))
      }
      val root = LinearLayout(activity).apply {
        orientation = LinearLayout.VERTICAL
        setBackgroundColor(Color.parseColor("#141428"))
        fitsSystemWindows = true
        addView(header, LinearLayout.LayoutParams(full, wrap))
        addView(child, LinearLayout.LayoutParams(full, 0, 1f))
      }
      dialog.setContentView(root)
      @Suppress("DEPRECATION")
      dialog.window?.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE)
      dialog.setOnDismissListener { finish() }
    }

    private fun hostOf(url: String?): String? = try { url?.let { Uri.parse(it).host }?.ifEmpty { null } } catch (e: Throwable) { null }

    private fun show() {
      if (shown || finished) return
      shown = true
      try { dialog.show() } catch (e: Throwable) { finish() }
    }

    /** Closes the pop-up and destroys its WebView, once, however it ended. */
    fun finish() {
      if (finished) return
      finished = true
      open.remove(this)
      main.removeCallbacks(showBlank)
      // Later: this is often called from inside one of the WebView's own callbacks.
      main.post {
        try { dialog.dismiss() } catch (e: Throwable) {}
        try { CookieManager.getInstance().flush() } catch (e: Throwable) {}
        destroy(child)
      }
    }

    private fun tab(url: String): Boolean {
      val listener = BitShields.openTabListener ?: return false
      return try { listener(url, private); true } catch (e: Throwable) { false }
    }

    /** True: don't load this address in the pop-up. */
    private fun decide(url: String, mainFrame: Boolean, gesture: Boolean): Boolean {
      if (finished) return true
      if (BitLinks.isAppLink(url)) {
        // tel:, mailto:, intent:… the app sends these to the right place. A frame
        // inside the page (an ad) only gets to do that after a tap.
        if (mainFrame || gesture) tab(url)
        if (mainFrame && !decided && !shown) finish() // it was only ever a phone or app link
        return true
      }
      val scheme = BitLinks.schemeOf(url)
      if (scheme == "file" || scheme == "content" || scheme == "javascript") return true
      if (!mainFrame || scheme == "about" || decided) return false
      decided = true
      main.removeCallbacks(showBlank)
      if (isWeb(url) && !keepsOpener(url, isDialog) && tab(url)) { finish(); return true }
      show()
      return false
    }

    private inner class Client : WebViewClient() {
      override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean =
        decide(request.url.toString(), request.isForMainFrame, request.hasGesture())

      override fun onPageStarted(view: WebView, url: String?, favicon: Bitmap?) {
        if (finished) return
        BitPermissions.onPageStarted(view)
        // Not asked about above: a form sent to a new window. Opening it again as
        // a tab would lose what the form sent, so it stays here.
        if (!decided && url != null && !url.startsWith("about:")) { decided = true; show() }
        title.text = hostOf(url) ?: hostOf(opener.url) ?: "New window"
      }

      override fun onReceivedHttpAuthRequest(view: WebView, handler: HttpAuthHandler, host: String, realm: String) {
        if (finished) handler.cancel() else BitAuth.ask(view, handler, host)
      }

      override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
        finish()
        return true // false would close the whole app
      }
    }

    private inner class Chrome : WebChromeClient() {
      override fun onCloseWindow(window: WebView) { finish() }

      override fun onCreateWindow(view: WebView, isDialog: Boolean, isUserGesture: Boolean, resultMsg: Message): Boolean =
        !finished && BitPopups.onCreateWindow(view, chrome, isDialog, isUserGesture, resultMsg) == OPENED

      // react-native-webview's own file picker does the work.
      override fun onShowFileChooser(webView: WebView, filePathCallback: ValueCallback<Array<Uri>>, fileChooserParams: FileChooserParams): Boolean {
        val taken = try { chrome?.onShowFileChooser(webView, filePathCallback, fileChooserParams) == true } catch (e: Throwable) { false }
        if (!taken) try { filePathCallback.onReceiveValue(null) } catch (e: Throwable) {}
        return true
      }

      override fun onPermissionRequest(request: PermissionRequest) { if (finished || !BitPermissions.onRequest(child, request)) request.deny() }

      override fun onPermissionRequestCanceled(request: PermissionRequest) { BitPermissions.onCanceled(request) }

      override fun onGeolocationPermissionsShowPrompt(origin: String, callback: GeolocationPermissions.Callback) {
        if (finished) callback.invoke(origin, false, false) else BitPermissions.onLocation(child, origin, callback)
      }

      override fun onGeolocationPermissionsHidePrompt() { BitPermissions.onLocationCanceled(child) }
    }
  }
}
