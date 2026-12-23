// The Android edits to react-native-webview (plugins/with-shields.js), applied
// to a temp copy of the real installed package.
import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
const mobile = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const { patchWebView } = require('../plugins/with-shields.js')
const real = path.dirname(require.resolve('react-native-webview/package.json'))
const temps = []
after(() => temps.forEach((d) => fs.rmSync(d, { recursive: true, force: true })))

function copy() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'bit-shields-'))
  temps.push(root)
  const pkg = path.join(root, 'node_modules/react-native-webview')
  fs.mkdirSync(pkg, { recursive: true })
  fs.copyFileSync(path.join(real, 'package.json'), path.join(pkg, 'package.json'))
  fs.cpSync(path.join(real, 'android/src'), path.join(pkg, 'android/src'), { recursive: true })
  return { root, src: path.join(pkg, 'android/src') }
}
const MAIN = 'main/java/com/reactnativecommunity/webview/'
const snapshot = (dir) => Object.fromEntries(fs.readdirSync(dir, { recursive: true }).filter((f) => fs.statSync(path.join(dir, f)).isFile()).map((f) => [f, fs.readFileSync(path.join(dir, f), 'utf8')]))

const { root, src } = copy()
patchWebView(root)
const read = (f) => fs.readFileSync(path.join(src, f), 'utf8')

test('patching twice changes nothing the second time', () => {
  const once = snapshot(src)
  patchWebView(root)
  assert.deepEqual(snapshot(src), once)
})

test('navigation events say which frame and whether there was a tap', () => {
  const client = read(MAIN + 'RNCWebViewClient.java')
  assert.equal(client.split('putBoolean("isTopFrame", bitTopFrame)').length, 3, 'sync and event paths')
  assert.equal(client.split('putBoolean("hasGesture", bitGesture)').length, 3, 'sync and event paths')
  assert.match(client, /bitTopFrame = request\.isForMainFrame\(\);\s+bitGesture = request\.hasGesture\(\);/)
  assert.match(read(MAIN + 'events/TopShouldStartLoadWithRequestEvent.kt'), /if \(!mData\.hasKey\("isTopFrame"\)\) mData\.putBoolean/)
})

test('messages say which frame and origin they came from', () => {
  const view = read(MAIN + 'RNCWebView.java')
  assert.match(view, /onMessage\(message\.getData\(\), sourceOrigin\.toString\(\), isMainFrame, sourceOrigin\.toString\(\)\)/)
  assert.match(view, /onMessage\(message, sourceUrl, true, BitShieldsHook\.originOf\(sourceUrl\)\)/)
  assert.equal(view.split('putBoolean("isMainFrame", isMainFrame)').length, 3)
  assert.equal(view.split('putString("sourceOrigin", sourceOrigin)').length, 3)
})

test("the selection menu keeps Android's own items", () => {
  const view = read(MAIN + 'RNCWebView.java')
  assert.match(view, /menuCustomItems == null \|\| menuCustomItems\.isEmpty\(\)/)
  assert.match(view, /callback\.onCreateActionMode\(mode, menu\)/)
  assert.match(view, /item\.getGroupId\(\) != BIT_MENU_GROUP\) return callback\.onActionItemClicked\(mode, item\)/)
  assert.equal(view.split('ActionMode startActionMode(').length, 2)
})

test('private tabs are private before anything else touches the WebView', () => {
  const view = read(MAIN + 'RNCWebView.java')
  assert.ok(view.indexOf('if (BitShieldsHook.nextIsPrivate) bitMakePrivate();') < view.indexOf('BitShieldsHook.created(this);'))
  for (const m of ['super.loadUrl(url)', 'super.loadUrl(url, headers)', 'super.postUrl(', 'super.loadDataWithBaseURL(baseUrl']) assert.ok(view.includes(`if (!bitRefuse()) ${m}`), m)
  assert.match(read('newarch/com/reactnativecommunity/webview/RNCWebViewManager.java'), /nextIsPrivate = initialProps != null && initialProps\.hasKey\("incognito"\) && initialProps\.getBoolean\("incognito", false\)/)
  const impl = read(MAIN + 'RNCWebViewManagerImpl.kt')
  assert.match(impl, /view\.bitMakePrivate\(\)/)
  assert.ok(!impl.includes('removeAllCookies'), 'never wipes the shared cookies')
  assert.ok(!impl.includes('getCookie(baseUrl)'), "downloads use the tab's own cookies")
})

