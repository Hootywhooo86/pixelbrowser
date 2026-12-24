package expo.modules.bitshields

import android.app.Activity
import android.app.AlertDialog
import android.app.DatePickerDialog
import android.app.TimePickerDialog
import android.content.Context
import android.content.Intent
import android.content.IntentSender
import android.graphics.Color
import android.net.Uri
import android.text.InputType
import android.view.MenuItem
import android.widget.EditText
import android.widget.LinearLayout
import org.mozilla.geckoview.AllowOrDeny
import org.mozilla.geckoview.BasicSelectionActionDelegate
import org.mozilla.geckoview.GeckoResult
import org.mozilla.geckoview.GeckoSession
import org.mozilla.geckoview.GeckoSession.PromptDelegate
import org.mozilla.geckoview.GeckoSession.PromptDelegate.PromptResponse
import java.time.LocalDate
import java.time.LocalTime
import java.time.temporal.IsoFields
import java.util.Locale

/** Another screen (file picker, security key) that gives an answer back. */
object GeckoActivityResults {
  private const val FIRST = 47_100
  private var next = 0
  private val waiting = HashMap<Int, (Int, Intent?) -> Unit>()

  private fun code(done: (Int, Intent?) -> Unit): Int {
    val code = FIRST + (next++ % 500)
    waiting[code] = done
    return code
  }

  fun open(activity: Activity, intent: Intent, done: (Int, Intent?) -> Unit) {
    val code = code(done)
    try { activity.startActivityForResult(intent, code) } catch (e: Throwable) { arrived(code, Activity.RESULT_CANCELED, null) }
  }

  fun open(activity: Activity, sender: IntentSender, done: (Int, Intent?) -> Unit) {
    val code = code(done)
    try { activity.startIntentSenderForResult(sender, code, null, 0, 0, 0) } catch (e: Throwable) { arrived(code, Activity.RESULT_CANCELED, null) }
  }

  fun arrived(code: Int, result: Int, data: Intent?) { waiting.remove(code)?.invoke(result, data) }
}

/** The questions pages ask: messages, sign-in boxes, lists, dates, files. */
class GeckoPrompts(private val page: GeckoPage) : PromptDelegate {
  private fun host() = try { Uri.parse(page.url).host.orEmpty() } catch (e: Throwable) { "" }

  /** Shows a dialog. However it closes, the page gets exactly one answer. */
  private fun <P : PromptDelegate.BasePrompt> show(prompt: P, no: (P) -> PromptResponse = { it.dismiss() }, make: (AlertDialog.Builder, answer: (P.() -> PromptResponse) -> Unit) -> AlertDialog?): GeckoResult<PromptResponse> {
    val result = GeckoResult<PromptResponse>()
    val answer = { with: P.() -> PromptResponse ->
      if (!prompt.isComplete) result.complete(prompt.with())
    }
    val activity = GeckoEngine.currentActivity()
    if (activity == null) { answer { no(this) }; return result }
    try {
      val dialog = make(AlertDialog.Builder(activity, android.R.style.Theme_DeviceDefault_Dialog_Alert), answer)
      if (dialog == null) answer { no(this) }
      else {
        dialog.setCanceledOnTouchOutside(false)
        dialog.setOnDismissListener { answer { no(this) } }
        prompt.setDelegate(object : PromptDelegate.PromptInstanceDelegate {
          override fun onPromptDismiss(p: PromptDelegate.BasePrompt) { try { dialog.dismiss() } catch (e: Throwable) {} }
        })
        dialog.show()
      }
    } catch (e: Throwable) { answer { no(this) } }
    return result
  }

  private fun box(context: Context, vararg fields: EditText): LinearLayout {
    val dp = context.resources.displayMetrics.density
    return LinearLayout(context).apply {
      orientation = LinearLayout.VERTICAL
      setPadding((20 * dp).toInt(), (8 * dp).toInt(), (20 * dp).toInt(), 0)
      fields.forEach { addView(it) }
    }
  }

  private fun title(given: String?) = given?.takeIf { it.isNotBlank() } ?: "${host()} says"

