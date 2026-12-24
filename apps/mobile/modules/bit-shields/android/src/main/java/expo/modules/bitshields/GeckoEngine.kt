package expo.modules.bitshields

import android.app.Activity
import android.content.Context
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.util.Log
import org.json.JSONArray
import org.json.JSONObject
import org.mozilla.geckoview.ContentBlocking
import org.mozilla.geckoview.GeckoPreferenceController
import org.mozilla.geckoview.GeckoRuntime
import org.mozilla.geckoview.GeckoRuntimeSettings
import org.mozilla.geckoview.GeckoWebExecutor
import org.mozilla.geckoview.StorageController
import org.mozilla.geckoview.WebExtension
import org.mozilla.geckoview.WebRequest
import org.mozilla.geckoview.WebResponse
import java.io.File
import java.io.FileOutputStream
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors

/**
 * Firefox's engine (GeckoView), which shows every web page.
 *
 * Two built-in extensions do what the engine only lets extensions do:
 *   bitpages   runs the app's page scripts, and carries pages' messages
 *   bitshield  blocks ad and tracker requests, and routes Tor mode
 * Pages wait until both know what's on (see `settled`).
 *
 * Main thread, except where it says otherwise.
 */
object GeckoEngine {
  private const val TAG = "BitGecko"
  private const val PAGES = "pages@bitbrowser.app"
  private const val SHIELD = "shield@bitbrowser.app"

  private val main = Handler(Looper.getMainLooper())
  private val io = Executors.newCachedThreadPool { Thread(it, "bit-gecko-io").apply { isDaemon = true } }
  private var runtime: GeckoRuntime? = null
  private var context: Context? = null

  @Volatile var pagesExtension: WebExtension? = null
    private set
  private var pagesPort: WebExtension.Port? = null
  private var shieldPort: WebExtension.Port? = null
  private var shieldStarted = false

  // What the extensions were last told, so a restarted one can be told again.
  private var scripts: String? = null
  private var rulesDir: String? = null
  private var shieldOn = true
  private var siteOff: List<String> = emptyList()
  private var proxy: List<Map<String, Any?>> = emptyList()

  // Changes on their way: messages sent and not yet answered.
  private var counter = 0
  private val unanswered = HashSet<Int>()
  private val waiting = ArrayList<() -> Unit>()

  // Settings from the app.
  @Volatile var autoplay = "muted"
    private set
  @Volatile var eventSink: ((String, Map<String, Any?>) -> Unit)? = null
  @Volatile var activity: (() -> Activity?)? = null

  fun currentActivity(): Activity? = try { activity?.invoke() } catch (e: Throwable) { null }?.takeIf { !it.isFinishing && !it.isDestroyed }

  fun onMain(work: () -> Unit) { if (Looper.myLooper() == Looper.getMainLooper()) work() else main.post(work) }

  fun later(ms: Long, work: () -> Unit) { main.postDelayed(work, ms) }

  // ---------- start ----------

  fun start(ctx: Context): GeckoRuntime {
    runtime?.let { return it }
    val app = ctx.applicationContext
    context = app
    val settings = GeckoRuntimeSettings.Builder()
      .contentBlocking(
        ContentBlocking.Settings.Builder()
          // Bit Shields does the blocking. Each site keeps its own cookies.
          .antiTracking(ContentBlocking.AntiTracking.NONE)
          .safeBrowsing(ContentBlocking.SafeBrowsing.NONE) // Bit Browser has its own check
          .cookieBehavior(ContentBlocking.CookieBehavior.ACCEPT_FIRST_PARTY_AND_ISOLATE_OTHERS)
          .cookieBehaviorPrivateMode(ContentBlocking.CookieBehavior.ACCEPT_FIRST_PARTY_AND_ISOLATE_OTHERS)
          .build()
      )
      .build()
    val rt = GeckoRuntime.create(app, settings)
    runtime = rt
    // The app has its own PDF viewer.
    pref("pdfjs.disabled", true)
    // The page scripts' extension must always be ready.
    pref("extensions.background.idle.enabled", false)
    // Tor mode never falls back to a direct connection.
    pref("network.proxy.failover_direct", false)
    if (rulesDir == null) rulesDir = File(app.filesDir, "bitshields").path
    // Security keys and passkeys.
    rt.setActivityDelegate { intent ->
      val result = org.mozilla.geckoview.GeckoResult<android.content.Intent>()
      val screen = currentActivity()
      if (screen == null) result.completeExceptionally(IllegalStateException("No screen"))
      else GeckoActivityResults.open(screen, intent.intentSender) { code, data -> if (code == Activity.RESULT_OK && data != null) result.complete(data) else result.completeExceptionally(IllegalStateException("Cancelled")) }
      result
    }
    install(rt)
    return rt
  }

