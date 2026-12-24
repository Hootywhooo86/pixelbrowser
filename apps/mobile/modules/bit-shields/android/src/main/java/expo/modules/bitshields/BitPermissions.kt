package expo.modules.bitshields

import android.Manifest
import android.app.Activity
import android.app.AlertDialog
import android.content.Context
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.webkit.GeolocationPermissions
import android.webkit.PermissionRequest
import android.webkit.WebView
import org.json.JSONObject
import java.util.WeakHashMap

/**
 * Camera, microphone and location, decided per site.
 *
 * WebView asks here for every frame, naming the origin that really wants it, so
 * an ad inside a trusted page can't borrow that page's permission. Everything
 * runs on the main thread, one question at a time, and any problem means "no".
 */
object BitPermissions {
  private val main = Handler(Looper.getMainLooper())
  private val LABELS = mapOf("camera" to "camera", "microphone" to "microphone", "location" to "location")

  /** Tells the app about a Block or Always allow, so it can be saved. */
  @Volatile var listener: ((Map<String, Any?>) -> Unit)? = null

  /** Asks Android itself for permissions; set by BitShieldsModule. */
  @Volatile var askAndroid: ((Array<String>, () -> Unit) -> Unit)? = null

  // host (without "www.") -> camera/microphone/location -> allow/block
  @Volatile private var saved: Map<String, Map<String, String>> = emptyMap()

  // "Allow once" (and Block in a private tab) lasts until the tab opens another page.
  private val thisPage = WeakHashMap<Any, HashMap<String, String>>()

  /** The tab that asks: `tab` is its WebView or GeckoPage. */
  class Who(val tab: Any, val context: Context, val page: String?, val private: Boolean, val activity: Activity?)

  private fun of(view: WebView) = Who(view, view.context, view.url, BitProfiles.isPrivate(view), BitShields.activityFor(view))

  private class Ask(val who: Who, val host: String, val kinds: List<String>, val key: Any?, val answer: (Boolean) -> Unit) {
    private var done = false
    fun finish(ok: Boolean) {
      if (done) return
      done = true
      try { answer(ok) } catch (e: Throwable) {}
    }
    /** The page took the question back. */
    fun drop() { done = true }
  }

  private val waiting = ArrayDeque<Ask>()
  private var current: Ask? = null
  private var dialog: AlertDialog? = null

  private fun keyOf(host: String) = host.lowercase().removePrefix("www.")

  /** {"example.com": {"camera": "allow", "microphone": "block"}}; anything else means ask. */
  fun setSaved(json: String): Boolean {
    return try {
      val all = JSONObject(json)
      val next = HashMap<String, Map<String, String>>()
      for (host in all.keys()) {
        val site = all.optJSONObject(host) ?: continue
        val rules = LABELS.keys.mapNotNull { k -> site.optString(k).takeIf { it == "allow" || it == "block" }?.let { k to it } }.toMap()
        if (rules.isNotEmpty()) next[keyOf(host)] = rules
      }
      saved = next
      true
    } catch (e: Throwable) { false }
  }

  /** True when this request was for the camera or microphone and will be answered here. */
  fun onRequest(view: WebView, request: PermissionRequest): Boolean {
    val kinds = request.resources.mapNotNull {
      when (it) {
        PermissionRequest.RESOURCE_VIDEO_CAPTURE -> "camera"
        PermissionRequest.RESOURCE_AUDIO_CAPTURE -> "microphone"
        else -> null
      }
    }
    if (kinds.isEmpty()) return false
    val resources = request.resources
    add(Ask(of(view), request.origin?.host.orEmpty(), kinds, request) { ok -> if (ok) request.grant(resources) else request.deny() })
    return true
  }

  fun onCanceled(request: PermissionRequest) = cancel { it.key === request }

  fun onLocation(view: WebView, origin: String?, callback: GeolocationPermissions.Callback) {
    val host = try { Uri.parse(origin ?: "").host.orEmpty() } catch (e: Throwable) { "" }
    add(Ask(of(view), host, listOf("location"), null) { ok -> callback.invoke(origin, ok, false) })
  }

  fun onLocationCanceled(view: WebView) = cancel { it.who.tab === view && it.key == null }

  fun onPageStarted(view: WebView) { thisPage.remove(view) }

  // For GeckoPage: the same questions, by tab.

  fun ask(who: Who, host: String, kinds: List<String>, answer: (Boolean) -> Unit) = add(Ask(who, host, kinds, null, answer))

  fun pageStarted(tab: Any) { thisPage.remove(tab) }

  /** The tab closed: its questions get a no. */
  fun dropFor(tab: Any) {
    waiting.filter { it.who.tab === tab }.forEach { waiting.remove(it); it.finish(false) }
    current?.takeIf { it.who.tab === tab }?.let { end(it, false) }
  }

  /** Only Android's own question, for something the site was already allowed. */
  fun androidOnly(context: Context, names: Array<String>, answer: (Boolean) -> Unit) {
    val ok = { names.all { context.checkSelfPermission(it) == PackageManager.PERMISSION_GRANTED } }
    // "Approximate" is enough for a site.
    val some = { ok() || (names.any { it.contains("LOCATION") } && names.any { context.checkSelfPermission(it) == PackageManager.PERMISSION_GRANTED }) }
    val asker = askAndroid
    if (some() || asker == null) return answer(some())
    try { asker(names) { main.post { answer(some()) } } } catch (e: Throwable) { answer(false) }
  }