  override fun onAlertPrompt(s: GeckoSession, prompt: PromptDelegate.AlertPrompt) = show(prompt) { b, _ ->
    b.setTitle(title(prompt.title)).setMessage(prompt.message).setPositiveButton("OK", null).create()
  }

  override fun onButtonPrompt(s: GeckoSession, prompt: PromptDelegate.ButtonPrompt) = show(prompt, { it.confirm(PromptDelegate.ButtonPrompt.Type.NEGATIVE) }) { b, answer ->
    b.setTitle(title(prompt.title)).setMessage(prompt.message)
      .setPositiveButton("OK") { _, _ -> answer { confirm(PromptDelegate.ButtonPrompt.Type.POSITIVE) } }
      .setNegativeButton("Cancel", null).create()
  }

  override fun onTextPrompt(s: GeckoSession, prompt: PromptDelegate.TextPrompt) = show(prompt) { b, answer ->
    val field = EditText(b.context).apply { setText(prompt.defaultValue ?: ""); setSingleLine() }
    b.setTitle(title(prompt.title)).setMessage(prompt.message).setView(box(b.context, field))
      .setPositiveButton("OK") { _, _ -> answer { confirm(field.text.toString()) } }
      .setNegativeButton("Cancel", null).create()
  }

  override fun onAuthPrompt(s: GeckoSession, prompt: PromptDelegate.AuthPrompt) = show(prompt) { b, answer ->
    val o = prompt.authOptions
    val onlyPassword = o.flags and PromptDelegate.AuthPrompt.AuthOptions.Flags.ONLY_PASSWORD != 0
    val user = EditText(b.context).apply {
      hint = "Username"
      inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS
      setText(o.username ?: "")
      setSingleLine()
    }
    val pass = EditText(b.context).apply { hint = "Password"; inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD }
    val who = try { Uri.parse(o.uri ?: "").host.orEmpty() } catch (e: Throwable) { "" }.ifEmpty { host() }
    val from = host().takeIf { it.isNotEmpty() && !it.equals(who, true) }?.let { " It was asked for by the page from $it." } ?: ""
    b.setTitle("Sign in to $who").setMessage("$who wants a username and password.$from")
      .setView(if (onlyPassword) box(b.context, pass) else box(b.context, user, pass))
      .setPositiveButton("Sign in") { _, _ -> answer { if (onlyPassword) confirm(pass.text.toString()) else confirm(user.text.toString(), pass.text.toString()) } }
      .setNegativeButton("Cancel", null).create()
  }

  private class Row(val choice: PromptDelegate.ChoicePrompt.Choice, val label: String, val pick: Boolean)

  private fun rows(list: Array<PromptDelegate.ChoicePrompt.Choice>, depth: Int = 0, off: Boolean = false): List<Row> = list.flatMap { c ->
    val under = c.items
    if (c.separator) emptyList()
    else if (under != null) listOf(Row(c, c.label, false)) + rows(under, depth + 1, off || c.disabled)
    else listOf(Row(c, "    ".repeat(depth) + c.label, !c.disabled && !off))
  }