test('pop-ups, permissions, sign-in and files go through the app', () => {
  const chrome = read(MAIN + 'RNCWebChromeClient.java')
  assert.match(chrome, /BitShieldsHook\.createWindow\(view, this, isDialog, isUserGesture, resultMsg\)/)
  assert.match(chrome, /if \(BitShieldsHook\.permission\(this\.mWebView, request\)\) return;/)
  assert.match(chrome, /if \(BitShieldsHook\.location\(this\.mWebView, origin, callback\)\) return;/)
  assert.match(read(MAIN + 'RNCWebViewClient.java'), /if \(BitShieldsHook\.httpAuth\(view, handler, host\)\) return;/)
  const files = read(MAIN + 'RNCWebViewModuleImpl.java')
  assert.match(files, /requestPermissions\(new String\[\]\{Manifest\.permission\.CAMERA\}, BIT_CAMERA_REQUEST/)
  assert.match(files, /callback\.onReceiveValue\(null\)/)
})

test('tabs are restored before their first load, and saved before they go', () => {
  const impl = read(MAIN + 'RNCWebViewManagerImpl.kt')
  assert.match(impl, /if \(!BitShieldsHook\.restoreTab\(viewWrapper\.webView, bitUri\)\) loadSource\(viewWrapper, source\)/)
  assert.match(impl, /return RNCWebView\(BitShieldsHook\.tabContext\(context\)\)/)
  assert.match(impl, /BitShieldsHook\.setDark\(view, enabled\)/)
  assert.ok(!impl.includes('FORCE_DARK'))
  const view = read(MAIN + 'RNCWebView.java')
  assert.match(view, /void cleanupCallbacksAndDestroy\(\) \{\s+\/\/[^\n]+\s+BitShieldsHook\.closing\(this\);/)
  const client = read(MAIN + 'RNCWebViewClient.java')
  assert.match(client, /BitShieldsHook\.pageFinished\(webView\);/)
  assert.match(client, /BitShieldsHook\.rendererGone\(webView\);/)
})

test('the widget: every name BitWidget looks up is written, and the manifest entry is added once', () => {
  const { writeWidget, addReceiver } = require('../plugins/with-widget.js')
  const res = fs.mkdtempSync(path.join(os.tmpdir(), 'bit-widget-'))
  temps.push(res)
  writeWidget(mobile, res)
  const layout = fs.readFileSync(path.join(res, 'layout/bit_widget.xml'), 'utf8')
  const kt = fs.readFileSync(path.join(mobile, 'modules/bit-shields/android/src/main/java/expo/modules/bitshields/BitWidget.kt'), 'utf8')
  const ids = [...kt.matchAll(/button\(context, views, "(\w+)"/g)].map((m) => m[1])
  assert.equal(ids.length, 3)
  for (const id of ids) assert.ok(layout.includes(`@+id/${id}"`), id)
  for (const [, name] of layout.matchAll(/@drawable\/(\w+)/g)) assert.ok(fs.existsSync(path.join(res, `drawable/${name}.xml`)) || fs.existsSync(path.join(res, `drawable-xxhdpi/${name}.png`)), name)
  const manifest = { application: [{}] }
  addReceiver(manifest)
  addReceiver(manifest)
  assert.equal(manifest.application[0].receiver.length, 1)
})

test('every method the hook looks up exists in BitShields.kt', () => {
  const hook = read(MAIN + 'BitShieldsHook.java')
  const kt = fs.readFileSync(path.join(mobile, 'modules/bit-shields/android/src/main/java/expo/modules/bitshields/BitShields.kt'), 'utf8')
  const names = [...hook.matchAll(/= find\("(\w+)"((?:, [\w.]+\.class)+)\)/g)]
  assert.ok(names.length >= 12)
  for (const [, name, types] of names) {
    const m = kt.match(new RegExp(`@JvmStatic\\s+fun ${name}\\(([^)]*)\\)`))
    assert.ok(m, name)
    assert.equal(m[1].split(',').length, types.split(',').length - 1, `${name} parameters`)
  }
})

test('every event the module sends is registered', () => {
  const kt = fs.readFileSync(path.join(mobile, 'modules/bit-shields/android/src/main/java/expo/modules/bitshields/BitShieldsModule.kt'), 'utf8')
  const events = kt.match(/Events\(([^)]*)\)/)[1]
  for (const [, name] of kt.matchAll(/sendEvent\("(\w+)"/g)) assert.ok(events.includes(`"${name}"`), name)
  for (const f of ['clearPrivateData', 'privateProfileSupported', 'cookieFor', 'setSitePermissions', 'nativePermissions', 'openAppLink', 'dial', 'forgetSite', 'forgetTab', 'keepTabs', 'clearTabs', 'darkSitesSupported', 'isWidgetKey', 'publishDownload', 'unpublishDownload', 'downloadNotesAllowed', 'downloadNote', 'clearDownloadNote', 'clearRunningDownloadNotes']) assert.ok(kt.includes(`Function("${f}")`), f)
})

test('a moved spot or an older patch stops prebuild and leaves every file alone', () => {
  for (const [file, change, message] of [
    ['RNCWebViewClient.java', (s) => s.replace('final String url = request.getUrl().toString();', 'final String url = "" + request.getUrl();'), /couldn't find the spot/],
    ['RNCWebChromeClient.java', (s) => `${s}\n// Bit Shields (plugins/with-shields.js)\n`, /another version/],
  ]) {
    const other = copy()
    const f = path.join(other.src, MAIN + file)
    fs.writeFileSync(f, change(fs.readFileSync(f, 'utf8').replace(/^\/\/ Patched by.*\n/, '')))
    const before = snapshot(other.src)
    assert.throws(() => patchWebView(other.root), message)
    assert.deepEqual(snapshot(other.src), before)
  }
})
