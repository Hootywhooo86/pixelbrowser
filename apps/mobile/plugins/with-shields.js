// Expo config plugin: connects react-native-webview's Android side to the app's
// own native module (modules/bit-shields).
//
// react-native-webview has no hooks for what a browser needs (blocking
// sub-resource requests, per-site permissions, private tabs with their own
// cookies, sign-in pop-ups…), so at prebuild this edits its Android source (in
// node_modules) to call BitShieldsHook in the right places.
// BitShieldsHook reaches modules/bit-shields by reflection, so the webview
// library doesn't need a build dependency on it.
//
// Each patched file starts with a line naming the exact set of edits, so running
// prebuild again changes nothing. If a react-native-webview update moves a spot,
// or the file was patched by an older version of this plugin, prebuild fails
// with a clear message instead of shipping a browser that's missing something.

const fs = require('fs')
const path = require('path')
const crypto = require('crypto')
const { withDangerousMod } = require('expo/config-plugins')

const MARK = '// Bit Shields (plugins/with-shields.js)'

const HOOK = `package com.reactnativecommunity.webview;

${MARK}
// Forwards to expo.modules.bitshields.BitShields if the app includes it. When
// something goes wrong there, every call here falls back to the careful answer.

import android.content.Context;
import android.net.Uri;
import android.os.Message;
import android.util.Log;
import android.webkit.GeolocationPermissions;
import android.webkit.HttpAuthHandler;
import android.webkit.PermissionRequest;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import com.facebook.react.uimanager.ThemedReactContext;
import java.lang.reflect.Method;

final class BitShieldsHook {
  private static boolean looked = false;
  private static Class<?> target;
  private static Method created, pageStarted, intercept, download, createWindow, makePrivate, cookieFor, httpAuth, permission, permissionCanceled, location, locationCanceled, tabContext, setDark, restoreTab, pageFinished, rendererGone, closing;

  /** Set (on the main thread) while a private tab's WebView is being made: see RNCWebViewManager. */
  static boolean nextIsPrivate = false;

  private static Method find(String name, Class<?>... types) {
    try {
      return target.getMethod(name, types);
    } catch (Throwable e) {
      Log.e("BitShields", "missing " + name, e);
      return null;
    }
  }

  private static synchronized void lookUp() {
    if (looked) return;
    looked = true;
    try { target = Class.forName("expo.modules.bitshields.BitShields"); } catch (Throwable ignored) { return; }
    created = find("onWebViewCreated", WebView.class);
    pageStarted = find("onPageStarted", WebView.class, String.class);
    intercept = find("intercept", WebView.class, WebResourceRequest.class);
    download = find("onDownload", WebView.class, String.class, String.class, String.class, String.class, long.class);
    createWindow = find("onCreateWindow", WebView.class, WebChromeClient.class, boolean.class, boolean.class, Message.class);
    makePrivate = find("makePrivate", WebView.class);
    cookieFor = find("cookieFor", WebView.class, String.class);
    httpAuth = find("onHttpAuth", WebView.class, HttpAuthHandler.class, String.class);
    permission = find("onPermissionRequest", WebView.class, PermissionRequest.class);
    permissionCanceled = find("onPermissionCanceled", PermissionRequest.class);
    location = find("onLocationRequest", WebView.class, String.class, GeolocationPermissions.Callback.class);
    locationCanceled = find("onLocationCanceled", WebView.class);
    tabContext = find("tabContext", Context.class);
    setDark = find("setDark", WebView.class, boolean.class);
    restoreTab = find("restoreTab", WebView.class, String.class);
    pageFinished = find("onPageFinished", WebView.class);
    rendererGone = find("onRendererGone", WebView.class);
    closing = find("onClosing", WebView.class);
  }

  static void created(WebView view) {
    lookUp();
    if (created == null) return;
    try { created.invoke(null, view); } catch (Throwable ignored) {}
  }

  /** The same screen, with a theme that can be switched to dark for this tab. */
  static ThemedReactContext tabContext(ThemedReactContext context) {
    lookUp();
    if (tabContext == null) return context;
    try { return new ThemedReactContext(context.getReactApplicationContext(), (Context) tabContext.invoke(null, context), context.getModuleName(), context.getSurfaceId()); } catch (Throwable e) { return context; }
  }

  static void setDark(WebView view, boolean on) {
    lookUp();
    if (setDark == null) return;
    try { setDark.invoke(null, view, on); } catch (Throwable ignored) {}
  }

  /** True: the tab's history is back, so its first address must not be loaded again. */
  static boolean restoreTab(WebView view, String url) {
    lookUp();
    if (restoreTab == null || url == null) return false;
    try { return Boolean.TRUE.equals(restoreTab.invoke(null, view, url)); } catch (Throwable ignored) { return false; }
  }

  static void pageFinished(WebView view) { tell(pageFinished, view); }

  static void rendererGone(WebView view) { tell(rendererGone, view); }

  static void closing(WebView view) { tell(closing, view); }

  private static void tell(Method method, WebView view) {
    if (method == null || view == null) return;
    try { method.invoke(null, view); } catch (Throwable ignored) {}
  }

  static void pageStarted(WebView view, String url) {
    lookUp();
    if (pageStarted == null) return;
    try { pageStarted.invoke(null, view, url); } catch (Throwable ignored) {}
  }

  /** 0: not handled. 1: opened or taken care of. 2: refused, there is no new window. */
  static int createWindow(WebView view, WebChromeClient chrome, boolean isDialog, boolean isUserGesture, Message resultMsg) {
    lookUp();
    if (createWindow == null) return 0;
    try { return (Integer) createWindow.invoke(null, view, chrome, isDialog, isUserGesture, resultMsg); } catch (Throwable e) { return 2; }
  }

  /** True when the app took the download (it opens PDFs in its own viewer). */
  static boolean download(WebView view, String url, String userAgent, String contentDisposition, String mimetype, long contentLength) {
    lookUp();
    if (download == null) return false;
    try { return Boolean.TRUE.equals(download.invoke(null, view, url, userAgent, contentDisposition, mimetype, contentLength)); } catch (Throwable ignored) { return false; }
  }

  static WebResourceResponse intercept(WebView view, WebResourceRequest request) {
    lookUp();
    if (intercept == null) return null;
    try { return (WebResourceResponse) intercept.invoke(null, view, request); } catch (Throwable ignored) { return null; }
  }

  /** False: this tab couldn't be made private, so it must not load anything. */
  static boolean makePrivate(WebView view) {
    lookUp();
    if (makePrivate == null) return false;
    try { return Boolean.TRUE.equals(makePrivate.invoke(null, view)); } catch (Throwable ignored) { return false; }
  }

  /** The Cookie header for this address from this tab's own cookies. */
  static String cookieFor(WebView view, String url) {
    lookUp();
    if (cookieFor == null) return "";
    try { return (String) cookieFor.invoke(null, view, url); } catch (Throwable ignored) { return ""; }
  }

  /** Asks for a username and password. False: not handled. */
  static boolean httpAuth(WebView view, HttpAuthHandler handler, String host) {
    lookUp();
    if (httpAuth == null) return false;
    try { httpAuth.invoke(null, view, handler, host); } catch (Throwable e) { handler.cancel(); }
    return true;
  }

  /** Camera and microphone. False: not handled. */
  static boolean permission(WebView view, PermissionRequest request) {
    lookUp();
    if (permission == null) return false;
    try { return Boolean.TRUE.equals(permission.invoke(null, view, request)); } catch (Throwable e) {
      try { request.deny(); } catch (Throwable ignored) {}
      return true;
    }
  }

  static void permissionCanceled(PermissionRequest request) {
    lookUp();
    if (permissionCanceled == null) return;
    try { permissionCanceled.invoke(null, request); } catch (Throwable ignored) {}
  }

  /** Location. False: not handled. */
  static boolean location(WebView view, String origin, GeolocationPermissions.Callback callback) {
    lookUp();
    if (location == null) return false;
    try { location.invoke(null, view, origin, callback); } catch (Throwable e) {
      try { callback.invoke(origin, false, false); } catch (Throwable ignored) {}
    }
    return true;
  }

  static void locationCanceled(WebView view) {
    lookUp();
    if (locationCanceled == null) return;
    try { locationCanceled.invoke(null, view); } catch (Throwable ignored) {}
  }

  /** "https://example.com" for a page address, "" when it has none. */
  static String originOf(String url) {
    if (url == null) return "";
    try {
      Uri uri = Uri.parse(url);
      if (uri.getScheme() == null || uri.getHost() == null) return "";
      return uri.getScheme() + "://" + uri.getHost() + (uri.getPort() == -1 ? "" : ":" + uri.getPort());
    } catch (Throwable e) { return ""; }
  }

  static boolean isWeb(String url) {
    String u = url == null ? "" : url.toLowerCase(java.util.Locale.ROOT);
    return u.startsWith("http://") || u.startsWith("https://") || u.startsWith("about:") || u.startsWith("data:") || u.startsWith("blob:");
  }
}
`