  override fun onChoicePrompt(s: GeckoSession, prompt: PromptDelegate.ChoicePrompt) = show(prompt) { b, answer ->
    val rows = rows(prompt.choices)
    val multiple = prompt.type == PromptDelegate.ChoicePrompt.Type.MULTIPLE
    val on = rows.map { it.choice.selected }.toBooleanArray()
    val adapter = object : android.widget.ArrayAdapter<String>(
      b.context,
      if (multiple) android.R.layout.simple_list_item_multiple_choice else if (prompt.type == PromptDelegate.ChoicePrompt.Type.MENU) android.R.layout.simple_list_item_1 else android.R.layout.simple_list_item_single_choice,
      rows.map { it.label }
    ) {
      override fun areAllItemsEnabled() = false
      override fun isEnabled(at: Int) = rows[at].pick
      override fun getView(at: Int, old: android.view.View?, parent: android.view.ViewGroup) = super.getView(at, old, parent).apply { alpha = if (rows[at].pick) 1f else 0.5f }
    }
    val text = prompt.title?.takeIf { it.isNotBlank() } ?: prompt.message?.takeIf { it.isNotBlank() }
    if (text != null) b.setTitle(text)
    if (multiple) {
      b.setAdapter(adapter, null).setPositiveButton("Done") { _, _ -> answer { confirm(rows.filterIndexed { i, _ -> on[i] }.map { it.choice.id }.toTypedArray()) } }
        .setNegativeButton("Cancel", null)
      b.create().apply {
        listView.choiceMode = android.widget.ListView.CHOICE_MODE_MULTIPLE
        listView.setOnItemClickListener { _, _, at, _ -> on[at] = listView.isItemChecked(at) }
        setOnShowListener { on.forEachIndexed { i, x -> listView.setItemChecked(i, x) } }
      }
    } else {
      b.setSingleChoiceItems(adapter, on.indexOfFirst { it }) { d, at -> answer { confirm(rows[at].choice.id) }; d.dismiss() }
      b.setNegativeButton("Cancel", null).create()
    }
  }

  override fun onDateTimePrompt(s: GeckoSession, prompt: PromptDelegate.DateTimePrompt) = show(prompt) { b, answer ->
    val type = prompt.type
    val now = prompt.defaultValue.orEmpty()
    val theme = android.R.style.Theme_DeviceDefault_Dialog_Alert
    val two = { n: Int -> String.format(Locale.US, "%02d", n) }
    val time = { day: String ->
      val at = try { LocalTime.parse(now.substringAfter('T').ifEmpty { "x" }) } catch (e: Throwable) { LocalTime.now() }
      TimePickerDialog(b.context, theme, { _, h, m -> answer { confirm("$day${two(h)}:${two(m)}") } }, at.hour, at.minute, android.text.format.DateFormat.is24HourFormat(b.context))
    }
    if (type == PromptDelegate.DateTimePrompt.Type.TIME) time("")
    else {
      val day = try { LocalDate.parse(now.substringBefore('T').let { if (it.length == 7) "$it-01" else it }) } catch (e: Throwable) { LocalDate.now() }
      var picker: DatePickerDialog? = null
      val dialog = DatePickerDialog(b.context, theme, { _, y, m, d ->
        val date = LocalDate.of(y, m + 1, d)
        when (type) {
          PromptDelegate.DateTimePrompt.Type.MONTH -> answer { confirm(date.toString().take(7)) }
          PromptDelegate.DateTimePrompt.Type.WEEK -> answer { confirm("${date.get(IsoFields.WEEK_BASED_YEAR)}-W${two(date.get(IsoFields.WEEK_OF_WEEK_BASED_YEAR))}") }
          PromptDelegate.DateTimePrompt.Type.DATETIME_LOCAL -> {
            // The date closing isn't the answer yet: the time is still to come.
            picker?.setOnDismissListener(null)
            time("${date}T").apply { setOnDismissListener { answer { dismiss() } }; show() }
          }
          else -> answer { confirm(date.toString()) }
        }
      }, day.year, day.monthValue - 1, day.dayOfMonth)
      picker = dialog
      val limit = { text: String?, set: (Long) -> Unit -> try { set(LocalDate.parse(text!!.take(10)).atStartOfDay(java.time.ZoneId.systemDefault()).toInstant().toEpochMilli()) } catch (e: Throwable) {} }
      limit(prompt.minValue) { dialog.datePicker.minDate = it }
      limit(prompt.maxValue) { dialog.datePicker.maxDate = it }
      dialog
    }
  }

