// Runs the real App.js in Node with the phone parts and the web view stubbed,
// and replays page events. S collects what the app did. Pages are shown by
// Firefox's engine (src/GeckoWebView.js) unless BIT_TEST_ENGINE=webview, which
// replays react-native-webview's instead, as on iPhone.
const path = require('path')
const fs = require('fs')
const Module = require('module')

const MOBILE = path.resolve(__dirname, '../..')
const ROOT = path.resolve(MOBILE, '../..')
const babel = require('@babel/core')
const React = require('react')
global.IS_REACT_ACT_ENVIRONMENT = true

const GECKO = process.env.BIT_TEST_ENGINE !== 'webview'
const S = (global.STAT = { render: 0, native: [], sources: [], commands: [], webviews: [], injected: [], events: {}, back: null, mem: {}, alerts: [], kidsUrl: null })
const comp = (n) => {
  const Component = React.forwardRef((p, r) => React.createElement(n, p, typeof p.children === 'function' ? p.children({ pressed: false }) : p.children))
  Component.displayName = n
  return Component
}
const off = { remove() {} }
const anim = () => ({ start(f) { f?.({ finished: true }) }, stop() {}, reset() {} })
class Value {
  constructor(v) { this.v = v }
  setValue(v) { this.v = v }
  interpolate() { return 0 }
  addListener() {}
  removeAllListeners() {}
  stopAnimation() {}
}
const comps = {}
const RN = new Proxy(
  {
    __esModule: true,
    Platform: { OS: 'android', Version: 34, select: (o) => o.android ?? o.native ?? o.default },
    StyleSheet: { create: (x) => x, absoluteFillObject: {}, absoluteFill: {}, hairlineWidth: 1, flatten: (x) => Object.assign({}, ...[x].flat(9).filter(Boolean)) },
    PixelRatio: { get: () => 2.625, roundToNearestPixel: (x) => x, getFontScale: () => 1 },
    Dimensions: { get: () => ({ width: 390, height: 800 }), addEventListener: () => off },
    useWindowDimensions: () => ({ width: 390, height: 800, fontScale: 1, scale: 2.625 }),
    processColor: (c) => c,
    useColorScheme: () => 'dark',
    AppState: { currentState: 'active', addEventListener: (_e, f) => ((S.appState = f), off) },
    Linking: { getInitialURL: async () => null, addEventListener: (_e, f) => ((S.link = f), off), openURL: async (u) => void S.native.push(['open', u]) },
    Share: { share: async (x) => void S.native.push(['share', x.message]) },
    PermissionsAndroid: { request: async () => 'denied' },
    Alert: { alert: (...a) => S.alerts.push(a) },
    ToastAndroid: { show: (m) => S.native.push(['toast', m]), SHORT: 0, LONG: 1 },
    PanResponder: { create: () => ({ panHandlers: {} }) },
    Animated: { ...Object.fromEntries(['View', 'Text', 'Image', 'ScrollView'].map((n) => [n, comp('Animated' + n)])), Value, timing: anim, spring: anim, loop: () => ({ start() {}, stop() {}, reset() {} }), sequence: anim, parallel: anim, stagger: anim, delay: anim, event: () => () => {}, add: () => 0, multiply: () => 0, subtract: () => 0 },
    Easing: new Proxy({}, { get: () => () => () => 0 }),
    AccessibilityInfo: { isReduceMotionEnabled: async () => false, addEventListener: () => off },
    BackHandler: { addEventListener: (_e, f) => ((S.back = f), off), exitApp() {} },
    NativeModules: {},
    Keyboard: { addListener: () => off, dismiss() {} },
    InteractionManager: { runAfterInteractions: (f) => (f(), { cancel() {} }) },
    Modal: (p) => (p.visible === false ? null : React.createElement('Modal', null, p.children)),
    FlatList: () => React.createElement('FlatList'),
    SectionList: () => React.createElement('SectionList'),
  },
  { get: (t, k) => (k in t ? t[k] : typeof k === 'string' ? (comps[k] ??= comp(k)) : undefined) }
)