// A file's edits: [find, replace], or [{ from, to }, replace] to swap everything
// from one text up to and including another. Each text must be there exactly once.
function patch(file, edits) {
  const name = path.basename(file)
  const fail = (why) => {
    throw new Error(`with-shields: ${why} in ${name}. react-native-webview may have changed; update plugins/with-shields.js.`)
  }
  if (!fs.existsSync(file)) fail("couldn't find the file, so nothing was patched")
  let src = fs.readFileSync(file, 'utf8')
  const id = crypto.createHash('sha256').update(JSON.stringify(edits)).digest('hex').slice(0, 16)
  const stamp = `// Patched by Bit Shields: ${id}\n`
  if (src.startsWith(stamp)) return // already patched with exactly these edits
  if (src.includes('Bit Shields') || src.includes('BitShieldsHook')) {
    throw new Error(`with-shields: ${name} was patched by another version of this plugin. Reinstall react-native-webview (delete node_modules/react-native-webview, then npm install) and prebuild again.`)
  }
  const once = (text) => {
    const at = src.indexOf(text)
    const short = text.trim().slice(0, 70)
    if (at < 0) fail(`couldn't find the spot to patch ("${short}")`)
    if (src.indexOf(text, at + 1) >= 0) fail(`found more than one spot to patch ("${short}")`)
    return at
  }
  for (const [find, replace] of edits) {
    const start = once(typeof find === 'string' ? find : find.from)
    let end = start + find.length
    if (typeof find !== 'string') {
      end = src.indexOf(find.to, start)
      if (end < 0) fail(`couldn't find the end of the spot to patch ("${find.to.trim().slice(0, 70)}")`)
      end += find.to.length
    }
    src = src.slice(0, start) + replace + src.slice(end)
  }
  return () => fs.writeFileSync(file, stamp + src)
}

