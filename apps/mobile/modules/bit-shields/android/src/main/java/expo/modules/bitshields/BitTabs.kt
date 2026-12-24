package expo.modules.bitshields

import android.content.Context
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.util.Log
import android.view.View
import android.webkit.WebView
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.DataInputStream
import java.io.DataOutputStream
import java.io.File
import java.util.Collections
import java.util.WeakHashMap
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors

/**
 * Tabs keep their place: each normal tab's Back/Forward list, with how far down
 * every page was scrolled, is kept in a small file. It's put back when the tab
 * gets a new WebView (it slept, its page crashed, or the app restarted).
 *
 * The app names a tab with the WebView's nativeID, "bit-tab:<id>:<key>". The key
 * names the file and lasts as long as the tab. Private tabs have no key, and
 * nothing about them is ever written.
 *
 * Main thread, except where it says otherwise.
 */
object BitTabs {
  private const val TAG = "BitShields"
  private const val MAGIC = 0x42495431 // "BIT1"
  private const val MAX_STATE = 384 * 1024
  private const val MAX_URL = 8_000
  private const val MAX_FILES = 150
  private const val MAX_TOTAL = 16L * 1024 * 1024
  private val KEY = Regex("[a-z0-9]{8,40}")

  private val main = Handler(Looper.getMainLooper())
  private val disk = Executors.newSingleThreadExecutor { Thread(it, "bit-tabs").apply { isDaemon = true } }

  private class Tab(val key: String) {
    var started = false // has it been given its first address?
    var gone = false // its page crashed: there's nothing new to save
    var scrollTo: Pair<String, Int>? = null
    var saveLater: Runnable? = null
  }

  private val tabs = Collections.synchronizedMap(WeakHashMap<WebView, Tab>())

  // Saved but maybe not on disk yet, so a tab that comes straight back finds it.
  private val fresh = ConcurrentHashMap<String, ByteArray>()

  // Closed tabs: their WebView goes away a moment later and mustn't save again.
  private val closed = Collections.newSetFromMap(ConcurrentHashMap<String, Boolean>())

  private fun parts(view: WebView): List<String>? {
    val name = (view.parent as? View)?.getTag(com.facebook.react.R.id.view_tag_native_id) as? String ?: return null
    return name.split(':').takeIf { it.size == 3 && it[0] == "bit-tab" }
  }

  /** The app's id for this tab, or "". */
  fun idOf(view: WebView): String = parts(view)?.get(1) ?: ""

  private fun tabOf(view: WebView): Tab? {
    if (BitProfiles.isPrivate(view)) return null
    tabs[view]?.let { return it }
    val key = parts(view)?.get(2)?.takeIf { KEY.matches(it) } ?: return null
    return Tab(key).also { tabs[view] = it }
  }

  private fun dir(context: Context) = File(context.applicationContext.noBackupFilesDir, "tabs")

  private fun isWeb(url: String?) = url != null && url.length <= MAX_URL && (url.startsWith("http://", true) || url.startsWith("https://", true))

  /**
   * The app is about to load `url`. True: this tab was there before and its
   * history is back, so there's nothing left to load.
   */
  fun restore(view: WebView, url: String): Boolean {
    val tab = tabOf(view) ?: return false
    if (tab.started) return false
    tab.started = true
    if (view.url != null || !isWeb(url) || closed.contains(tab.key)) return false
    val file = File(dir(view.context), tab.key)
    val bytes = fresh[tab.key] ?: try { if (file.length() in 1..MAX_STATE + 64L * 1024) file.readBytes() else null } catch (e: Throwable) { null } ?: return false
    try {
      val input = DataInputStream(ByteArrayInputStream(bytes))
      if (input.readInt() != MAGIC) return false
      // Saved on another page than the one the app wants now: the app is right.
      if (input.readUTF() != url) return false
      val scroll = input.readInt()
      val state = Bundle()
      repeat(input.readInt().coerceIn(0, 8)) {
        val name = input.readUTF()
        val size = input.readInt()
        if (size < 0 || size > input.available()) return false
        state.putByteArray(name, ByteArray(size).also { b -> input.readFully(b) })
      }
      if (!state.isEmpty) {
        val list = view.restoreState(state)
        if (list != null && list.size > 0) return true
      }
      // Too big to keep, or from a WebView this one can't read: the address and the scroll are left.
      if (scroll > 0) tab.scrollTo = url to scroll
    } catch (e: Throwable) {
      Log.w(TAG, "couldn't restore a tab", e)
    }
    return false
  }

  fun onPageFinished(view: WebView) {
    val tab = tabOf(view) ?: return
    tab.scrollTo?.let { (url, y) ->
      tab.scrollTo = null
      if (view.url == url) view.evaluateJavascript("if(window.scrollY<9)window.scrollTo(0,$y)", null)
    }
    if (tab.saveLater != null) return
    val run = Runnable { tab.saveLater = null; save(view) }
    tab.saveLater = run
    main.postDelayed(run, 1_500)
  }

