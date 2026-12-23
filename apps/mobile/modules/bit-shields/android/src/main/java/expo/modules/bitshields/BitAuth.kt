package expo.modules.bitshields

import android.app.AlertDialog
import android.net.Uri
import android.text.InputType
import android.webkit.HttpAuthHandler
import android.webkit.WebView
import android.widget.EditText
import android.widget.LinearLayout

/** The username and password question for sites with a plain browser sign-in (HTTP basic auth). */
object BitAuth {
  // One page can ask many times at once (its images need the password too):
  // show one dialog per tab and site and give every request the same answer.
  private class Ask(val view: WebView, val host: String) {
    val handlers = ArrayList<HttpAuthHandler>()
    var dialog: AlertDialog? = null
  }

  private val open = ArrayList<Ask>()

  /** Always answers `handler`, now or when the dialog closes. Main thread. */
  fun ask(view: WebView, handler: HttpAuthHandler, host: String) {
    open.find { it.view === view && it.host == host }?.let { it.handlers.add(handler); return }
    val activity = BitShields.activityFor(view)
    if (activity == null) { handler.cancel(); return }
    val ask = Ask(view, host)
    ask.handlers.add(handler)
    open.add(ask)
    try {
      val dp = activity.resources.displayMetrics.density
      // The dialog's own context, so the boxes match its colours.
      val builder = AlertDialog.Builder(activity, android.R.style.Theme_DeviceDefault_Dialog_Alert)
      val user = EditText(builder.context).apply {
        hint = "Username"
        inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS
        setSingleLine()
      }
      val pass = EditText(builder.context).apply {
        hint = "Password"
        inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD
      }
      val box = LinearLayout(builder.context).apply {
        orientation = LinearLayout.VERTICAL
        setPadding((20 * dp).toInt(), (8 * dp).toInt(), (20 * dp).toInt(), 0)
        addView(user)
        addView(pass)
      }
      val pageHost = try { Uri.parse(view.url ?: "").host.orEmpty() } catch (e: Throwable) { "" }
      val from = if (pageHost.isNotEmpty() && !pageHost.equals(host, true)) " It was asked for by the page from $pageHost." else ""
      val dialog = builder
        .setTitle("Sign in to $host")
        .setMessage("$host wants a username and password.$from")
        .setView(box)
        .setPositiveButton("Sign in") { _, _ -> finish(ask) { it.proceed(user.text.toString(), pass.text.toString()) } }
        .setNegativeButton("Cancel") { _, _ -> finish(ask) { it.cancel() } }
        // Back, or the screen going away.
        .setOnDismissListener { finish(ask) { it.cancel() } }
        .create()
      dialog.setCanceledOnTouchOutside(false)
      ask.dialog = dialog
      dialog.show()
    } catch (e: Throwable) {
      finish(ask) { it.cancel() }
    }
  }

  private fun finish(ask: Ask, answer: (HttpAuthHandler) -> Unit) {
    if (!open.remove(ask)) return
    ask.handlers.forEach { try { answer(it) } catch (e: Throwable) {} }
  }

  /** The screen is going away. */
  fun reset() {
    open.toList().forEach { a ->
      finish(a) { it.cancel() }
      try { a.dialog?.dismiss() } catch (e: Throwable) {}
    }
  }
}