const PRIVATE_FAILED = "<meta name='viewport' content='width=device-width'><body style='background:#0b0b16;color:#f4f1ff;font-family:monospace;padding:24px'><h3>This private tab couldn't be kept private</h3><p>So nothing was opened. Close this tab and open a new private tab.</p>"

const SELECTION_MENU = `    // The app's own items sit in their own group, after everything Android offers.
    private static final int BIT_MENU_GROUP = 0x626974;

    @Override
    public ActionMode startActionMode(ActionMode.Callback callback, int type) {
      if (callback == null || menuCustomItems == null || menuCustomItems.isEmpty()) {
        return super.startActionMode(callback, type);
      }
      final List<Map<String, String>> items = new java.util.ArrayList<>(menuCustomItems);

      return super.startActionMode(new ActionMode.Callback2() {
        private void addItems(Menu menu) {
          menu.removeGroup(BIT_MENU_GROUP);
          for (int i = 0; i < items.size(); i++) {
            menu.add(BIT_MENU_GROUP, i, 60000 + i, items.get(i).get("label"));
          }
        }

        @Override
        public boolean onCreateActionMode(ActionMode mode, Menu menu) {
          if (!callback.onCreateActionMode(mode, menu)) return false;
          addItems(menu);
          return true;
        }

        @Override
        public boolean onPrepareActionMode(ActionMode mode, Menu menu) {
          // Android's items are (re)built here, so ours go back after them.
          callback.onPrepareActionMode(mode, menu);
          addItems(menu);
          return true;
        }

        @Override
        public boolean onActionItemClicked(ActionMode mode, MenuItem item) {
          if (item.getGroupId() != BIT_MENU_GROUP) return callback.onActionItemClicked(mode, item);
          final int index = item.getItemId();
          if (index < 0 || index >= items.size()) return true;
          final Map<String, String> chosen = items.get(index);
          RNCWebView.this.evaluateJavascript(
            "(function(){return {selection: window.getSelection().toString()} })()",
            new ValueCallback<String>() {
              @Override
              public void onReceiveValue(String selectionJson) {
                WritableMap wMap = Arguments.createMap();
                wMap.putString("label", chosen.get("label"));
                wMap.putString("key", chosen.get("key"));
                String selectionText = "";
                try {
                  selectionText = new JSONObject(selectionJson).getString("selection");
                } catch (JSONException ignored) {}
                wMap.putString("selectedText", selectionText);
                dispatchEvent(RNCWebView.this, new TopCustomMenuSelectionEvent(RNCWebViewWrapper.getReactTagFromWebView(RNCWebView.this), wMap));
                mode.finish();
              }
            }
          );
          return true;
        }

        @Override
        public void onDestroyActionMode(ActionMode mode) {
          callback.onDestroyActionMode(mode);
        }

        @Override
        public void onGetContentRect(ActionMode mode, View view, Rect outRect) {
          if (callback instanceof ActionMode.Callback2) {
            ((ActionMode.Callback2) callback).onGetContentRect(mode, view, outRect);
          } else {
            super.onGetContentRect(mode, view, outRect);
          }
        }
      }, type);
    }
`