  /** The screen is going away: answer everything with no. */
  fun reset() {
    main.post {
      val all = listOfNotNull(current) + waiting
      waiting.clear()
      current = null
      closeDialog()
      all.forEach { it.finish(false) }
    }
  }

  private fun add(ask: Ask) {
    waiting.addLast(ask)
    next()
  }

  private fun next() {
    if (current != null) return
    val ask = waiting.removeFirstOrNull() ?: return
    current = ask
    try { decide(ask) } catch (e: Throwable) { end(ask, false) }
  }

  private fun end(ask: Ask, ok: Boolean) {
    ask.finish(ok)
    if (current !== ask) return
    current = null
    closeDialog()
    main.post { next() }
  }

  private fun cancel(match: (Ask) -> Boolean) {
    waiting.filter(match).forEach { it.drop(); waiting.remove(it) }
    current?.takeIf(match)?.let { it.drop(); end(it, false) }
  }

  private fun closeDialog() {
    val d = dialog ?: return
    dialog = null
    try { d.dismiss() } catch (e: Throwable) {}
  }

  private fun decide(ask: Ask) {
    if (ask.host.isEmpty()) return end(ask, false)
    val here = thisPage[ask.who.tab]
    val rules = saved[keyOf(ask.host)]
    val states = ask.kinds.associateWith { k -> here?.get("${ask.host} $k") ?: rules?.get(k) }
    if (states.containsValue("block")) return end(ask, false)
    val unknown = ask.kinds.filter { states[it] != "allow" }
    if (unknown.isEmpty()) return android(ask)
    val activity = ask.who.activity ?: return end(ask, false)
    question(activity, ask, unknown)
  }

  private fun question(activity: Activity, ask: Ask, kinds: List<String>) {
    val private = ask.who.private
    val what = kinds.joinToString(" and ") { LABELS[it] ?: it }
    val pageHost = try { Uri.parse(ask.who.page ?: "").host.orEmpty() } catch (e: Throwable) { "" }
    val message = StringBuilder()
    if (pageHost.isNotEmpty() && keyOf(pageHost) != keyOf(ask.host)) message.append("${ask.host} is inside the page from $pageHost.\n\n")
    message.append(if (private) "This is a private tab, so your answer isn't saved." else "You can change this later in Site settings.")
    val builder = AlertDialog.Builder(activity, android.R.style.Theme_DeviceDefault_Dialog_Alert)
      .setTitle("Let ${ask.host} use your $what?")
      .setMessage(message.toString())
      .setNegativeButton("Block") { _, _ -> answered(ask, kinds, "block", save = !private) }
      .setNeutralButton("Allow once") { _, _ -> answered(ask, kinds, "allow", save = false) }
      // Back: no for now, without saving it.
      .setOnCancelListener { answered(ask, kinds, "block", save = false) }
    if (!private) builder.setPositiveButton("Always allow") { _, _ -> answered(ask, kinds, "allow", save = true) }
    val d = builder.create()
    d.setCanceledOnTouchOutside(false)
    dialog = d
    d.show()
  }

  private fun answered(ask: Ask, kinds: List<String>, answer: String, save: Boolean) {
    if (current !== ask) return
    dialog = null
    if (save) {
      val key = keyOf(ask.host)
      saved = saved + (key to (saved[key].orEmpty() + kinds.associateWith { answer }))
      try { listener?.invoke(mapOf<String, Any?>("host" to ask.host) + kinds.associateWith { answer }) } catch (e: Throwable) {}
    } else {
      thisPage.getOrPut(ask.who.tab) { HashMap() }.apply { kinds.forEach { put("${ask.host} $it", answer) } }
    }
    if (answer == "allow") android(ask) else end(ask, false)
  }

  /** The site may; now make sure Android lets Bit Browser itself. */
  private fun android(ask: Ask) {
    val wanted = ask.kinds.flatMap {
      when (it) {
        "camera" -> listOf(Manifest.permission.CAMERA)
        "microphone" -> listOf(Manifest.permission.RECORD_AUDIO)
        else -> listOf(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION)
      }
    }
    if (granted(ask)) return end(ask, true)
    val asker = askAndroid
    if (asker == null || ask.who.activity == null) return end(ask, false)
    try {
      asker(wanted.toTypedArray()) { main.post { if (current === ask) end(ask, granted(ask)) } }
    } catch (e: Throwable) { end(ask, false) }
  }

  private fun granted(ask: Ask): Boolean {
    val has = { p: String -> ask.who.context.checkSelfPermission(p) == PackageManager.PERMISSION_GRANTED }
    return try {
      ask.kinds.all {
        when (it) {
          "camera" -> has(Manifest.permission.CAMERA)
          "microphone" -> has(Manifest.permission.RECORD_AUDIO)
          // "Approximate" is enough for a site.
          else -> has(Manifest.permission.ACCESS_FINE_LOCATION) || has(Manifest.permission.ACCESS_COARSE_LOCATION)
        }
      }
    } catch (e: Throwable) { false }
  }
}