  /** The page's process died. What WebView knows about the tab is still readable. */
  fun onGone(view: WebView) {
    save(view)
    tabOf(view)?.gone = true
  }

  /** The WebView is about to be destroyed. */
  fun onClosing(view: WebView) {
    val tab = tabOf(view) ?: return
    tab.saveLater?.let { main.removeCallbacks(it) }
    save(view)
    tab.gone = true
  }

  /** The app is going to the background, where Android may end it at any time. */
  fun saveAll() { synchronized(tabs) { tabs.keys.toList() }.forEach { save(it) } }

  private fun save(view: WebView) {
    val tab = tabOf(view) ?: return
    if (tab.gone || !tab.started || closed.contains(tab.key)) return
    try {
      val url = view.url
      if (url == null || !isWeb(url)) return
      val state = Bundle()
      if (WebViewFeature.isFeatureSupported(WebViewFeature.SAVE_STATE)) saveCapped(view, state) else view.saveState(state)
      val saved = state.keySet().mapNotNull { k -> state.getByteArray(k)?.let { k to it } }
      val keep = if (saved.sumOf { it.second.size } <= MAX_STATE) saved else emptyList()
      @Suppress("DEPRECATION") val scale = view.scale.takeIf { it > 0f } ?: view.resources.displayMetrics.density
      val bytes = ByteArrayOutputStream()
      DataOutputStream(bytes).run {
        writeInt(MAGIC)
        writeUTF(url)
        writeInt((view.scrollY / scale).toInt())
        writeInt(keep.size)
        keep.forEach { (k, b) -> writeUTF(k); writeInt(b.size); write(b) }
      }
      write(dir(view.context), tab.key, bytes.toByteArray())
    } catch (e: Throwable) {
      Log.w(TAG, "couldn't save a tab", e)
    }
  }

  @androidx.annotation.OptIn(WebViewCompat.ExperimentalSaveState::class)
  private fun saveCapped(view: WebView, state: Bundle) = WebViewCompat.saveState(view, state, MAX_STATE, true)

  private fun write(dir: File, key: String, bytes: ByteArray) {
    fresh[key] = bytes
    disk.execute {
      try {
        if (fresh[key] === bytes && !closed.contains(key)) {
          dir.mkdirs()
          val temp = File(dir, "$key.new")
          temp.writeBytes(bytes)
          if (!temp.renameTo(File(dir, key))) temp.delete()
          trim(dir)
        }
      } catch (e: Throwable) {
        Log.w(TAG, "couldn't write a tab", e)
      } finally {
        fresh.remove(key, bytes)
        if (closed.contains(key)) File(dir, key).delete()
      }
    }
  }

  // The new engine's tabs (GeckoPage), in the same files.

  fun saveText(context: Context, key: String, text: String) {
    if (!KEY.matches(key) || closed.contains(key) || text.length > MAX_STATE) return
    write(dir(context), key, text.toByteArray())
  }

  fun readText(context: Context, key: String): String? {
    if (!KEY.matches(key) || closed.contains(key)) return null
    val bytes = fresh[key] ?: try { File(dir(context), key).takeIf { it.exists() }?.readBytes() } catch (e: Throwable) { null }
    // Saved by the engine before this one: only the address is any use.
    return bytes?.takeIf { it.isNotEmpty() && it[0] == '{'.code.toByte() }?.toString(Charsets.UTF_8)
  }

  /** Disk thread. Oldest first, once there are too many. */
  private fun trim(dir: File) {
    val files = dir.listFiles()?.sortedByDescending { it.lastModified() } ?: return
    var total = 0L
    files.forEachIndexed { i, f ->
      total += f.length()
      if (i >= MAX_FILES || total > MAX_TOTAL) f.delete()
    }
  }

  // ---------- from JS (any thread) ----------

  /** This tab was closed. */
  fun forget(context: Context, key: String) {
    if (!KEY.matches(key)) return
    closed.add(key)
    fresh.remove(key)
    disk.execute { File(dir(context), key).delete() }
  }

  /** App start: these are the tabs there are, so anything else is left over. */
  fun keepOnly(context: Context, keys: List<String>) {
    val keep = keys.toHashSet()
    disk.execute { dir(context).listFiles()?.forEach { if (it.name !in keep && !fresh.containsKey(it.name)) it.delete() } }
  }

  /**
   * History was cleared: delete everything, and empty the open tabs' Back lists
   * too, or they'd be saved again. Resolves when the files are gone.
   */
  fun clear(context: Context, done: (Boolean) -> Unit) {
    main.post {
      synchronized(tabs) { tabs.keys.toList() }.forEach { try { it.clearHistory() } catch (e: Throwable) {} }
      GeckoPage.forgetHistory()
      fresh.clear()
      disk.execute {
        val dir = dir(context)
        dir.deleteRecursively()
        done(dir.listFiles().isNullOrEmpty())
      }
    }
  }
}