const RNC_WEB_VIEW = [
  [
    'progressChangedFilter = new ProgressChangedFilter();\n    }',
    `progressChangedFilter = new ProgressChangedFilter();
        ${MARK}
        // Private first: WebView only takes another profile before anything else has used it.
        if (BitShieldsHook.nextIsPrivate) bitMakePrivate();
        BitShieldsHook.created(this);
    }

    private boolean bitRefused = false;

    /** Gives this tab its own cookies. If that fails, it never loads anything. */
    void bitMakePrivate() {
        bitRefused = !BitShieldsHook.makePrivate(this);
    }

    private boolean bitRefuse() {
        if (bitRefused) super.loadDataWithBaseURL(null, "${PRIVATE_FAILED}", "text/html", "UTF-8", null);
        return bitRefused;
    }

    @Override
    public void loadUrl(@NonNull String url) {
        if (!bitRefuse()) super.loadUrl(url);
    }

    @Override
    public void loadUrl(@NonNull String url, @NonNull Map<String, String> headers) {
        if (!bitRefuse()) super.loadUrl(url, headers);
    }

    @Override
    public void postUrl(@NonNull String url, @NonNull byte[] postData) {
        if (!bitRefuse()) super.postUrl(url, postData);
    }

    @Override
    public void loadDataWithBaseURL(@Nullable String baseUrl, @NonNull String data, @Nullable String mimeType, @Nullable String encoding, @Nullable String historyUrl) {
        if (!bitRefuse()) super.loadDataWithBaseURL(baseUrl, data, mimeType, encoding, historyUrl);
    }`,
  ],
  [
    '    protected void cleanupCallbacksAndDestroy() {\n',
    '    protected void cleanupCallbacksAndDestroy() {\n        // Last chance to remember where this tab was.\n        BitShieldsHook.closing(this);\n',
  ],
  [{ from: '    @Override\n    public ActionMode startActionMode(ActionMode.Callback callback, int type) {\n', to: '\n      }, type);\n    }\n' }, SELECTION_MENU],
  [
    '                RNCWebView.this.onMessage(message.getData(), sourceOrigin.toString());',
    `                // getData() throws for anything but text, and any page can send that.
                if (message.getType() != WebMessageCompat.TYPE_STRING) return;
                RNCWebView.this.onMessage(message.getData(), sourceOrigin.toString(), isMainFrame, sourceOrigin.toString());`,
  ],
  [
    '    public void onMessage(String message, String sourceUrl) {\n',
    `    public void onMessage(String message, String sourceUrl) {
        // The old JavaScript interface can't tell which frame is talking.
        onMessage(message, sourceUrl, true, BitShieldsHook.originOf(sourceUrl));
    }

    public void onMessage(String message, String sourceUrl, boolean isMainFrame, String sourceOrigin) {
`,
  ],
  ['                    data.putString("data", message);\n', '                    data.putString("data", message);\n                    data.putBoolean("isMainFrame", isMainFrame);\n                    data.putString("sourceOrigin", sourceOrigin);\n'],
  ['            eventData.putString("data", message);\n', '            eventData.putString("data", message);\n            eventData.putBoolean("isMainFrame", isMainFrame);\n            eventData.putString("sourceOrigin", sourceOrigin);\n'],
]