  override fun onColorPrompt(s: GeckoSession, prompt: PromptDelegate.ColorPrompt) = show(prompt) { b, answer ->
    val colors = (prompt.predefinedValues?.toList().orEmpty() + listOf("#000000", "#ffffff", "#ff0000", "#ff9f1c", "#ffd60a", "#2ecc71", "#2dd4bf", "#3b82f6", "#8b5cf6", "#ec4899", "#795548", "#9e9e9e")).distinct().take(24)
    val field = EditText(b.context).apply { setText(prompt.defaultValue ?: "#000000"); setSingleLine() }
    val dp = b.context.resources.displayMetrics.density
    val grid = android.widget.GridLayout(b.context).apply {
      columnCount = 6
      colors.forEach { c ->
        addView(android.view.View(b.context).apply {
          setBackgroundColor(try { Color.parseColor(c) } catch (e: Throwable) { Color.GRAY })
          contentDescription = c
          setOnClickListener { field.setText(c) }
          layoutParams = android.widget.GridLayout.LayoutParams().apply { width = (40 * dp).toInt(); height = (40 * dp).toInt(); setMargins((4 * dp).toInt(), (4 * dp).toInt(), (4 * dp).toInt(), (4 * dp).toInt()) }
        })
      }
    }
    b.setTitle("Pick a colour").setView(box(b.context, field).apply { addView(grid) })
      .setPositiveButton("OK") { _, _ ->
        val text = field.text.toString().trim()
        answer { if (Regex("#[0-9a-fA-F]{6}").matches(text)) confirm(text.lowercase()) else dismiss() }
      }
      .setNegativeButton("Cancel", null).create()
  }

