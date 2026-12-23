package expo.modules.bitshields

import android.os.Handler
import android.os.Looper
import android.util.Log
import android.webkit.CookieManager
import android.webkit.WebView
import androidx.webkit.ProfileStore
import androidx.webkit.WebStorageCompat
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import java.util.Collections
import java.util.WeakHashMap
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

/**
 * Private tabs: their own WebView profile ("bit-private"), so their cookies and
 * storage never mix with the normal ones, and can be wiped in one go.
 *
 * WebView only accepts setProfile on a brand-new WebView: once evaluateJavascript
 * has run (react-native-webview does that as soon as messaging is switched on)
 * or a page has loaded, it throws. So plugins/with-shields.js asks for the
 * profile inside RNCWebView's constructor, before any prop is applied.
 */
object BitProfiles {
  private const val TAG = "BitShields"
  private const val PRIVATE = "bit-private"

  private val main = Handler(Looper.getMainLooper())

  // Private WebViews. True: it has its own cookie jar. False: this phone's
  // WebView can't do that, so it shares the normal one.
  private val privateViews = Collections.synchronizedMap(WeakHashMap<WebView, Boolean>())

  @Volatile private var privateJar: CookieManager? = null

  fun supported(): Boolean = try { WebViewFeature.isFeatureSupported(WebViewFeature.MULTI_PROFILE) } catch (e: Throwable) { false }

  fun isPrivate(view: WebView): Boolean = privateViews.containsKey(view)

  /**
   * Gives this (new) WebView the private profile. False: it should have worked
   * on this phone but didn't, so the view must not load anything.
   */
  fun makePrivate(view: WebView): Boolean {
    if (!supported()) {
      privateViews[view] = false
      return true
    }
    if (privateViews[view] == true) return true
    val ok = try {
      WebViewCompat.setProfile(view, PRIVATE)
      true
    } catch (e: Throwable) {
      Log.e(TAG, "couldn't give a private tab its own profile", e)
      try { WebViewCompat.getProfile(view).name == PRIVATE } catch (e2: Throwable) { false }
    }
    privateViews[view] = ok
    return ok
  }

  /**
   * A pop-up of a private page is private too. Its page already lives in the
   * opener's profile (WebView creates it there), this makes the WebView object agree.
   */
  fun inherit(parent: WebView, child: WebView) {
    if (isPrivate(parent)) makePrivate(child)
  }

  /** The Cookie header a tab would send to exactly this address, or "". */
  fun cookieFor(url: String?, private: Boolean): String {
    if (url == null || !(url.startsWith("http://", true) || url.startsWith("https://", true))) return ""
    return try { jar(private)?.getCookie(url) ?: "" } catch (e: Throwable) { "" }
  }

  private fun jar(private: Boolean): CookieManager? {
    if (!private || !supported()) return CookieManager.getInstance()
    privateJar?.let { return it }
    // Profiles may only be opened on the main thread; the jar itself works anywhere.
    onMain(1500) { privateJar = ProfileStore.getInstance().getOrCreateProfile(PRIVATE).cookieManager }
    return privateJar
  }

  private fun onMain(waitMs: Long, work: () -> Unit) {
    val safe = { try { work() } catch (e: Throwable) { Log.w(TAG, "profile work failed", e) } }
    if (Looper.myLooper() == Looper.getMainLooper()) { safe(); return }
    val done = CountDownLatch(1)
    main.post { safe(); done.countDown() }
    done.await(waitMs, TimeUnit.MILLISECONDS)
  }

  /**
   * Forgets everything private tabs left behind. Calls `done` once, with true
   * only when the cookies and storage are really gone.
   */
  fun clear(done: (Boolean) -> Unit) {
    main.post {
      var finished = false
      val finish = { ok: Boolean -> if (!finished) { finished = true; done(ok) } }
      try {
        if (!supported()) { finish(false); return@post }
        val store = ProfileStore.getInstance()
        // At app start nothing uses the profile yet: delete it whole (cache too).
        val deleted = try { store.deleteProfile(PRIVATE); true } catch (e: IllegalStateException) { false }
        if (deleted) { privateJar = null; finish(true); return@post }
        // It's been used since the app started, so it can only be emptied.
        val profile = store.getProfile(PRIVATE)
        if (profile == null) { finish(true); return@post }
        var left = 2
        val step = { if (--left == 0) finish(true) }
        main.postDelayed({ finish(false) }, 10_000)
        val cookies = profile.cookieManager
        cookies.removeAllCookies { cookies.flush(); step() }
        try { profile.geolocationPermissions.clearAll() } catch (e: Throwable) {}
        if (WebViewFeature.isFeatureSupported(WebViewFeature.DELETE_BROWSING_DATA)) {
          WebStorageCompat.deleteBrowsingData(profile.webStorage) { step() }
        } else {
          profile.webStorage.deleteAllData()
          step()
        }
      } catch (e: Throwable) {
        Log.w(TAG, "couldn't clear private data", e)
        finish(false)
      }
    }
  }
}