  private fun pref(name: String, value: Boolean) {
    GeckoPreferenceController.setGeckoPref(name, value, GeckoPreferenceController.PREF_BRANCH_USER)
      .accept({ }, { Log.w(TAG, "couldn't set $name", it) })
  }

  private fun install(rt: GeckoRuntime) {
    val c = rt.webExtensionController
    c.ensureBuiltIn("resource://android/assets/bitpages/", PAGES).accept({ ext ->
      if (ext != null) {
        pagesExtension = ext
        ext.setMessageDelegate(object : WebExtension.MessageDelegate {
          override fun onConnect(port: WebExtension.Port) {
            pagesPort = port
            port.setDelegate(object : WebExtension.PortDelegate {
              override fun onPortMessage(message: Any, port: WebExtension.Port) = answered(message)
              override fun onDisconnect(port: WebExtension.Port) { if (pagesPort === port) pagesPort = null }
            })
            sendScripts()
          }
        }, "bitPages")
        GeckoPage.all().forEach { it.listen(ext) }
        c.addOptionalPermissions(PAGES, arrayOf("userScripts"), arrayOf("<all_urls>"), arrayOf())
          .accept({ }, { Log.e(TAG, "page scripts not allowed", it) })
        c.setAllowedInPrivateBrowsing(ext, true)
      }
    }, { Log.e(TAG, "no page extension", it) })
    c.ensureBuiltIn("resource://android/assets/bitshield/", SHIELD).accept({ ext ->
      if (ext != null) {
        ext.setMessageDelegate(object : WebExtension.MessageDelegate {
          override fun onConnect(port: WebExtension.Port) {
            shieldPort = port
            port.setDelegate(object : WebExtension.PortDelegate {
              override fun onPortMessage(message: Any, port: WebExtension.Port) = answered(message)
              override fun onDisconnect(port: WebExtension.Port) { if (shieldPort === port) { shieldPort = null; shieldStarted = false } }
            })
            startShield(port)
          }
        }, "bitShield")
        c.setAllowedInPrivateBrowsing(ext, true)
      }
    }, { Log.e(TAG, "no shield extension", it) })
  }

  private fun answered(message: Any) {
    val m = message as? JSONObject ?: return
    when (m.optString("type")) {
      "done" -> {
        if (m.has("error")) Log.e(TAG, "extension: ${m.optString("error")}")
        unanswered.remove(m.optInt("n"))
        release()
      }
      "blocked" -> {
        val list = try { JSONArray(m.optString("list")) } catch (e: Throwable) { return }
        for (i in 0 until list.length()) {
          val b = list.optJSONArray(i) ?: continue
          BitShields.noteBlocked(b.optString(0), b.optString(1), b.optInt(2))
        }
      }
      "log" -> Log.w(TAG, "extension: ${m.optString("text")}")
    }
  }

  // ---------- telling the extensions ----------

  private fun track(m: JSONObject): JSONObject {
    val n = ++counter
    unanswered.add(n)
    // Nothing waits for ever on an answer that got lost.
    later(5_000) { if (unanswered.remove(n)) release() }
    return m.put("n", n)
  }

  private fun sendScripts() {
    val list = scripts ?: return
    if (pagesPort == null) return
    val m = track(JSONObject().put("type", "scripts").put("list", list))
    io.execute {
      m.put("shield", text("docstart.js"))
      main.post { pagesPort?.postMessage(m) }
    }
  }

  /** One of the files src/shields.js wrote, or "". */
  private fun text(name: String): String = try { File(rulesDir ?: "", name).takeIf { it.exists() }?.readText() ?: "" } catch (e: Throwable) { "" }