// react-native-webview's incognito mode calls CookieManager.removeAllCookies(),
// which on Android wipes EVERY site's cookies app-wide, signing you out of
// everything whenever a private tab opens. Give private tabs their own cookie
// jar (a WebView profile) instead, and never touch the shared one.
const MANAGER_IMPL = [
  ['        return RNCWebView(context)\n', '        return RNCWebView(BitShieldsHook.tabContext(context))\n'],
  [
    '            loadSource(viewWrapper, source)\n',
    `            // A tab that was here before gets its history back instead (nativeID says which tab).
            val bitUri = if (source.hasKey("uri")) source.getString("uri") else null
            if (!BitShieldsHook.restoreTab(viewWrapper.webView, bitUri)) loadSource(viewWrapper, source)
`,
  ],
  [
    { from: '        // Only Android 10+ support dark mode\n', to: 'DARK_STRATEGY_PREFER_WEB_THEME_OVER_USER_AGENT_DARKENING\n                )\n            }\n        }\n' },
    '        // Android ignores the setting this used to change (since targetSdk 33).\n        BitShieldsHook.setDark(view, enabled)\n',
  ],
  [
    '        // Remove all previous cookies\n        CookieManager.getInstance().removeAllCookies(null);',
    `        ${MARK}
        // Never wipe the shared cookies (that signs you out everywhere). Private
        // tabs get their own cookie jar where this phone's WebView supports it;
        // normally that already happened when the view was made.
        view.bitMakePrivate()`,
  ],
  ['        view.clearCache(true);\n', '        // (clearCache(true) would empty the cache every tab shares.)\n'],
  [
    '        webView.setDownloadListener(DownloadListener { url, userAgent, contentDisposition, mimetype, contentLength ->\n',
    `        webView.setDownloadListener(DownloadListener { url, userAgent, contentDisposition, mimetype, contentLength ->\n            if (BitShieldsHook.download(webView, url, userAgent, contentDisposition, mimetype, contentLength)) return@DownloadListener\n`,
  ],
  [
    '                val cookie = CookieManager.getInstance().getCookie(baseUrl)\n                request.addRequestHeader("Cookie", cookie)',
    '                val cookie = BitShieldsHook.cookieFor(webView, url)\n                if (cookie.isNotEmpty()) request.addRequestHeader("Cookie", cookie)',
  ],
]

const MANAGER = [
  [
    '    @NonNull\n    @Override\n    protected RNCWebViewWrapper createViewInstance(@NonNull ThemedReactContext context) {\n',
    `    ${MARK}
    // A private tab has to be private from the start: see RNCWebView's constructor.
    // hasKey first: getBoolean crashes when a WebView (the PDF viewer) has no such prop.
    @NonNull
    @Override
    protected RNCWebViewWrapper createViewInstance(int reactTag, @NonNull ThemedReactContext context, @Nullable com.facebook.react.uimanager.ReactStylesDiffMap initialProps, @Nullable com.facebook.react.uimanager.StateWrapper stateWrapper) {
        BitShieldsHook.nextIsPrivate = initialProps != null && initialProps.hasKey("incognito") && initialProps.getBoolean("incognito", false);
        try {
            return super.createViewInstance(reactTag, context, initialProps, stateWrapper);
        } finally {
            BitShieldsHook.nextIsPrivate = false;
        }
    }

    @NonNull
    @Override
    protected RNCWebViewWrapper createViewInstance(@NonNull ThemedReactContext context) {
`,
  ],
]

