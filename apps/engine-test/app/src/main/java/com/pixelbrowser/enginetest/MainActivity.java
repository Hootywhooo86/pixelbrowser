package com.pixelbrowser.enginetest;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Context;
import android.graphics.Color;
import android.os.Bundle;
import android.text.InputType;
import android.view.Gravity;
import android.view.View;
import android.view.WindowInsets;
import android.view.inputmethod.EditorInfo;
import android.view.inputmethod.InputMethodManager;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.TextView;
import java.net.URLEncoder;
import java.util.ArrayList;
import java.util.List;
import org.mozilla.geckoview.AllowOrDeny;
import org.mozilla.geckoview.GeckoResult;
import org.mozilla.geckoview.GeckoRuntime;
import org.mozilla.geckoview.GeckoSession;
import org.mozilla.geckoview.GeckoView;
import org.mozilla.geckoview.WebRequestError;

/** One page at a time, with new windows (sign-in pop-ups) stacked on top of it. */
public class MainActivity extends Activity {
  private static GeckoRuntime runtime;

  private static class Page {
    GeckoSession session;
    boolean canGoBack;
    String url = "";
  }

  private final ArrayList<Page> pages = new ArrayList<>();
  private GeckoView view;
  private EditText address;
  private TextView status;

  @Override
  protected void onCreate(Bundle state) {
    super.onCreate(state);
    if (runtime == null) runtime = GeckoRuntime.create(getApplicationContext());
    int dp = Math.round(getResources().getDisplayMetrics().density);

    LinearLayout root = new LinearLayout(this);
    root.setOrientation(LinearLayout.VERTICAL);
    root.setBackgroundColor(Color.parseColor("#100d1e"));
    root.setOnApplyWindowInsetsListener((v, insets) -> {
      if (android.os.Build.VERSION.SDK_INT >= 30) {
        android.graphics.Insets i = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.ime());
        v.setPadding(i.left, i.top, i.right, i.bottom);
      } else {
        v.setPadding(insets.getSystemWindowInsetLeft(), insets.getSystemWindowInsetTop(), insets.getSystemWindowInsetRight(), insets.getSystemWindowInsetBottom());
      }
      return insets;
    });

    LinearLayout bar = new LinearLayout(this);
    bar.setGravity(Gravity.CENTER_VERTICAL);
    bar.addView(button("Back", v -> onBackPressed()));
    address = new EditText(this);
    address.setSingleLine();
    address.setTextColor(Color.WHITE);
    address.setHintTextColor(Color.LTGRAY);
    address.setHint("Web address or search");
    address.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
    address.setImeOptions(EditorInfo.IME_ACTION_GO);
    address.setSelectAllOnFocus(true);
    address.setOnEditorActionListener((v, action, event) -> { go(address.getText().toString()); return true; });
    bar.addView(address, new LinearLayout.LayoutParams(0, 52 * dp, 1));
    bar.addView(button("Go", v -> go(address.getText().toString())));
    root.addView(bar);

    LinearLayout tests = new LinearLayout(this);
    String[][] links = {{"Google", "https://accounts.google.com/"}, {"Gmail", "https://mail.google.com/"}, {"YouTube", "https://m.youtube.com/"}};
    for (String[] l : links) tests.addView(button(l[0], v -> go(l[1])), new LinearLayout.LayoutParams(0, 48 * dp, 1));
    root.addView(tests);

    status = new TextView(this);
    status.setTextColor(Color.parseColor("#2dd4bf"));
    status.setPadding(12 * dp, 2 * dp, 12 * dp, 4 * dp);
    status.setText("Tap Google and sign in. This is only a test app.");
    root.addView(status);