  private fun startShield(port: WebExtension.Port) {
    sendState()
    sendProxy()
    port.postMessage(track(JSONObject().put("type", "start")))
    shieldStarted = true
    sendRules()
    release()
  }

  private fun sendState() { shieldPort?.postMessage(track(JSONObject().put("type", "state").put("on", shieldOn).put("siteOff", JSONArray(siteOff)))) }

  private fun sendProxy() { shieldPort?.postMessage(track(JSONObject().put("type", "proxy").put("list", JSONArray(proxy.map { JSONObject(it) })))) }

  private fun sendRules() {
    if (shieldPort == null) return
    val m = track(JSONObject().put("type", "rules"))
    io.execute {
      m.put("block", text("block.txt")).put("block3p", text("block3p.txt")).put("allow", text("allow.txt"))
        .put("pageAllow", text("pageallow.txt")).put("paths", text("paths.json"))
      main.post { shieldPort?.postMessage(m) }
    }
  }

  /** Runs `work` once the extensions have everything they were told. */
  fun settled(work: () -> Unit) {
    if (quiet()) return work()
    waiting.add(work)
    // Without Tor, a page that never opens is worse than one that opens too early.
    later(6_000) { if (proxy.isEmpty() && waiting.remove(work)) work() }
  }

  private fun quiet() = shieldStarted && pagesPort != null && scripts != null && unanswered.isEmpty()

  private fun release() {
    if (!quiet()) return
    val ready = waiting.toList()
    waiting.clear()
    ready.forEach { it() }
  }

  fun run(tab: Int, code: String) {
    pagesPort?.postMessage(JSONObject().put("type", "run").put("tab", tab).put("code", code))
  }

  // ---------- from JS (any thread) ----------

  fun setScripts(json: String) = onMain {
    if (scripts != json) {
      scripts = json
      sendScripts()
    }
  }

  fun loadRules(dir: String) = onMain { rulesDir = dir.removePrefix("file://"); sendRules(); sendScripts() }

  fun setShieldOn(on: Boolean) = onMain { shieldOn = on; sendState() }

  fun setSiteOff(hosts: List<String>) = onMain { if (siteOff != hosts) { siteOff = hosts; sendState() } }

  /** socks5://host:port or host:port; an empty list means a direct connection. */
  fun setProxy(rules: List<String>) = onMain {
    proxy = rules.mapNotNull { rule ->
      val socks = rule.startsWith("socks")
      val at = rule.substringAfter("://")
      val port = at.substringAfterLast(':').toIntOrNull() ?: return@mapNotNull null
      mapOf("type" to if (socks) "socks" else "http", "host" to at.substringBeforeLast(':'), "port" to port) + if (socks) mapOf("proxyDNS" to true) else emptyMap()
    }
    // Video calls would otherwise show your real address.
    if (runtime != null) pref("media.peerconnection.ice.proxy_only", proxy.isNotEmpty())
    sendProxy()
  }

  /** When the engine asks for `from`, open `to` instead. Forms being sent are left alone. */
  fun move(from: String, to: String) = onMain { shieldPort?.postMessage(JSONObject().put("type", "move").put("from", from).put("to", to)) }

  fun configure(textZoom: Int, dark: Boolean, autoplay: String, fingerprint: Boolean, fingerprintOff: List<String>) = onMain {
    this.autoplay = autoplay
    val s = runtime?.settings ?: return@onMain
    s.setAutomaticFontSizeAdjustment(false)
    s.setFontSizeFactor(textZoom.coerceIn(50, 300) / 100f)
    s.setPreferredColorScheme(if (dark) GeckoRuntimeSettings.COLOR_SCHEME_DARK else GeckoRuntimeSettings.COLOR_SCHEME_LIGHT)
    s.setFingerprintingProtection(fingerprint)
    s.setFingerprintingProtectionPrivateBrowsing(true)
    s.setGlobalPrivacyControl(true)
    // Sites you turned the protection off for.
    val off = JSONArray(fingerprintOff.map { JSONObject().put("firstPartyDomain", it).put("overrides", "-AllTargets") }).toString()
    GeckoPreferenceController.setGeckoPref("privacy.fingerprintingProtection.granularOverrides", off, GeckoPreferenceController.PREF_BRANCH_USER)
      .accept({ }, { Log.w(TAG, "couldn't set fingerprint exceptions", it) })
  }