const CHROME_CLIENT = [
  [
    '    public boolean onCreateWindow(WebView view, boolean isDialog, boolean isUserGesture, Message resultMsg) {\n',
    `    public boolean onCreateWindow(WebView view, boolean isDialog, boolean isUserGesture, Message resultMsg) {
        ${MARK}
        final int bitWindow = BitShieldsHook.createWindow(view, this, isDialog, isUserGesture, resultMsg);
        if (bitWindow != 0) return bitWindow == 1;
`,
  ],
  [
    '    @Override\n    public void onPermissionRequest(final PermissionRequest request) {\n',
    `    @Override
    public void onPermissionRequestCanceled(PermissionRequest request) {
        BitShieldsHook.permissionCanceled(request);
    }

    @Override
    public void onGeolocationPermissionsHidePrompt() {
        BitShieldsHook.locationCanceled(this.mWebView);
    }

    @Override
    public void onPermissionRequest(final PermissionRequest request) {
        if (BitShieldsHook.permission(this.mWebView, request)) return;
        // Below, asking Android needs a screen to ask on.
        if (this.mWebView.getThemedReactContext().getCurrentActivity() == null) {
            request.deny();
            return;
        }
`,
  ],
  [
    '    public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback callback) {\n',
    '    public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback callback) {\n        if (BitShieldsHook.location(this.mWebView, origin, callback)) return;\n',
  ],
]

const CLIENT = [
  ['        super.onPageFinished(webView, url);\n', '        super.onPageFinished(webView, url);\n        BitShieldsHook.pageFinished(webView);\n'],
  ['        super.onRenderProcessGone(webView, detail);\n', '        super.onRenderProcessGone(webView, detail);\n        BitShieldsHook.rendererGone(webView);\n'],
  [
    'super.onPageStarted(webView, url, favicon);',
    `super.onPageStarted(webView, url, favicon);\n      ${MARK}\n      BitShieldsHook.pageStarted(webView, url);`,
  ],
  [
    '    @Override\n    public boolean shouldOverrideUrlLoading(WebView view, String url) {\n',
    `    @Override
    public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
        WebResourceResponse blocked = BitShieldsHook.intercept(view, request);
        return blocked != null ? blocked : super.shouldInterceptRequest(view, request);
    }

    // About the address being asked for (main thread only).
    private boolean bitTopFrame = true;
    private boolean bitGesture = false;

    @Override
    public boolean shouldOverrideUrlLoading(WebView view, String url) {
`,
  ],
  [
    '            event.putDouble("lockIdentifier", lockIdentifier);\n',
    '            event.putDouble("lockIdentifier", lockIdentifier);\n            event.putBoolean("isTopFrame", bitTopFrame);\n            event.putBoolean("hasGesture", bitGesture);\n',
  ],
  [
    '                            RNCWebViewModuleImpl.shouldOverrideUrlLoadingLock.removeLock(lockIdentifier);\n                            return false;\n                        }\n                        lockObject.wait',
    `                            RNCWebViewModuleImpl.shouldOverrideUrlLoadingLock.removeLock(lockIdentifier);
                            // The app still gets the event and acts on tel:, mailto: and so on;
                            // letting WebView load those would only show an error page.
                            return !BitShieldsHook.isWeb(url);
                        }
                        lockObject.wait`,
  ],
  [
    '            progressChangedFilter.setWaitingForCommandLoadUrl(true);\n\n            int reactTag = RNCWebViewWrapper.getReactTagFromWebView(view);\n',
    `            // This way the app answers by loading the address in the whole tab, which is
            // wrong for a frame inside the page.
            if (!bitTopFrame && BitShieldsHook.isWeb(url)) return false;
            progressChangedFilter.setWaitingForCommandLoadUrl(true);

            final WritableMap bitEvent = createWebViewEvent(view, url);
            bitEvent.putBoolean("isTopFrame", bitTopFrame);
            bitEvent.putBoolean("hasGesture", bitGesture);
            int reactTag = RNCWebViewWrapper.getReactTagFromWebView(view);
`,
  ],
  ['                    reactTag,\n                    createWebViewEvent(view, url)));\n            return true;', '                    reactTag,\n                    bitEvent));\n            return true;'],
  [
    '        final String url = request.getUrl().toString();\n        return this.shouldOverrideUrlLoading(view, url);\n',
    `        final String url = request.getUrl().toString();
        bitTopFrame = request.isForMainFrame();
        bitGesture = request.hasGesture();
        try {
            return this.shouldOverrideUrlLoading(view, url);
        } finally {
            bitTopFrame = true;
            bitGesture = false;
        }
`,
  ],
  [
    '            handler.proceed(basicAuthCredential.username, basicAuthCredential.password);\n            return;\n        }\n',
    '            handler.proceed(basicAuthCredential.username, basicAuthCredential.password);\n            return;\n        }\n        if (BitShieldsHook.httpAuth(view, handler, host)) return;\n',
  ],
]