    view = new GeckoView(this);
    root.addView(view, new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, 0, 1));
    setContentView(root);

    Page first = page(true);
    pages.add(first);
    show(first);
    String asked = getIntent().getDataString();
    go(asked != null ? asked : "https://accounts.google.com/");
  }

  @Override
  protected void onNewIntent(android.content.Intent intent) {
    super.onNewIntent(intent);
    if (intent.getDataString() != null) go(intent.getDataString());
  }

  private Button button(String label, View.OnClickListener tap) {
    Button b = new Button(this);
    b.setText(label);
    b.setAllCaps(false);
    b.setOnClickListener(tap);
    return b;
  }

  private Page top() { return pages.get(pages.size() - 1); }

  private void show(Page p) {
    view.releaseSession();
    view.setSession(p.session);
    p.session.setActive(true);
    p.session.setFocused(true);
    address.setText(p.url);
  }

  private void go(String text) {
    String t = text.trim();
    if (t.isEmpty()) return;
    ((InputMethodManager) getSystemService(Context.INPUT_METHOD_SERVICE)).hideSoftInputFromWindow(address.getWindowToken(), 0);
    address.clearFocus();
    if (!t.matches("(?i)^https?://.*")) {
      try {
        t = t.contains(".") && !t.contains(" ") ? "https://" + t : "https://duckduckgo.com/?q=" + URLEncoder.encode(t, "UTF-8");
      } catch (java.io.UnsupportedEncodingException e) { return; }
    }
    top().session.loadUri(t);
  }

  private void close(Page p) {
    int at = pages.indexOf(p);
    if (at <= 0) return;
    pages.remove(at);
    if (at == pages.size()) show(top());
    p.session.close();
  }

  /** open: false for a window a page asked for, which GeckoView opens itself. */
  private Page page(boolean open) {
    Page p = new Page();
    GeckoSession s = p.session = new GeckoSession();
    s.setNavigationDelegate(new GeckoSession.NavigationDelegate() {
      @Override public void onLocationChange(GeckoSession x, String url, List<GeckoSession.PermissionDelegate.ContentPermission> perms, Boolean gesture) {
        p.url = url == null || url.startsWith("about:") ? "" : url;
        if (p == top() && !address.hasFocus()) address.setText(p.url);
      }
      @Override public void onCanGoBack(GeckoSession x, boolean can) { p.canGoBack = can; }
      @Override public GeckoResult<GeckoSession> onNewSession(GeckoSession x, String uri) {
        Page child = page(false);
        pages.add(child);
        view.post(() -> { if (pages.contains(child)) show(child); });
        return GeckoResult.fromValue(child.session);
      }
      @Override public GeckoResult<String> onLoadError(GeckoSession x, String uri, WebRequestError e) {
        status.setText("Couldn't load the page (error " + e.code + ").");
        return null;
      }
    });
    s.setProgressDelegate(new GeckoSession.ProgressDelegate() {
      @Override public void onPageStart(GeckoSession x, String url) { status.setText("Loading…"); }
      @Override public void onPageStop(GeckoSession x, boolean ok) { if (ok) status.setText("Ready. Engine " + org.mozilla.geckoview.BuildConfig.MOZILLA_VERSION); }
    });
    s.setContentDelegate(new GeckoSession.ContentDelegate() {
      @Override public void onCloseRequest(GeckoSession x) { close(p); }
      @Override public void onCrash(GeckoSession x) { again(p); }
      @Override public void onKill(GeckoSession x) { again(p); }
    });
    s.setPromptDelegate(new GeckoSession.PromptDelegate() {
      @Override public GeckoResult<PromptResponse> onAlertPrompt(GeckoSession x, AlertPrompt prompt) {
        GeckoResult<PromptResponse> r = new GeckoResult<>();
        new AlertDialog.Builder(MainActivity.this).setMessage(prompt.message).setPositiveButton("OK", null)
          .setOnDismissListener(d -> r.complete(prompt.dismiss())).show();
        return r;
      }
      // Asked only for windows opened without a tap: refuse those.
      @Override public GeckoResult<PromptResponse> onPopupPrompt(GeckoSession x, PopupPrompt prompt) {
        return GeckoResult.fromValue(prompt.confirm(AllowOrDeny.DENY));
      }
    });
    if (open) s.open(runtime);
    return p;
  }

  /** The page's process was closed by Android: start it again where it was. */
  private void again(Page p) {
    if (!p.session.isOpen()) p.session.open(runtime);
    if (!p.url.isEmpty()) p.session.loadUri(p.url);
  }

  @Override
  public void onBackPressed() {
    Page p = top();
    if (p.canGoBack) p.session.goBack();
    else if (pages.size() > 1) close(p);
    else moveTaskToBack(true);
  }

  @Override
  protected void onDestroy() {
    super.onDestroy();
    view.releaseSession();
    for (Page p : pages) p.session.close();
  }
}
