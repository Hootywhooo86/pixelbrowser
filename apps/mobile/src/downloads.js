import { useEffect, useState } from 'react'
// Downloads for the phone app. The web view can't save files by itself, so
// links that look like files are fetched here into the app's documents
// folder and listed in Settings → Downloads.

import { useSyncExternalStore } from 'react'
import { Platform } from 'react-native'
import AsyncStorage from '@react-native-async-storage/async-storage'
import * as FileSystem from 'expo-file-system/legacy'
import * as IntentLauncher from 'expo-intent-launcher'
import * as Sharing from 'expo-sharing'
import { requireOptionalNativeModule } from 'expo'
import { fetch as nativeFetch } from 'expo/fetch'
import { askForNotes, clearNote, clearRunningNotes, note, phoneFolderSupported, publish, unpublish } from './phone-downloads'

const KEY = 'pixel-downloads-v1'
const DIR = `${FileSystem.documentDirectory}downloads/`
// Files from private tabs: listed until the app closes, then gone.
const PRIVATE_DIR = `${FileSystem.cacheDirectory}private-downloads/`

const FILE_EXT = /\.(apk|aab|zip|pdf|exe|dmg|deb|appimage|mp3|mp4|mov|m4a|wav|docx?|xlsx?|pptx?|csv|7z|rar|tar|gz|tgz|bz2|xz|iso|msi|epub)$/i

const MIME = {
  apk: 'application/vnd.android.package-archive',
  aab: 'application/octet-stream',
  zip: 'application/zip',
  pdf: 'application/pdf',
  mp3: 'audio/mpeg',
  mp4: 'video/mp4',
  mov: 'video/quicktime',
  m4a: 'audio/mp4',
  wav: 'audio/wav',
  csv: 'text/csv',
  epub: 'application/epub+zip',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  gz: 'application/gzip',
  '7z': 'application/x-7z-compressed',
  rar: 'application/vnd.rar',
  tar: 'application/x-tar',
}

let items = []
let loading = null
let loaded = false
let unreadable = false
let version = 0
const listeners = new Set()
const tasks = new Map() // id -> DownloadResumable

function emit() {
  version += 1
  for (const l of listeners) l()
}

function persist() {
  if (!loaded || unreadable) return
  AsyncStorage.setItem(KEY, JSON.stringify(items.filter((d) => !d.private))).catch(() => {})
}

function patch(id, data) {
  items = items.map((d) => (d.id === id ? { ...d, ...data } : d))
  emit()
  if (data.status !== 'downloading' || data.progress === undefined) persist()
  const item = items.find((d) => d.id === id)
  if (data.status || data.progress !== undefined) note(item)
  if (data.status === 'done') finished(item)
}

// Every finished download: copy it to your chosen folder, or else the phone's
// own Downloads, and print labels straight away when that's turned on. Files
// from private tabs stay inside the app.
function finished(item) {
  if (!item) return
  maybeAutoPrint(item)
  if (!item.private) shareWithPhone(item).catch(() => {})
}

export async function shareWithPhone(item) {
  if (await copyToFolder(item).catch(() => false)) return
  if (setting('phoneDownloads') === false) return
  const shared = await publish(item)
  if (!shared) return
  // Deleted in the meantime: take the copy away again.
  if (items.some((d) => d.id === item.id)) patch(item.id, { shared })
  else await unpublish(shared)
}

const setting = (name) => {
  try {
    return require('./store').getState()?.[name]
  } catch {
    return undefined
  }
}

async function load() {
  loading = loading || loadList()
  return loading
}

async function loadList() {
  clearRunningNotes()
  FileSystem.deleteAsync(PRIVATE_DIR, { idempotent: true }).catch(() => {})
  let raw = null
  try {
    raw = await AsyncStorage.getItem(KEY)
  } catch {
    unreadable = true // don't write over a list that may be fine
  }
  try {
    const saved = JSON.parse(raw || '[]')
    // A download that was running when the app closed can't be resumed.
    items = [...items, ...saved.map((d) => (d.status === 'downloading' ? { ...d, status: 'failed', error: 'Stopped when the app closed.' } : d))]
  } catch {
    await AsyncStorage.setItem(`${KEY}-damaged`, raw).catch(() => {})
  }
  loaded = true
  emit()
}
load()