const SHOULD_START_EVENT = [
  [
    '    // Android does not raise shouldOverrideUrlLoading for inner frames\n    mData.putBoolean("isTopFrame", true)',
    `    ${MARK}\n    // Android does ask about inner frames, for anything but web addresses.\n    if (!mData.hasKey("isTopFrame")) mData.putBoolean("isTopFrame", true)`,
  ],
]

// File chooser: ask for the camera first when it's wanted, and answer the page
// every time (a page that never hears back can't open the chooser again).
const MODULE_IMPL = [
  [
    '        if (mFilePathCallback == null && mFilePathCallbackLegacy == null) {\n            return;\n        }\n',
    `        if (mFilePathCallback == null && mFilePathCallbackLegacy == null) {
            return;
        }
        ${MARK}
        // Some other screen's result: the page is still waiting for ours.
        if (requestCode != PICKER && requestCode != PICKER_LEGACY) {
            return;
        }
`,
  ],
  [
    '    public boolean startPhotoPickerIntent(final String[] acceptTypes, final boolean allowMultiple, final ValueCallback<Uri[]> callback, final boolean isCaptureEnabled) {\n        mFilePathCallback = callback;\n        Activity activity = mContext.getCurrentActivity();\n',
    `    private static final int BIT_CAMERA_REQUEST = 0x4269;

    /** Tells the page "no file", once. */
    private void bitNoFile() {
        final ValueCallback<Uri[]> callback = mFilePathCallback;
        mFilePathCallback = null;
        if (callback != null) {
            try { callback.onReceiveValue(null); } catch (Throwable e) { Log.w("RNCWebViewModule", "couldn't answer the page", e); }
        }
    }

    public boolean startPhotoPickerIntent(final String[] acceptTypes, final boolean allowMultiple, final ValueCallback<Uri[]> callback, final boolean isCaptureEnabled) {
        bitNoFile(); // an earlier page that never got its answer
        mFilePathCallback = callback;
        final Activity activity = mContext.getCurrentActivity();
        if (activity == null) {
            bitNoFile();
            return true;
        }
        try {
            final boolean wantsCamera = isCaptureEnabled || acceptsImages(acceptTypes) || acceptsVideo(acceptTypes);
            if (wantsCamera && needsCameraPermission() && activity instanceof PermissionAwareActivity) {
                ((PermissionAwareActivity) activity).requestPermissions(new String[]{Manifest.permission.CAMERA}, BIT_CAMERA_REQUEST, (requestCode, permissions, grantResults) -> {
                    if (requestCode != BIT_CAMERA_REQUEST) return false;
                    // With or without the camera, files can still be picked. (Not if another page asked since.)
                    if (mFilePathCallback == callback) bitOpenChooser(acceptTypes, allowMultiple, callback, isCaptureEnabled);
                    return true;
                });
            } else {
                bitOpenChooser(acceptTypes, allowMultiple, callback, isCaptureEnabled);
            }
        } catch (Throwable e) {
            Log.w("RNCWebViewModule", "couldn't open the file chooser", e);
            bitNoFile();
        }
        return true;
    }

    private void bitOpenChooser(final String[] acceptTypes, final boolean allowMultiple, final ValueCallback<Uri[]> callback, final boolean isCaptureEnabled) {
        try {
            startChooser(acceptTypes, allowMultiple, callback, isCaptureEnabled);
        } catch (Throwable e) {
            Log.w("RNCWebViewModule", "couldn't open the file chooser", e);
            bitNoFile();
        }
    }

    private boolean startChooser(final String[] acceptTypes, final boolean allowMultiple, final ValueCallback<Uri[]> callback, final boolean isCaptureEnabled) {
        mFilePathCallback = callback;
        Activity activity = mContext.getCurrentActivity();
        if (activity == null) {
            bitNoFile();
            return true;
        }
`,
  ],
  ['        Intent photoIntent = null;\n        if (!needsCameraPermission()) {\n', '        Intent photoIntent = null;\n        Intent bitVideoIntent = null;\n        if (!needsCameraPermission()) {\n'],
  ['                Intent videoIntent = getVideoIntent();\n                if (videoIntent != null) {\n                    extraIntents.add(videoIntent);\n                }\n', '                Intent videoIntent = getVideoIntent();\n                bitVideoIntent = videoIntent;\n                if (videoIntent != null) {\n                    extraIntents.add(videoIntent);\n                }\n'],
  [
    '        if (isCaptureEnabled) {\n            chooserIntent = photoIntent;\n        } else {\n',
    `        // Straight to the camera when the page asks for that and we may; otherwise files.
        final Intent bitCapture = photoIntent != null ? photoIntent : bitVideoIntent;
        if (isCaptureEnabled && bitCapture != null) {
            chooserIntent = bitCapture;
        } else {
`,
  ],
  [
    {
      from: '        if (chooserIntent != null) {\n            if (chooserIntent.resolveActivity(activity.getPackageManager()) != null) {\n                activity.startActivityForResult(chooserIntent, PICKER);\n',
      to: '            Log.w("RNCWebViewModule", "there is no Camera permission");\n        }\n',
    },
    `        // Not resolveActivity(): since Android 11 it can't see the camera app, even when starting it works.
        // Without one this throws, and the page is told there's no file.
        activity.startActivityForResult(chooserIntent, PICKER);
`,
  ],
]