  /** Signs out of one site and deletes what it kept. */
  fun forgetSite(site: String) = onMain {
    runtime?.storageController?.clearDataFromBaseDomain(site, StorageController.ClearFlags.ALL)?.accept({ }, { Log.w(TAG, "couldn't forget a site", it) })
  }

  fun storage() = runtime?.storageController

  // ---------- files ----------

  private val responses = ConcurrentHashMap<String, WebResponse>()
  private val cancelled = ConcurrentHashMap.newKeySet<String>()

  /** The engine handed over a file it can't show. Kept until `save` asks for it. */
  fun keep(response: WebResponse): String {
    val token = java.util.UUID.randomUUID().toString()
    response.setReadTimeoutMillis(120_000)
    responses[token] = response
    later(60_000) { responses.remove(token)?.let { close(it) } }
    return token
  }

  private fun close(r: WebResponse) = io.execute { try { r.body?.close() } catch (e: Throwable) {} }

  fun cancelSave(id: String) { cancelled.add(id) }

  /**
   * Saves a file to `path`, with the sign-ins the tab has. `token`: a file from
   * `keep`; otherwise it's fetched from `url`. {status, headers, size}.
   */
  fun save(id: String, token: String?, url: String, referer: String?, private: Boolean, path: String, progress: (Long, Long) -> Unit, done: (Map<String, Any?>?, Throwable?) -> Unit) {
    val target = File(Uri.parse(path).path ?: path)
    val kept = token?.let { responses.remove(it) }
    val write = { r: WebResponse ->
      io.execute {
        try {
          target.parentFile?.mkdirs()
          val total = header(r, "content-length")?.toLongOrNull() ?: 0L
          var got = 0L
          var stopped = false
          (r.body ?: java.io.ByteArrayInputStream(ByteArray(0))).use { input ->
            FileOutputStream(target).use { out ->
              val buffer = ByteArray(64 * 1024)
              var told = 0L
              while (true) {
                if (cancelled.remove(id)) { stopped = true; break }
                val n = input.read(buffer)
                if (n < 0) break
                out.write(buffer, 0, n)
                got += n
                val now = System.currentTimeMillis()
                if (now - told > 250) { told = now; progress(got, total) }
              }
            }
          }
          if (stopped) { target.delete(); done(null, null) }
          else done(mapOf("status" to r.statusCode, "headers" to r.headers.mapKeys { it.key.lowercase() }, "size" to got.toDouble()), null)
        } catch (e: Throwable) {
          target.delete()
          done(null, e)
        }
      }
    }
    if (kept != null) return write(kept)
    onMain {
      val rt = runtime
      if (rt == null) done(null, IllegalStateException("The browser engine isn't running."))
      else settled {
        try {
          val request = WebRequest.Builder(url).method("GET")
          if (!referer.isNullOrEmpty()) request.referrer(referer)
          GeckoWebExecutor(rt).fetch(request.build(), if (private) GeckoWebExecutor.FETCH_FLAGS_PRIVATE else GeckoWebExecutor.FETCH_FLAGS_NONE)
            .accept({ r -> if (r == null) done(null, IllegalStateException("No answer")) else write(r) }, { e -> done(null, e ?: IllegalStateException("No answer")) })
        } catch (e: Throwable) { done(null, e) }
      }
    }
  }

  fun header(r: WebResponse, name: String): String? = r.headers.entries.firstOrNull { it.key.equals(name, true) }?.value

  /** Why a file didn't come, for people. */
  fun words(e: Throwable): String = when ((e as? org.mozilla.geckoview.WebRequestError)?.code) {
    org.mozilla.geckoview.WebRequestError.ERROR_OFFLINE, org.mozilla.geckoview.WebRequestError.ERROR_UNKNOWN_HOST -> "There's no connection to the site."
    org.mozilla.geckoview.WebRequestError.ERROR_NET_TIMEOUT -> "The site took too long to answer."
    else -> if (e is org.mozilla.geckoview.WebRequestError) "The site didn't send the file." else e.message ?: "The file could not be saved."
  }
}