const pathOf = (url) => {
  try {
    return new URL(url).pathname
  } catch {
    return String(url || '').split(/[?#]/)[0]
  }
}

const extOf = (name) => (/\.([A-Za-z0-9]+)$/.exec(name || '') || [])[1]?.toLowerCase() || ''

export function mimeFor(filename, fallback) {
  return MIME[extOf(filename)] || fallback || 'application/octet-stream'
}

/** True for links that should be saved as a file instead of opened as a page. */
export function looksLikeDownload(url) {
  if (!/^https?:/i.test(url || '')) return false
  const path = pathOf(url)
  if (/^\/[^/]+\/[^/]+\/releases\/download\//.test(path) && /(^|\.)github\.com$/i.test(hostOf(url))) return true
  if (/\.pdf$/i.test(path)) return Platform.OS === 'android' // iOS shows PDFs in the page
  return FILE_EXT.test(path)
}

function hostOf(url) {
  try {
    return new URL(url).hostname
  } catch {
    return ''
  }
}

/** A safe file name from a Content-Disposition header or the URL. */
export function guessFilename(url, contentDisposition) {
  let name = ''
  const cd = String(contentDisposition || '')
  const star = /filename\*\s*=\s*(?:UTF-8'')?([^;]+)/i.exec(cd)
  const plain = /filename\s*=\s*"?([^";]+)"?/i.exec(cd)
  try {
    if (star) name = decodeURIComponent(star[1].trim().replace(/^"|"$/g, ''))
  } catch {}
  if (!name && plain) name = plain[1].trim()
  if (!name) {
    const last = pathOf(url).split('/').filter(Boolean).pop() || ''
    try {
      name = decodeURIComponent(last)
    } catch {
      name = last
    }
  }
  name = name.replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').replace(/^\.+/, '').slice(0, 120)
  return name || 'download'
}

const taken = new Set() // paths handed out, whose file may not exist yet

async function uniquePath(filename, isPrivate) {
  const dir = isPrivate ? PRIVATE_DIR : DIR
  await FileSystem.makeDirectoryAsync(dir, { intermediates: true }).catch(() => {})
  const ext = extOf(filename)
  const base = ext ? filename.slice(0, -(ext.length + 1)) : filename
  for (let i = 0; i < 1000; i++) {
    const name = i ? `${base} (${i})${ext ? `.${ext}` : ''}` : filename
    const path = dir + encodeURIComponent(name)
    if (taken.has(path)) continue
    const info = await FileSystem.getInfoAsync(path)
    if (info.exists || taken.has(path)) continue
    taken.add(path)
    return { name, path }
  }
  return { name: filename, path: dir + `${Date.now()}-${encodeURIComponent(filename)}` }
}

/** True for a PDF download item, a .pdf URL/file name, or the PDF MIME type. */
export function isPdf(x) {
  if (!x) return false
  if (typeof x === 'object') return /pdf/i.test(x.mimeType || '') || /\.pdf$/i.test(x.filename || '')
  return /^application\/pdf/i.test(x) || /\.pdf$/i.test(pathOf(x))
}

// "Open this PDF in the viewer": App.js listens and shows PdfViewer.
const pdfListeners = new Set()
export function onOpenPdf(fn) {
  pdfListeners.add(fn)
  return () => pdfListeners.delete(fn)
}
export function openPdf(item) {
  if (!item || item.status !== 'done') return
  if (pdfListeners.size) for (const fn of pdfListeners) fn(item)
  else openDownload(item).catch(() => {})
}

/** The web view's cookies for exactly this address ('' if it can't say). */
function cookieFor(url, isPrivate) {
  try {
    return requireOptionalNativeModule('BitShields')?.cookieFor?.(url, !!isPrivate) || ''
  } catch {
    return ''
  }
}

// Android: the engine fetches files itself, signed in just like the tab is.
const engine = (() => {
  const native = Platform.OS === 'android' ? requireOptionalNativeModule('BitShields') : null
  return native?.saveFile ? native : null
})()

function engineTask({ id, token, url, referer, isPrivate, path, onBytes }) {
  return {
    async downloadAsync() {
      const sub = engine.addListener('onFileProgress', (e) => e.id === id && onBytes(e.got, e.total))
      try {
        const res = await engine.saveFile(id, token || null, url, /^https?:/i.test(referer || '') ? referer : null, isPrivate, path)
        return res && { ...res, uri: path }
      } finally {
        sub.remove()
      }
    },
    cancelAsync: async () => engine.cancelFile(id),
  }
}

async function hop(url, method, headers) {
  const stop = new AbortController()
  const timer = setTimeout(() => stop.abort(), 8000)
  try {
    const res = await nativeFetch(url, { method, headers, redirect: 'manual', credentials: 'omit', signal: stop.signal })
    return { status: res.status, to: res.headers.get('location') }
  } finally {
    clearTimeout(timer)
    if (method === 'GET') stop.abort() // only the answer's first lines were needed
  }
}

/**
 * Where a signed-in file really is: { url, cookie }. The downloader follows
 * redirects with the same cookies all the way, so a site's sign-in would go to
 * whatever other server it points to. Follow them here first, and use each
 * address's own cookies.
 */
async function finalAddress(url, cookie, headers, isPrivate) {
  let at = { url, cookie }
  for (let i = 0; i < 6 && at.cookie; i++) {
    const send = { ...headers, Cookie: at.cookie }
    let res = null
    try {
      res = await hop(at.url, 'HEAD', send)
      if (res.status === 405 || res.status === 501) res = await hop(at.url, 'GET', send)
    } catch {}
    if (!res?.to || res.status < 300 || res.status > 399) break
    let next
    try {
      next = new URL(res.to, at.url)
    } catch {
      break
    }
    if (!/^https?:$/.test(next.protocol)) break
    const same = next.origin === new URL(at.url).origin
    at = { url: next.href, cookie: cookieFor(next.href, isPrivate) || (same ? at.cookie : '') }
  }
  return at
}

/**
 * Download a file into the app; it appears in the Downloads list. `private`:
 * from a private tab, so it uses that side's cookies and isn't remembered.
 */
export async function startDownload({ url, token, filename, mimeType, headers, cookie, referer, userAgent, private: isPrivate = false } = {}) {
  await load()
  const { name, path } = await uniquePath(filename || guessFilename(url), isPrivate)
  const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
  const item = { id, url, filename: name, size: 0, mimeType: mimeType || mimeFor(name), status: 'downloading', progress: 0, path, startedAt: Date.now(), error: '', ...(isPrivate ? { private: true } : {}) }
  items = [item, ...items]
  emit()
  persist()

  if (!isPrivate) askForNotes()
  let lastTick = 0
  const onBytes = (got, total) => {
    const now = Date.now()
    if (now - lastTick < 250) return
    lastTick = now
    patch(id, { size: total > 0 ? total : got, progress: total > 0 ? got / total : 0 })
  }
  let task
  if (engine) task = engineTask({ id, token, url, referer, isPrivate, path, onBytes })
  else {
    // Send what the page would: the file's own cookies (for signed-in files),
    // where the link was clicked and the browser's own user agent.
    const sendHeaders = { ...(headers || {}) }
    if (referer) sendHeaders.Referer = referer
    if (userAgent) sendHeaders['User-Agent'] = userAgent
    const from = await finalAddress(url, cookie || cookieFor(url, isPrivate), sendHeaders, isPrivate)
    if (from.cookie) sendHeaders.Cookie = from.cookie
    task = FileSystem.createDownloadResumable(from.url, path, { headers: sendHeaders }, ({ totalBytesWritten, totalBytesExpectedToWrite }) => onBytes(totalBytesWritten, totalBytesExpectedToWrite))
  }
  if (!items.some((d) => d.id === id)) return undefined // removed while we were asking
  const wantPdf = isPdf(name) || isPdf(mimeType || '')
  tasks.set(id, task)
  try {
    const res = await task.downloadAsync()
    tasks.delete(id)
    if (!res) return items.find((d) => d.id === id) // cancelled
    if (res.status >= 400) throw new Error(`The server said ${res.status}.`)
    const info = await FileSystem.getInfoAsync(res.uri)
    const h = res.headers || {}
    const ctype = (h['Content-Type'] || h['content-type'] || '').split(';')[0].trim()
    // A sign-in page instead of the file: say so instead of saving junk.
    if (/^text\/html/i.test(ctype) && !/\.html?$/i.test(name)) throw new Error('The site sent a web page instead of the file. You may need to sign in; tap the download on the page again.')
    if (wantPdf || /pdf/i.test(ctype)) {
      const head = await FileSystem.readAsStringAsync(res.uri, { encoding: FileSystem.EncodingType.Base64, position: 0, length: 5 }).catch(() => '')
      if (head && !head.startsWith('JVBER')) throw new Error("The file isn't a real PDF. The link may have expired; open it from the site again.")
    }
    patch(id, {
      status: 'done',
      progress: 1,
      size: info.size || 0,
      mimeType: mimeType || (ctype && ctype !== 'application/octet-stream' ? ctype : mimeFor(name)),
    })
  } catch (e) {
    tasks.delete(id)
    await FileSystem.deleteAsync(path, { idempotent: true }).catch(() => {})
    patch(id, { status: 'failed', error: String(e?.message || e) })
  }
  return items.find((d) => d.id === id)
}

// ---------- files handed over by web pages (blob:, data:, signed-in links) ----------

const incoming = new Map() // id -> { item, parts: [], got, total, timer }
const dropped = new Set() // ids given up on, whose late chunks are ignored
const STALE = 60000 // a page that stops sending for this long won't finish
const MAX_CHUNKS = 4000 // 256 KB each
const MAX_CHUNK = 400000
const MAX_INCOMING = 20

const count = (n, max) => Number.isInteger(n) && n >= 0 && n < max

/** The chunk if it makes sense, else null. Any page can send anything. */
function goodChunk(msg) {
  const c = msg?.__bitFile || msg
  if (!c || typeof c.id !== 'string' || !/^[\w-]{1,64}$/.test(c.id)) return null
  if (!count(c.total, MAX_CHUNKS + 1) || !count(c.index, c.total)) return null
  if (typeof c.chunk !== 'string' || c.chunk.length > MAX_CHUNK || !/^[A-Za-z0-9+/]*={0,2}$/.test(c.chunk)) return null
  return c
}

function giveUp(id, error) {
  const entry = incoming.get(id)
  if (!entry) return
  clearTimeout(entry.timer)
  incoming.delete(id)
  dropped.add(id)
  if (dropped.size > 200) dropped.delete(dropped.values().next().value)
  patch(entry.item.id, { status: 'failed', error })
}

/**
 * Take one { __bitFile } chunk from download-capture.js. When the last chunk
 * arrives the file is written and its finished Downloads item is returned
 * (otherwise null, also for messages that make no sense). Pass
 * { private: true } for a private tab: the file isn't remembered.
 */
export async function receiveChunk(msg, { private: isPrivate = false } = {}) {
  const c = goodChunk(msg)
  if (!c || dropped.has(c.id)) return null
  await load()
  let entry = incoming.get(c.id)
  if (!entry) {
    if (incoming.size >= MAX_INCOMING) return null
    const mime = typeof c.mime === 'string' && /^[\w.+-]+\/[\w.+-]+$/.test(c.mime.split(';')[0].trim()) ? c.mime : ''
    const name = guessFilename('', `filename="${String(c.name || 'download').replace(/"/g, '')}"`)
    const { name: unique, path } = await uniquePath(name, isPrivate)
    if (incoming.has(c.id)) entry = incoming.get(c.id)
    else {
      const size = Number(c.size) > 0 ? Number(c.size) : 0
      const item = { id: `${Date.now()}-${c.id}`, url: '', filename: unique, size, mimeType: mime && mime !== 'application/octet-stream' ? mime : mimeFor(unique), status: 'downloading', progress: 0, path, startedAt: Date.now(), error: '', ...(isPrivate ? { private: true } : {}) }
      entry = { item, parts: new Array(c.total), got: 0, total: c.total }
      incoming.set(c.id, entry)
      items = [item, ...items]
      emit()
    }
  }
  if (entry.total !== c.total || entry.parts[c.index] !== undefined) return null
  entry.got += 1
  entry.parts[c.index] = c.chunk
  clearTimeout(entry.timer)
  if (entry.got < c.total) {
    entry.timer = setTimeout(() => giveUp(c.id, 'The page stopped sending the file. Tap the download again.'), STALE)
    patch(entry.item.id, { progress: entry.got / c.total })
    return null
  }
  incoming.delete(c.id)
  dropped.add(c.id)
  if (!items.some((d) => d.id === entry.item.id)) return null // removed from the list meanwhile
  try {
    await FileSystem.writeAsStringAsync(entry.item.path, entry.parts.join(''), { encoding: FileSystem.EncodingType.Base64 })
    const info = await FileSystem.getInfoAsync(entry.item.path)
    patch(entry.item.id, { status: 'done', progress: 1, size: info.size || entry.item.size })
  } catch (e) {
    FileSystem.deleteAsync(entry.item.path, { idempotent: true }).catch(() => {})
    patch(entry.item.id, { status: 'failed', error: String(e?.message || e) })
  }
  return items.find((d) => d.id === entry.item.id)
}

// ---------- your own download folder (Android) ----------

const FOLDER_KEY = 'bit-download-folder'

/** The folder you picked for downloads ({ uri, name }), or null. */
export async function getDownloadFolder() {
  try {
    return JSON.parse((await AsyncStorage.getItem(FOLDER_KEY)) || 'null')
  } catch {
    return null
  }
}

/**
 * Android: pick a folder (like Downloads) and every finished download gets a
 * copy there too. Returns the folder, or null if you cancelled.
 */
export async function chooseDownloadFolder() {
  if (Platform.OS !== 'android') return null
  const perm = await FileSystem.StorageAccessFramework.requestDirectoryPermissionsAsync()
  if (!perm.granted) return null
  const raw = decodeURIComponent(perm.directoryUri.split('/tree/').pop() || '')
  const folder = { uri: perm.directoryUri, name: raw.split(':').pop() || raw || 'Chosen folder' }
  await AsyncStorage.setItem(FOLDER_KEY, JSON.stringify(folder))
  return folder
}

export async function clearDownloadFolder() {
  await AsyncStorage.removeItem(FOLDER_KEY)
}

async function copyToFolder(item) {
  if (Platform.OS !== 'android' || !item?.path) return false
  const folder = await getDownloadFolder()
  if (!folder) return false
  const SAF = FileSystem.StorageAccessFramework
  const ext = extOf(item.filename)
  const base = ext ? item.filename.slice(0, -(ext.length + 1)) : item.filename
  const target = await SAF.createFileAsync(folder.uri, base, item.mimeType || mimeFor(item.filename))
  const data = await FileSystem.readAsStringAsync(item.path, { encoding: FileSystem.EncodingType.Base64 })
  await FileSystem.writeAsStringAsync(target, data, { encoding: FileSystem.EncodingType.Base64 })
  return true
}

/** Settings → Downloads → "Print labels right away": opens the print dialog for each new PDF. */
export function maybeAutoPrint(item) {
  if (!item || !isPdf(item)) return
  try {
    if (!require('./store').getState()?.autoPrintLabels) return
  } catch {
    return
  }
  // Give the PDF viewer a moment to open first.
  setTimeout(() => printDownload(item).catch(() => {}), 800)
}

/** Add a file the app made itself (e.g. "Save page as PDF") to Downloads. */
export async function addLocalFile({ path, filename, mime }) {
  await load()
  const { name, path: dest } = await uniquePath(filename || 'file')
  await FileSystem.copyAsync({ from: path, to: dest })
  const info = await FileSystem.getInfoAsync(dest)
  const item = { id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, url: '', filename: name, size: info.size || 0, mimeType: mime || mimeFor(name), status: 'downloading', progress: 1, path: dest, startedAt: Date.now(), error: '' }
  items = [item, ...items]
  patch(item.id, { status: 'done' })
  return items.find((d) => d.id === item.id)
}

/** Print a PDF (shipping labels print at their real size). */
export async function printDownload(item) {
  if (!item || item.status !== 'done') return
  // Uses the saved label preset (paper, orientation, printer on iPhone).
  await require('./label-presets').printPdf(item.path)
}

/**
 * "Save to phone": put a copy in the phone's Downloads, also for a file from a
 * private tab. Asks for a folder when Android can't do that by itself (and for
 * app files, which never go there on their own). Returns true when saved.
 */
export async function saveToPhone(item) {
  const shared = phoneFolderSupported() ? await publish(item).catch(() => null) : null
  if (!shared) return saveDownloadCopy(item)
  patch(item.id, { shared })
  return true
}

/** One download by its id, once the list is loaded. */
export async function findDownload(id) {
  await load()
  return items.find((d) => d.id === id) || null
}

export const isAppFile = (item) => /^(apk|apks|apkm|xapk|aab)$/.test(extOf(item?.filename)) || /android\.package/i.test(item?.mimeType || '')

/**
 * Save a copy where you can find it outside the app. Android asks which
 * folder (pick Downloads); iPhone opens the share sheet ("Save to Files").
 * Returns true when saved.
 */
export async function saveDownloadCopy(item) {
  if (!item || item.status !== 'done') return false
  if (Platform.OS !== 'android') {
    await shareDownload(item)
    return true
  }
  const SAF = FileSystem.StorageAccessFramework
  const perm = await SAF.requestDirectoryPermissionsAsync()
  if (!perm.granted) return false
  const mime = item.mimeType || mimeFor(item.filename)
  const ext = extOf(item.filename)
  const base = ext ? item.filename.slice(0, -(ext.length + 1)) : item.filename
  const target = await SAF.createFileAsync(perm.directoryUri, base, mime)
  const data = await FileSystem.readAsStringAsync(item.path, { encoding: FileSystem.EncodingType.Base64 })
  await FileSystem.writeAsStringAsync(target, data, { encoding: FileSystem.EncodingType.Base64 })
  return true
}

/** Read a finished download as base64 (the PDF viewer uses this). */
export function readDownloadBase64(item) {
  return FileSystem.readAsStringAsync(item.path, { encoding: FileSystem.EncodingType.Base64 })
}

/** Open a finished download in the app that handles it (APKs open the installer). */
export async function openDownload(item) {
  if (!item || item.status !== 'done') return
  if (Platform.OS === 'android') {
    const data = await FileSystem.getContentUriAsync(item.path)
    const type = extOf(item.filename) === 'apk' ? MIME.apk : item.mimeType || mimeFor(item.filename)
    // FLAG_GRANT_READ_URI_PERMISSION
    await IntentLauncher.startActivityAsync('android.intent.action.VIEW', { data, flags: 1, type })
  } else {
    await shareDownload(item)
  }
}

export async function shareDownload(item) {
  if (!item || item.status !== 'done') return
  if (!(await Sharing.isAvailableAsync())) throw new Error("Sharing isn't available on this device.")
  await Sharing.shareAsync(item.path, { mimeType: item.mimeType || mimeFor(item.filename), dialogTitle: item.filename })
}

/**
 * Remove from the list and delete the file (stops it if still downloading).
 * everywhere: also the copy in the phone's Downloads.
 */
export async function deleteDownload(id, { everywhere = false } = {}) {
  const item = items.find((d) => d.id === id)
  const task = tasks.get(id)
  if (task) {
    tasks.delete(id)
    await task.cancelAsync().catch(() => {})
  }
  items = items.filter((d) => d.id !== id)
  emit()
  persist()
  clearNote(id)
  if (item?.path) await FileSystem.deleteAsync(item.path, { idempotent: true }).catch(() => {})
  if (everywhere && item?.shared) await unpublish(item.shared).catch(() => {})
}

const subscribe = (l) => {
  listeners.add(l)
  return () => listeners.delete(l)
}

/** React hook: the downloads list, newest first. */
export function useDownloads() {
  useSyncExternalStore(subscribe, () => version)
  return [...items].sort((a, b) => b.startedAt - a.startedAt)
}

export function formatSize(bytes) {
  if (!bytes) return ''
  const units = ['B', 'KB', 'MB', 'GB']
  let n = bytes
  let i = 0
  while (n >= 1024 && i < units.length - 1) {
    n /= 1024
    i++
  }
  return `${n < 10 && i ? n.toFixed(1) : Math.round(n)} ${units[i]}`
}

// ---------- troubleshooting log ----------
// What happened with recent downloads (pages asking for files, pop-ups, saves),
// so a failed download can be explained. Kept in memory only, never sent.
const dlLog = []
const dlLogListeners = new Set()
export function logDownloadEvent(what, url = '', page = '') {
  dlLog.push({ at: Date.now(), what: String(what).slice(0, 80), url: String(url).slice(0, 160), page: String(page).slice(0, 60) })
  if (dlLog.length > 60) dlLog.shift()
  for (const fn of dlLogListeners) fn()
}
export function getDownloadLog() {
  return dlLog.slice()
}
export function useDownloadLog() {
  const [, setN] = useState(0)
  useEffect(() => {
    const fn = () => setN((n) => n + 1)
    dlLogListeners.add(fn)
    return () => dlLogListeners.delete(fn)
  }, [])
  return dlLog
}
