package expo.modules.bitshields

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.net.Uri

/** Links that belong to another app: tel:, mailto:, sms:, intent:, market: and so on. */
object BitLinks {
  // Never handed to another app: web pages stay in the browser, the rest could
  // point at files or scripts.
  private val NOT_APPS = setOf("http", "https", "file", "content", "javascript", "data", "blob", "about", "filesystem", "view-source")

  fun isAppLink(url: String): Boolean {
    val scheme = schemeOf(url)
    return scheme.isNotEmpty() && scheme !in NOT_APPS
  }

  fun schemeOf(url: String): String = Regex("^\\s*([A-Za-z][A-Za-z0-9+.-]*):").find(url)?.groupValues?.get(1)?.lowercase() ?: ""

  /** Opens Android's phone app with the number typed in; the person presses call. */
  fun dial(ctx: Context, number: String): Boolean {
    val digits = number.trim().replace(Regex("^tel:(//)?", RegexOption.IGNORE_CASE), "")
    if (digits.isEmpty()) return false
    val intent = Intent(Intent.ACTION_DIAL, Uri.fromParts("tel", digits, null))
    if (ctx !is Activity) intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    return start(ctx, intent)
  }

  /** {opened, fallback}: fallback is the web page an intent: link names for phones without the app. */
  fun open(ctx: Context, raw: String): Map<String, Any?> {
    val url = raw.trim()
    if (!isAppLink(url)) return result(false, null)
    return try {
      when (schemeOf(url)) {
        "tel" -> result(dial(ctx, Uri.decode(url.substringAfter(':'))), null)
        "intent" -> openIntent(ctx, url)
        else -> result(launch(ctx, Intent(Intent.ACTION_VIEW, Uri.parse(url))), null)
      }
    } catch (e: Throwable) { result(false, null) }
  }

  private fun result(opened: Boolean, fallback: String?) = mapOf("opened" to opened, "fallback" to fallback)

  private fun openIntent(ctx: Context, url: String): Map<String, Any?> {
    val intent = Intent.parseUri(url, Intent.URI_INTENT_SCHEME)
    val fallback = intent.getStringExtra("browser_fallback_url")?.takeIf { schemeOf(it) == "http" || schemeOf(it) == "https" }
    intent.removeExtra("browser_fallback_url")
    val data = intent.data
    val scheme = data?.scheme?.lowercase() ?: ""
    if (scheme == "tel") return result(dial(ctx, data?.schemeSpecificPart ?: ""), fallback)
    if (scheme == "http" || scheme == "https") {
      // A web address for "any app" is a page for this browser, not a reason to leave it.
      if (intent.`package` == null) return result(false, fallback ?: data.toString())
    } else if (scheme in NOT_APPS) return result(false, fallback)
    return result(launch(ctx, intent), fallback)
  }

  /** Only what a web page may start: no fixed component, no access to files. */
  private fun launch(ctx: Context, intent: Intent): Boolean {
    intent.addCategory(Intent.CATEGORY_BROWSABLE)
    intent.component = null
    intent.selector = null
    intent.clipData = null
    // Drops every flag the page set, the URI permission grants included.
    intent.flags = Intent.FLAG_ACTIVITY_NEW_TASK
    // Never back into Bit Browser itself.
    val self = ctx.packageName
    if (intent.`package` == self || intent.resolveActivity(ctx.packageManager)?.packageName == self) return false
    return start(ctx, intent)
  }

  private fun start(ctx: Context, intent: Intent): Boolean = try {
    ctx.startActivity(intent)
    true
  } catch (e: Throwable) { false }
}
