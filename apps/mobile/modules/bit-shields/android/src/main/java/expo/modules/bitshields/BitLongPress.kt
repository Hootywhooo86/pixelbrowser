package expo.modules.bitshields

import android.os.Handler
import android.os.Looper
import android.os.Message
import android.webkit.WebView
import android.webkit.WebView.HitTestResult

/**
 * Long-press on a link or an image: tells the app what's under the finger.
 *
 * WebView itself knows, so this also works inside frames, on pages that block
 * the context menu, and with page scripts off. Anything else (plain text, text
 * boxes) is left to WebView, which selects text.
 */
object BitLongPress {
  private const val MAX_URL = 200_000 // long enough for small data: images
  private const val MAX_TEXT = 500

  @Volatile var listener: ((Map<String, Any?>) -> Unit)? = null

  fun attach(view: WebView) {
    view.setOnLongClickListener { v -> try { onLongPress(v as WebView) } catch (e: Throwable) { false } }
  }

  /** True: it was a link or an image, and the app shows its menu. */
  private fun onLongPress(view: WebView): Boolean {
    val send = listener ?: return false
    val hit = view.hitTestResult
    val isImage = hit.type == HitTestResult.IMAGE_TYPE
    if (!isImage && hit.type != HitTestResult.SRC_ANCHOR_TYPE && hit.type != HitTestResult.SRC_IMAGE_ANCHOR_TYPE) return false
    val extra = hit.extra
    // Answered right away on this thread; carries the link's address and words and the image's address.
    view.requestFocusNodeHref(Handler(Looper.getMainLooper()) { m: Message ->
      val data = m.data
      val link = if (isImage) null else data.getString("url") ?: extra.takeIf { hit.type == HitTestResult.SRC_ANCHOR_TYPE }
      val image = data.getString("src") ?: extra.takeIf { hit.type != HitTestResult.SRC_ANCHOR_TYPE }
      if (usable(link) || usable(image)) {
        send(
          mapOf(
            "tab" to BitTabs.idOf(view),
            "private" to BitProfiles.isPrivate(view),
            "page" to (view.url ?: ""),
            "link" to (link?.takeIf { usable(it) } ?: ""),
            "text" to (data.getString("title") ?: "").trim().take(MAX_TEXT),
            "image" to (image?.takeIf { usable(it) } ?: "")
          )
        )
      }
      true
    }.obtainMessage())
    return true
  }

  private fun usable(url: String?) = !url.isNullOrEmpty() && url.length <= MAX_URL
}