const BitShields = {
  addListener: (e, f) => ((S.events[e] = f), off),
  defaultUserAgent: () => 'Mozilla/5.0 (Linux; Android 14; wv) AppleWebKit/537.36 Version/4.0 Chrome/140 Mobile Safari/537.36',
  documentStartSupported: () => true,
  privateProfileSupported: () => true,
  nativePermissions: () => true,
  setSitePermissions: (j) => (S.permissions = JSON.parse(j)),
  clearPrivateData: async () => ((S.privateCleared = (S.privateCleared || 0) + 1), true),
  isBlocked: () => false,
  blockedOn: () => 0,
  takeTotals: () => [0, 0],
  setEnabled() {},
  darkSitesSupported: () => true,
  isWidgetKey: (k) => k === 'widget-secret',
  forgetTab: (k) => S.native.push(['forgetTab', k]),
  keepTabs: (ks) => S.native.push(['keepTabs', ks]),
  clearTabs: async () => (S.native.push(['clearTabs']), true),
  setSiteOff() {},
  load: async () => ({}),
  cookieFor: () => '',
  flushCookies() {},
  ...(GECKO && {
    answerLoad: (id, ok) => (S.answers[id] = ok),
    dropWindow: (w) => S.native.push(['dropWindow', w]),
    setPageScripts: (json) => (S.scripts = JSON.parse(json)),
    configureEngine: (textZoom, dark, autoplay, fingerprint, fingerprintOff) => (S.engine = { textZoom, dark, autoplay, fingerprint, fingerprintOff }),
    moveLoad: (from, to) => S.native.push(['move', from, to]),
    saveFile: async (id, token, url, referer, isPrivate, path) => (S.native.push(['fetch', url, path, { token, referer, isPrivate }]), { status: 200, headers: {}, size: 1 }),
    cancelFile() {},
  }),
  dial: (n) => (S.native.push(['dial', n]), true),
  openAppLink: (u) => (S.native.push(['app', u]), { opened: !/nothere/.test(u), fallback: /nothere/.test(u) ? 'https://fallback.example/' : null }),
}

const generic = (n) =>
  new Proxy(function () {}, {
    get: (_t, k) => {
      const key = String(k)
      if (k === '__esModule') return true
      if (k === 'then' || typeof k === 'symbol') return undefined
      if (/^use[A-Z]/.test(key)) return () => [null, async () => {}]
      if (k === 'default') return generic(n)
      if (/^[A-Z][a-z]+(?!.*[A-Z]{2})/.test(key) && !/Task|Orientation/.test(key)) return comp(key)
      return generic(`${n}.${key}`)
    },
    apply: () => Object.assign(Promise.resolve(undefined), off),
    construct: () => ({}),
  })

S.answers = {}
class WebView extends React.Component {
  constructor(p) {
    super(p)
    if (p.onLoadProgress) S.webviews.push(this) // tabs only, not the PDF viewer
  }
  injectJavaScript(j) {
    S.injected.push(j)
    // Answer the app's own page questions with "nothing there".
    const id = /__pixel:"([^"]+)"/.exec(j)?.[1]
    if (id) setTimeout(() => this.props.onMessage?.({ nativeEvent: { data: JSON.stringify({ __pixel: id, ok: true, v: S.pageAnswer ?? null }), isMainFrame: true } }), 0)
  }
  reload() { S.commands.push('reload') }
  goBack() { S.commands.push('goBack') }
  goForward() { S.commands.push('goForward') }
  stopLoading() { S.commands.push('stop') }
  componentDidMount() { S.sources.push(this.props.source.uri) }
  componentDidUpdate(o) {
    // React Native only passes on props that differ by value.
    if (JSON.stringify(o.source) !== JSON.stringify(this.props.source)) S.sources.push(this.props.source.uri)
  }
  componentWillUnmount() { S.webviews = S.webviews.filter((x) => x !== this) }
  render() { return React.createElement('RNCWebView') }
}

// The engine's view, with its props and events told as react-native-webview's.
let asks = 0
class GeckoPage extends React.Component {
  constructor(p) {
    super(p)
    const page = this
    if (p.onLoadProgress) S.webviews.push((this.tab = {
      get props() {
        const q = page.props
        return {
          ...q, nativeID: q.tabName, incognito: q.privateTab, containerStyle: q.active ? {} : { display: 'none' }, forceDarkOn: S.engine.dark, style: { backgroundColor: q.pageColor },
          onNavigationStateChange: (nativeEvent) => q.onNavigationStateChange({ nativeEvent }),
          onShouldStartLoadWithRequest: (req) => {
            const id = ++asks
            q.onShouldStart({ nativeEvent: { id, ...req } })
            return S.answers[id]
          },
        }
      },
    }))
  }
  inject(j) { return WebView.prototype.injectJavaScript.call(this, j) }
  async reload() { S.commands.push('reload') }
  async back() { S.commands.push('goBack') }
  async forward() { S.commands.push('goForward') }
  async stop() { S.commands.push('stop') }
  async capture() { return 'file:///c/card.jpg' }
  componentDidMount() { if (!this.props.window) S.sources.push(this.props.source.uri) }
  componentDidUpdate(o) { WebView.prototype.componentDidUpdate.call(this, o) }
  componentWillUnmount() { S.webviews = S.webviews.filter((x) => x !== this.tab) }
  render() { return React.createElement('GeckoPage') }
}

