// Lets Node run the phone app's own files: import './x' without the .js, and
// small stand-ins for the native modules. Use: import './helpers/app.mjs'.
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const STUBS = new URL('./native-stubs.mjs', import.meta.url).href
const NATIVE = /^(@react-native-async-storage\/async-storage|expo(-[a-z-]+)?(\/.*)?|react-native(-[a-z-]+)?|react)$/

export async function resolve(specifier, context, next) {
  if (NATIVE.test(specifier)) {
    const start = /[?&]fresh=(\d+)/.exec(context.parentURL || '')
    return { url: `${STUBS}?m=${encodeURIComponent(specifier)}&start=${start ? start[1] : ''}`, shortCircuit: true }
  }
  if (/^\.\.?\//.test(specifier) && context.parentURL?.startsWith('file:') && !/\.[a-z]+(\?|$)/i.test(specifier)) {
    const url = new URL(`${specifier}.js`, context.parentURL)
    // ?fresh=… on the first file carries over, so a test can "restart the app".
    const fresh = /[?&](fresh=[^&]*)/.exec(context.parentURL)
    if (existsSync(fileURLToPath(url))) return { url: url.href + (fresh ? `?${fresh[1]}` : ''), shortCircuit: true }
  }
  return next(specifier, context)
}

export async function load(url, context, next) {
  if (url.startsWith(STUBS)) return { format: 'module', shortCircuit: true, source: stub(new URL(url).searchParams) }
  if (/\/apps\/mobile\/src\/[^?]+\.js/.test(url)) {
    // Metro gives modules require() (sounds, pictures, optional native parts).
    const r = await next(url, { ...context, format: 'module' })
    return { ...r, source: `const require = () => ({});${r.source}` }
  }
  return next(url, context)
}

// Each stub reads from globalThis.native, which the test controls.
// Storage goes through alive(): once the app is "restarted", the old one can't touch it any more.
function stub(params) {
  const name = params.get('m')
  const g = `const n = globalThis.native; const alive = (fn) => (${Number(params.get('start')) || 'n.starts'} === n.starts ? fn() : new Promise(() => {}));\n`
  switch (name) {
    case '@react-native-async-storage/async-storage':
      return `${g}export default new Proxy({}, { get: (_, k) => (...a) => alive(() => n.storage[k](...a)) })`
    case 'expo-secure-store':
      return `${g}export const getItemAsync = (k) => alive(() => n.secure.get(k)); export const setItemAsync = (k, v) => alive(() => n.secure.set(k, v)); export const deleteItemAsync = (k) => alive(() => n.secure.del(k))`
    case 'expo-crypto':
      return `import crypto from 'node:crypto'
export const CryptoDigestAlgorithm = { SHA256: 'sha256', SHA1: 'sha1' }
export const randomUUID = () => crypto.randomUUID()
export const getRandomBytes = (n) => new Uint8Array(crypto.randomBytes(n))
export const digestStringAsync = async (a, s) => crypto.createHash(a).update(s).digest('hex')`
    case 'expo':
      return `${g}export const requireOptionalNativeModule = (m) => n.modules[m] || null`
    case 'expo/fetch':
      return `${g}export const fetch = (...a) => n.fetch(...a)`
    case 'expo-file-system/legacy':
      return `${g}export const documentDirectory = 'file:///docs/', cacheDirectory = 'file:///cache/'
export const EncodingType = { Base64: 'base64', UTF8: 'utf8' }
export const StorageAccessFramework = {}
export const makeDirectoryAsync = async () => {}
export const getInfoAsync = async (p) => ({ exists: n.files.has(p), size: (n.files.get(p) || '').length })
export const writeAsStringAsync = async (p, v) => { n.files.set(p, v) }
export const readAsStringAsync = async (p) => n.files.get(p) || ''
export const deleteAsync = async (p) => { n.files.delete(p) }
export const copyAsync = async ({ from, to }) => { n.files.set(to, n.files.get(from)) }
export const createDownloadResumable = (url, path, opts, cb) => ({ downloadAsync: () => n.download(url, path, opts, cb), cancelAsync: async () => {} })`
    case 'react-native':
      return 'export const Platform = { OS: "android", Version: 34, select: (o) => o.android }; export const Linking = {}, StyleSheet = { create: (x) => x }, View = "View", Text = "Text", Alert = {}, AppState = {}, PermissionsAndroid = undefined'
    case 'react':
      return `${g}const r = () => n.react
export const useRef = (v) => r().useRef(v), useState = (v) => r().useState(v), useEffect = (f, d) => r().useEffect(f, d), useMemo = (f) => f(), useCallback = (f) => f, memo = (x) => x
export const useSyncExternalStore = (s, g) => r().useSyncExternalStore(s, g)
export default { createElement: () => null }`
    default:
      return 'export default {}; export const setAudioModeAsync = async () => {}, createAudioPlayer = () => ({ play() {}, seekTo() {} })'
  }
}
