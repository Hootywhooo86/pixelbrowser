package expo.modules.bitshields

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/** JS side: requireOptionalNativeModule('BitShields') in src/shields.js. */
class BitShieldsModule : Module() {
  private val activity: () -> android.app.Activity? = { appContext.currentActivity }

  private val askAndroid: (Array<String>, () -> Unit) -> Unit = { names, done ->
    val permissions = appContext.permissions
    if (permissions == null) done() else permissions.askForPermissions({ done() }, *names)
  }

  override fun definition() = ModuleDefinition {
    Name("BitShields")

    Events("onDownload", "onOpenTab", "onPopupBlocked", "onSitePermission", "onMediaControl", "onPipChanged", "onLongPress")

    OnCreate {
      BitShields.currentActivity = activity
      BitPermissions.askAndroid = askAndroid
    }

    // After a reload the new module may already have replaced these.
    OnDestroy {
      if (BitShields.currentActivity === activity) BitShields.currentActivity = null
      if (BitPermissions.askAndroid === askAndroid) BitPermissions.askAndroid = null
    }

    // Draw a PDF's pages to images with Android's own PDF renderer, so the
    // viewer works offline and doesn't depend on a script from the internet.
    AsyncFunction("renderPdf") { path: String, widthPx: Int ->
      val ctx = appContext.reactContext ?: throw Exception("No app context")
      val file = java.io.File(android.net.Uri.parse(path).path ?: path)
      val pfd = android.os.ParcelFileDescriptor.open(file, android.os.ParcelFileDescriptor.MODE_READ_ONLY)
      val renderer = android.graphics.pdf.PdfRenderer(pfd)
      val outDir = java.io.File(ctx.cacheDir, "pdfpages/" + Integer.toHexString((file.absolutePath + file.lastModified()).hashCode()))
      outDir.deleteRecursively(); outDir.mkdirs()
      val pages = ArrayList<Map<String, Any>>()
      try {
        val w = widthPx.coerceIn(400, 2400)
        for (i in 0 until minOf(renderer.pageCount, 80)) {
          val page = renderer.openPage(i)
          val h = (page.height.toFloat() * w / page.width).toInt().coerceAtLeast(1)
          val bmp = android.graphics.Bitmap.createBitmap(w, h, android.graphics.Bitmap.Config.ARGB_8888)
          bmp.eraseColor(android.graphics.Color.WHITE)
          page.render(bmp, null, null, android.graphics.pdf.PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY)
          page.close()
          val f = java.io.File(outDir, "p" + i + ".png")
          java.io.FileOutputStream(f).use { bmp.compress(android.graphics.Bitmap.CompressFormat.PNG, 100, it) }
          bmp.recycle()
          pages.add(mapOf("uri" to ("file://" + f.absolutePath), "width" to w, "height" to h))
        }
      } finally {
        renderer.close(); pfd.close()
      }
      mapOf("count" to pages.size, "pages" to pages)
    }

    OnStartObserving("onMediaControl") { BitMedia.controlListener = { action -> sendEvent("onMediaControl", mapOf("action" to action)) } }

    OnStopObserving("onMediaControl") { BitMedia.controlListener = null }

    OnStartObserving("onPipChanged") { BitMedia.pipListener = { on -> sendEvent("onPipChanged", mapOf("pip" to on)) } }

    OnStopObserving("onPipChanged") { BitMedia.pipListener = null }

    // Home pressed while a video is full screen (Android below 12) -> PiP.
    OnUserLeavesActivity { BitMedia.onUserLeave(appContext.currentActivity) }

    // Android may end the app any time after this.
    OnActivityEntersBackground { BitTabs.saveAll() }

    // Leaving with Back on the last screen (the app closes): stop all media
    // and the background-play notification.
    OnActivityDestroys {
      BitShields.silenceAll()
      BitShields.closeDialogs()
      appContext.reactContext?.let { BitMedia.stopMedia(it) }
    }

    // ---------- background play ----------

    Function("setBackgroundPlay") { on: Boolean ->
      BitMedia.backgroundPlay = on
      if (!on) appContext.reactContext?.let { BitMedia.stopMedia(it) }
    }

    Function("mediaState") { playing: Boolean, title: String, site: String ->
      appContext.reactContext?.let { BitMedia.mediaState(it, playing, title, site) }
    }

    Function("stopMedia") { appContext.reactContext?.let { BitMedia.stopMedia(it) } }

    // ---------- picture-in-picture ----------

    Function("isPipSupported") { BitMedia.pipSupported(appContext.currentActivity) }

    Function("enterPip") { w: Int, h: Int -> BitMedia.enterPip(appContext.currentActivity, w, h) }

    Function("setAutoPip") { on: Boolean, w: Int, h: Int -> BitMedia.setAutoPip(appContext.currentActivity, on, w, h) }

    // ---------- Tor through Orbot ----------

    Function("orbotInstalled") { appContext.reactContext?.let { BitMedia.orbotInstalled(it) } ?: false }

    Function("startOrbot") { appContext.reactContext?.let { BitMedia.startOrbot(it) } }

    Function("openOrbot") { appContext.reactContext?.let { BitMedia.openOrbot(it) } ?: false }

    AsyncFunction("portOpen") { port: Int -> BitMedia.portOpen(port) }

    Function("proxySupported") { BitMedia.proxySupported() }

    AsyncFunction("setProxy") { rules: List<String>, promise: expo.modules.kotlin.Promise ->
      BitMedia.setProxy(rules) { ok, err -> if (ok) promise.resolve(true) else promise.reject("ERR_PROXY", err ?: "Couldn't set the proxy", null) }
    }

    AsyncFunction("clearProxy") { promise: expo.modules.kotlin.Promise -> BitMedia.clearProxy { promise.resolve(it) } }

    // ---------- passkeys ----------

    Function("passkeysSupported") { BitMedia.passkeysSupported() }

    // ---------- pop-ups ----------

    // {url, private}: a new window that should be a tab, or a link for another app.
    OnStartObserving("onOpenTab") { BitShields.openTabListener = { url, private -> sendEvent("onOpenTab", mapOf("url" to url, "private" to private)) } }

    OnStopObserving("onOpenTab") { BitShields.openTabListener = null }

    // {url}: a window the page tried to open without a tap.
    OnStartObserving("onPopupBlocked") { BitShields.popupBlockedListener = { url -> sendEvent("onPopupBlocked", mapOf("url" to url)) } }

    OnStopObserving("onPopupBlocked") { BitShields.popupBlockedListener = null }

    // ---------- camera, microphone and location ----------

    // This build asks per site itself, so pages don't need the script that does.
    Function("nativePermissions") { true }

    Function("setSitePermissions") { json: String -> BitPermissions.setSaved(json) }

    // {host, camera?, microphone?, location?}: 'allow' or 'block', to save for the site.
    OnStartObserving("onSitePermission") { BitPermissions.listener = { sendEvent("onSitePermission", it) } }

    OnStopObserving("onSitePermission") { BitPermissions.listener = null }

    // ---------- long-press on links and images ----------

    // {tab, private, page, link, text, image}. While nobody listens, WebView handles the press.
    OnStartObserving("onLongPress") { BitLongPress.listener = { sendEvent("onLongPress", it) } }

    OnStopObserving("onLongPress") { BitLongPress.listener = null }

    // ---------- tabs that keep their place ----------

    Function("forgetTab") { key: String -> appContext.reactContext?.let { BitTabs.forget(it, key) } }

    Function("keepTabs") { keys: List<String> -> appContext.reactContext?.let { BitTabs.keepOnly(it, keys) } }

    // Resolves true once nothing is left on disk.
    AsyncFunction("clearTabs") { promise: expo.modules.kotlin.Promise ->
      val ctx = appContext.reactContext
      if (ctx == null) promise.resolve(false) else BitTabs.clear(ctx) { promise.resolve(it) }
    }

    // ---------- dark websites ----------

    Function("darkSitesSupported") { BitDark.supported() }

    // ---------- home screen widget ----------

    // Is this voice search link from our own widget? See BitWidget.
    Function("isWidgetKey") { key: String -> appContext.reactContext?.let { key == BitWidget.key(it) } ?: false }

    // ---------- downloads ----------

    // The phone's Downloads folder: a content:// address, or null when it can't.
    AsyncFunction("publishDownload") { path: String, name: String, mime: String ->
      appContext.reactContext?.let { BitDownloads.publish(it, path, name, mime) }
    }

    AsyncFunction("unpublishDownload") { uri: String -> appContext.reactContext?.let { BitDownloads.unpublish(it, uri) } ?: false }

    Function("downloadNotesAllowed") { appContext.reactContext?.let { BitDownloads.allowed(it) } ?: false }

    Function("downloadNote") { id: String, name: String, state: String, progress: Int ->
      appContext.reactContext?.let { BitDownloads.note(it, id, name, state, progress) } ?: false
    }

    Function("clearDownloadNote") { id: String -> appContext.reactContext?.let { BitDownloads.clearNote(it, id) } }

    Function("clearRunningDownloadNotes") { appContext.reactContext?.let { BitDownloads.clearRunning(it) } }

    // The Cookie header a normal or private tab would send to exactly this address.
    Function("cookieFor") { url: String, private: Boolean -> BitProfiles.cookieFor(url, private) }

    OnStartObserving("onDownload") { BitShields.downloadListener = { sendEvent("onDownload", it) } }

    OnStopObserving("onDownload") { BitShields.downloadListener = null }

    AsyncFunction("load") { dir: String -> BitShields.load(dir) }

    Function("setEnabled") { on: Boolean -> BitShields.enabled = on }

    Function("setSiteOff") { hosts: List<String> -> BitShields.setSiteOff(hosts) }

    Function("blockedOn") { url: String -> BitShields.blockedOn(url) }

    Function("takeTotals") { BitShields.takeTotals() }

    Function("documentStartSupported") { BitShields.documentStartSupported() }

    Function("isBlocked") { url: String, page: String? -> BitShields.match(url, page) != null }

    // Forget everything from private tabs (their own WebView profile): on app
    // start, after Close all private tabs, and from the panic button.
    // Resolves true once it's gone, false when it couldn't be (or this phone's
    // WebView doesn't have profiles).
    AsyncFunction("clearPrivateData") { promise: expo.modules.kotlin.Promise -> BitProfiles.clear { promise.resolve(it) } }

    // Can private tabs have their own cookie jar on this phone?
    Function("privateProfileSupported") { BitProfiles.supported() }

    // Keep sign-ins: write cookies to disk now instead of whenever WebView gets
    // around to it, so closing the app right after logging in doesn't lose them.
    Function("flushCookies") { android.webkit.CookieManager.getInstance().flush() }

    // Phone numbers: open the phone app's keypad with the number filled in.
    Function("dial") { number: String ->
      val ctx = appContext.currentActivity ?: appContext.reactContext ?: return@Function false
      BitLinks.dial(ctx, number)
    }

    // Links for other apps: {opened, fallback}.
    Function("openAppLink") { url: String ->
      val ctx = appContext.currentActivity ?: appContext.reactContext ?: return@Function mapOf<String, Any?>("opened" to false, "fallback" to null)
      BitLinks.open(ctx, url)
    }

    // "Forget this site when I close it": one site's cookies and storage.
    Function("forgetSite") { hosts: List<String>, site: String -> BitSites.forget(hosts, site) }

    // Add to home screen.
    Function("pinShortcutSupported") { appContext.reactContext?.let { BitSites.pinSupported(it) } ?: false }

    AsyncFunction("addToHomeScreen") { url: String, title: String, iconUrl: String?, promise: expo.modules.kotlin.Promise ->
      val ctx = appContext.reactContext ?: return@AsyncFunction promise.resolve("unsupported")
      Thread {
        try { promise.resolve(BitSites.addToHomeScreen(ctx, url, title, iconUrl)) } catch (e: Throwable) { promise.resolve("failed") }
      }.start()
    }

    // The system WebView's user agent, so JS can drop the "; wv" WebView marker
    // that makes sites like Google treat Bit Browser as an embedded app.
    Function("defaultUserAgent") {
      val ctx = appContext.reactContext ?: return@Function ""
      android.webkit.WebSettings.getDefaultUserAgent(ctx)
    }
  }
}