const secrets = {}
const stubs = {
  'react-native': RN,
  'react-native-webview': { WebView },
  expo: { requireNativeView: () => GeckoPage, requireOptionalNativeModule: (n) => (n === 'BitShields' ? BitShields : null), registerRootComponent() {} },
  'expo-font': { useFonts: () => [true, null] },
  '@react-native-async-storage/async-storage': {
    __esModule: true,
    default: {
      getItem: async (k) => { if (S.failRead) throw new Error('Row too big to fit into CursorWindow'); return S.mem[k] ?? null },
      setItem: async (k, v) => void (S.mem[k] = v),
      removeItem: async (k) => void delete S.mem[k],
      getAllKeys: async () => Object.keys(S.mem),
      multiGet: async (ks) => { if (S.failRead) throw new Error('Row too big to fit into CursorWindow'); return ks.map((k) => [k, S.mem[k] ?? null]) },
      multiSet: async (kv) => kv.forEach(([k, v]) => (S.mem[k] = v)),
      multiRemove: async (ks) => ks.forEach((k) => delete S.mem[k]),
    },
  },
  'expo-crypto': {
    randomUUID: () => require('crypto').randomUUID(),
    getRandomBytes: (n) => new Uint8Array(require('crypto').randomBytes(n)),
    getRandomBytesAsync: async (n) => new Uint8Array(require('crypto').randomBytes(n)),
    CryptoDigestAlgorithm: { SHA256: 'x' },
    digestStringAsync: async (_a, s) => require('crypto').createHash('sha256').update(s).digest('hex'),
  },
  'expo-secure-store': { getItemAsync: async (k) => secrets[k] ?? null, setItemAsync: async (k, v) => void (secrets[k] = v), deleteItemAsync: async (k) => void delete secrets[k] },
  'react-native-safe-area-context': { SafeAreaProvider: (p) => p.children, useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) },
  'expo-clipboard': { setStringAsync: async (t) => void S.native.push(['copy', t]) },
  'expo-status-bar': { StatusBar: () => null },
  'expo-constants': { __esModule: true, default: { expoConfig: { version: '0', extra: {} } } },
  'expo-file-system/legacy': {
    documentDirectory: 'file:///d/', cacheDirectory: 'file:///c/', EncodingType: { Base64: 'base64', UTF8: 'utf8' },
    makeDirectoryAsync: async () => {}, getInfoAsync: async () => ({ exists: false }), readAsStringAsync: async () => { throw new Error('no file') }, writeAsStringAsync: async () => {}, deleteAsync: async () => {}, moveAsync: async () => {}, copyAsync: async () => {}, readDirectoryAsync: async () => [],
    createDownloadResumable: (url, path, o) => (S.native.push(['fetch', url, path, o.headers]), { downloadAsync: async () => ({ status: 200, uri: 'file:///d/f', headers: {} }) }),
  },
}
global.fetch = async () => { throw new Error('offline') }

const load = Module._load
Module._load = function (r, ...rest) {
  if (stubs[r]) return stubs[r]
  if (/\.(png|ttf|wav|mp3|jpg)$/.test(r)) return 1
  if (/^(expo|react-native|@react-native|@expo)([-/]|$)/.test(r)) return generic(r)
  return load.call(this, r, ...rest)
}
const plain = Module._extensions['.js']
const jsx = require.resolve('@babel/plugin-transform-react-jsx')
const cjs = require.resolve('@babel/plugin-transform-modules-commonjs')
Module._extensions['.js'] = function (m, file) {
  const real = fs.realpathSync(file)
  const ours = (real.startsWith(MOBILE) || real.startsWith(path.join(ROOT, 'packages'))) && !real.includes(`${path.sep}node_modules${path.sep}`)
  if (!ours && !/@noble|@scure/.test(real)) return plain(m, file)
  let code = fs.readFileSync(real, 'utf8')
  if (real === path.join(MOBILE, 'App.js')) code = code.replace('function Browser() {', 'function Browser() { STAT.render++;')
  m._compile(babel.transformSync(code, { filename: real, babelrc: false, configFile: false, plugins: [[jsx, { runtime: 'automatic' }], cjs] }).code, file)
}