  override fun onFilePrompt(s: GeckoSession, prompt: PromptDelegate.FilePrompt): GeckoResult<PromptResponse> {
    val result = GeckoResult<PromptResponse>()
    val activity = GeckoEngine.currentActivity() ?: return GeckoResult.fromValue(prompt.dismiss())
    val types = prompt.mimeTypes?.map { t -> if (t.startsWith(".")) android.webkit.MimeTypeMap.getSingleton().getMimeTypeFromExtension(t.drop(1).lowercase()) ?: "*/*" else t }?.filter { it.contains('/') }?.distinct().orEmpty()
    val pick = Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE)
      .setType(types.singleOrNull() ?: "*/*")
      .putExtra(Intent.EXTRA_ALLOW_MULTIPLE, prompt.type == PromptDelegate.FilePrompt.Type.MULTIPLE)
    if (types.size > 1) pick.putExtra(Intent.EXTRA_MIME_TYPES, types.toTypedArray())
    // Also offer the camera when the page takes photos.
    var photo: Uri? = null
    val wantsPhoto = types.isEmpty() || types.any { it.startsWith("image/") || it == "*/*" }
    val camera = if (!wantsPhoto) null else try {
      val dir = java.io.File(activity.externalCacheDir, "photos").apply { mkdirs() }
      dir.listFiles()?.filter { System.currentTimeMillis() - it.lastModified() > 86_400_000 }?.forEach { it.delete() }
      val file = java.io.File(dir, "photo-${System.currentTimeMillis()}.jpg")
      photo = androidx.core.content.FileProvider.getUriForFile(activity, "${activity.packageName}.fileprovider", file)
      Intent(android.provider.MediaStore.ACTION_IMAGE_CAPTURE).putExtra(android.provider.MediaStore.EXTRA_OUTPUT, photo)
        .addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION or Intent.FLAG_GRANT_READ_URI_PERMISSION)
    } catch (e: Throwable) { null }
    val open = { withCamera: Boolean ->
      val direct = withCamera && camera != null && prompt.capture != PromptDelegate.FilePrompt.Capture.NONE
      val intent = if (direct) camera!! else Intent.createChooser(pick, "Choose a file").apply { if (withCamera && camera != null) putExtra(Intent.EXTRA_INITIAL_INTENTS, arrayOf(camera)) }
      GeckoActivityResults.open(activity, intent) { code, data ->
        val clip = data?.clipData
        val found = when {
          code != Activity.RESULT_OK -> emptyList()
          clip != null && clip.itemCount > 0 -> (0 until clip.itemCount).mapNotNull { clip.getItemAt(it).uri }
          data?.data != null -> listOf(data.data!!)
          else -> listOfNotNull(photo)
        }
        if (!prompt.isComplete) result.complete(
          try {
            when {
              found.isEmpty() -> prompt.dismiss()
              prompt.type == PromptDelegate.FilePrompt.Type.MULTIPLE -> prompt.confirm(activity, found.toTypedArray())
              else -> prompt.confirm(activity, found[0])
            }
          } catch (e: Throwable) { prompt.dismiss() }
        )
      }
    }
    // The app has the camera permission in its manifest, so Android wants it granted first.
    if (camera == null) open(false)
    else if (prompt.capture != PromptDelegate.FilePrompt.Capture.NONE) BitPermissions.androidOnly(activity, arrayOf(android.Manifest.permission.CAMERA)) { open(it) }
    else open(activity.checkSelfPermission(android.Manifest.permission.CAMERA) == android.content.pm.PackageManager.PERMISSION_GRANTED)
    return result
  }

  /** A window without a tap. The app offers to open it. */
  override fun onPopupPrompt(s: GeckoSession, prompt: PromptDelegate.PopupPrompt): GeckoResult<PromptResponse> {
    GeckoEngine.eventSink?.invoke("onPopupBlocked", mapOf("url" to (prompt.targetUri ?: "")))
    return GeckoResult.fromValue(prompt.confirm(AllowOrDeny.DENY))
  }

  override fun onBeforeUnloadPrompt(s: GeckoSession, prompt: PromptDelegate.BeforeUnloadPrompt) = show(prompt, { it.confirm(AllowOrDeny.DENY) }) { b, answer ->
    b.setTitle("Leave this page?").setMessage("What you typed may not be saved.")
      .setPositiveButton("Leave") { _, _ -> answer { confirm(AllowOrDeny.ALLOW) } }
      .setNegativeButton("Stay", null).create()
  }

  override fun onRepostConfirmPrompt(s: GeckoSession, prompt: PromptDelegate.RepostConfirmPrompt) = show(prompt, { it.confirm(AllowOrDeny.DENY) }) { b, answer ->
    b.setTitle("Send this form again?").setMessage("Reloading sends what you filled in once more. That could repeat an order or a payment.")
      .setPositiveButton("Send again") { _, _ -> answer { confirm(AllowOrDeny.ALLOW) } }
      .setNegativeButton("Cancel", null).create()
  }

  override fun onSharePrompt(s: GeckoSession, prompt: PromptDelegate.SharePrompt): GeckoResult<PromptResponse> {
    val text = listOfNotNull(prompt.text, prompt.uri).filter { it.isNotBlank() }.joinToString("\n")
    val activity = GeckoEngine.currentActivity()
    if (text.isEmpty() || activity == null) return GeckoResult.fromValue(prompt.confirm(PromptDelegate.SharePrompt.Result.FAILURE))
    return GeckoResult.fromValue(
      try {
        activity.startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text).putExtra(Intent.EXTRA_SUBJECT, prompt.title ?: ""), null))
        prompt.confirm(PromptDelegate.SharePrompt.Result.SUCCESS)
      } catch (e: Throwable) { prompt.confirm(PromptDelegate.SharePrompt.Result.FAILURE) }
    )
  }
}

/** The menu over selected text, with the app's own items (Explain with Bitter, Save to notes). */
class GeckoSelectionMenu(activity: Activity, private val items: () -> List<Pair<String, String>>, private val picked: (String, String) -> Unit) : BasicSelectionActionDelegate(activity) {
  private fun mine() = items().map { "$PREFIX${it.first}" }

  override fun getAllActions(): Array<String> = (mine() + super.getAllActions()).toTypedArray()

  override fun isActionAvailable(id: String): Boolean = if (id.startsWith(PREFIX)) !mSelection?.text.isNullOrBlank() else super.isActionAvailable(id)

  override fun prepareAction(id: String, item: MenuItem) {
    if (id.startsWith(PREFIX)) item.title = items().firstOrNull { "$PREFIX${it.first}" == id }?.second else super.prepareAction(id, item)
  }

  override fun performAction(id: String, item: MenuItem): Boolean {
    if (!id.startsWith(PREFIX)) return super.performAction(id, item)
    picked(id.removePrefix(PREFIX), mSelection?.text ?: "")
    clearSelection()
    return true
  }

  private companion object { const val PREFIX = "bit." }
}