function patchWebView(projectRoot) {
  const pkg = require.resolve('react-native-webview/package.json', { paths: [projectRoot] })
  const src = path.join(path.dirname(pkg), 'android/src')
  const dir = path.join(src, 'main/java/com/reactnativecommunity/webview')
  // Work everything out first, so a problem leaves no half-patched library.
  const writes = [
    patch(path.join(dir, 'RNCWebView.java'), RNC_WEB_VIEW),
    patch(path.join(dir, 'RNCWebViewManagerImpl.kt'), MANAGER_IMPL),
    patch(path.join(dir, 'RNCWebChromeClient.java'), CHROME_CLIENT),
    patch(path.join(dir, 'RNCWebViewClient.java'), CLIENT),
    patch(path.join(dir, 'RNCWebViewModuleImpl.java'), MODULE_IMPL),
    patch(path.join(dir, 'events/TopShouldStartLoadWithRequestEvent.kt'), SHOULD_START_EVENT),
    patch(path.join(src, 'newarch/com/reactnativecommunity/webview/RNCWebViewManager.java'), MANAGER),
  ]
  writes.forEach((write) => write && write())
  const hook = path.join(dir, 'BitShieldsHook.java')
  if (!fs.existsSync(hook) || fs.readFileSync(hook, 'utf8') !== HOOK) fs.writeFileSync(hook, HOOK)
}

module.exports = function withShields(config) {
  return withDangerousMod(config, [
    'android',
    async (cfg) => {
      patchWebView(cfg.modRequest.projectRoot)
      return cfg
    },
  ])
}
module.exports.patchWebView = patchWebView