const TR = require('react-test-renderer')
const { act } = React
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const flush = (ms = 20) => act(async () => { await sleep(ms) })

async function start() {
  const App = require(path.join(MOBILE, 'App.js')).default
  const store = require(path.join(MOBILE, 'src/store.js'))
  let r
  await act(async () => { r = TR.create(React.createElement(App)) })
  for (let i = 0; i < 40 && !S.back; i++) await flush(50)
  const handlers = (label) => r.root.findAll((n) => typeof n.props.onPress === 'function' && (typeof label === 'string' ? n.props.accessibilityLabel === label || n.props.label === label : label.test(n.props.accessibilityLabel || n.props.label || '')))
const field = () => r.root.findAll((n) => n.props.accessibilityLabel === 'Address and search bar' && n.props.onSubmitEditing)[0]
  // The address bar shows the site's name until you tap it; a new tab has its own search box.
  const type = async (text, submit = true) => {
    const name = r.root.findAll((n) => n.props.accessibilityHint === 'Edit the address or search' && n.props.onPress)[0]
    if (name) await act(async () => { name.props.onPress() })
    const box = () => field() || r.root.findAll((n) => n.props.onSubmitEditing && /search/i.test(n.props.placeholder || ''))[0]
    await act(async () => { box().props.onChangeText(text) })
    if (!submit) return
    await act(async () => { box().props.onSubmitEditing({ nativeEvent: { text } }) })
  }
  // The page on screen (hidden tabs have one too).
  const view = () => S.webviews.findLast((w) => w.props.containerStyle?.display !== 'none') || S.webviews[S.webviews.length - 1]
  const ev = (url, x = {}) => ({ nativeEvent: { url, title: `T ${url}`, loading: false, canGoBack: true, canGoForward: false, ...x } })
  const api = {
    S, store, flush, act, view, ev, root: r.root,
    text: () => JSON.stringify(r.toJSON()),
    typing: () => !!field(), // the address box is open
    has: (label) => handlers(label).length > 0,
    press: async (label) => { const h = handlers(label)[0]; if (!h) throw new Error(`no button ${label}`); await act(async () => { await h.props.onPress() }); await flush() },
    // Typing without pressing Go, for the suggestions.
    type: async (text) => { await type(text, false); await flush() },
    go: async (text) => { await type(text); await flush() },
    // A page loading all the way.
    load: async (url, x = {}) => {
      const w = view()
      await act(async () => { w.props.onLoadProgress(ev(url, { progress: 0.1 })); w.props.onLoadStart(ev(url, { ...x, loading: true })); w.props.onNavigationStateChange(ev(url, { ...x, loading: true }).nativeEvent) })
      await act(async () => { w.props.onLoadProgress(ev(url, { progress: 1 })); w.props.onLoadEnd(ev(url, x)); w.props.onNavigationStateChange(ev(url, x).nativeEvent) })
      await flush()
    },
    // Android sends "finished" first and the error after it.
    fail: async (url, code, description) => {
      const w = view()
      const e = { nativeEvent: { url, code, description, title: '', loading: false, canGoBack: false, canGoForward: false } }
      await act(async () => { w.props.onLoadEnd(ev(url)); w.props.onNavigationStateChange(ev(url).nativeEvent); w.props.onError(e); w.props.onLoadEnd(e) })
      await flush()
    },
    tap: async (req) => { let ok; await act(async () => { ok = view().props.onShouldStartLoadWithRequest(typeof req === 'string' ? { url: req, isTopFrame: true, hasGesture: true } : req) }); await flush(); return ok },
    post: async (msg, x = {}) => { await act(async () => { view().props.onMessage({ nativeEvent: { data: JSON.stringify(msg), isMainFrame: true, ...x } }) }); await flush() },
    back: async () => { let h; await act(async () => { h = S.back() }); await flush(); return h },
    event: async (name, e) => { await act(async () => { S.events[name](e) }); await flush() },
  }
  return api
}

module.exports = { start, S, GECKO }
