// Send to device on the phone: hand a tab or a small file to your computer
// (or another phone in the same sync chain), answer what arrives, and "Pick
// up where you left off". The rules, limits and encryption live in
// @pixelbrowser/sync-core/device-link; this is storage and timing.
//
// Its state has its own storage key, and file contents wait as files, so
// nothing big ends up in the app's main settings row. Received files are not
// downloaded until the user taps Save.

import { useSyncExternalStore } from 'react'
import { AppState, Platform } from 'react-native'
import AsyncStorage from '@react-native-async-storage/async-storage'
import * as Crypto from 'expo-crypto'
import * as DocumentPicker from 'expo-document-picker'
import * as FileSystem from 'expo-file-system/legacy'
import { SyncClient } from '@pixelbrowser/sync-core'
import {
  LINK, SENT_TEXT, READ_SCROLL_JS, restoreScrollJS, linkState, savable, linkRound, linkDevices, linkInbox, linkUrl,
  sendTab, sendFile, cancelSent, answerItem, fetchFile, checkFile, unlink, pickUpTabs,
} from '@pixelbrowser/sync-core/device-link'
import { getState, getSecret, onStoreChange } from './store'
import { addLocalFile, shareWithPhone, mimeFor } from './downloads'
import { beforeLeave } from './sync'

export { SENT_TEXT, LINK, linkUrl }

const KEY = 'bit-device-link-v1'
const OUT = `${FileSystem.documentDirectory}link-out/`
const CHECK_MS = 30_000

let state = linkState()
let loaded = null
let running = null
let again = false
let error = ''
let timer = null
let version = 0
let wasOn = false
const listeners = new Set()

function changed() {
  version += 1
  for (const l of listeners) l()
  return AsyncStorage.setItem(KEY, JSON.stringify(savable(state))).catch(() => {})
}

function load() {
  loaded ??= AsyncStorage.getItem(KEY)
    .then((s) => (state = linkState(JSON.parse(s || 'null'))))
    .catch(() => {})
    .then(dropOldBlobs)
  return loaded
}

const on = () => !!getState()?.sync?.enabled && !!getState().sync.server
const me = () => ({ id: getState().deviceId, name: getState().deviceName || 'Phone', platform: Platform.OS })

async function client() {
  const code = await getSecret('syncCode')
  if (!code) throw new Error('Set up sync first.')
  return new SyncClient({ server: getState().sync.server, code, deviceId: getState().deviceId })
}

// ---------- files waiting to go out ----------

const outFile = (id) => `${OUT}${String(id).replace(/[^A-Za-z0-9-]/g, '')}.b64`
const blobs = { get: (id) => FileSystem.readAsStringAsync(outFile(id)) }
const dropBlob = (id) => FileSystem.deleteAsync(outFile(id), { idempotent: true }).catch(() => {})

async function dropOldBlobs() {
  const waiting = new Set(state.sent.filter((x) => x.kind === 'file' && x.state === 'queued').map((x) => outFile(x.id)))
  const names = await FileSystem.readDirectoryAsync(OUT).catch(() => [])
  for (const n of names) if (!waiting.has(OUT + n)) await FileSystem.deleteAsync(OUT + n, { idempotent: true }).catch(() => {})
}

// ---------- rounds ----------

/** Send what's waiting and check for new things. One at a time; a call during a round runs another after it. */
export function checkLink() {
  if (!on()) return Promise.resolve()
  if (running) {
    again = true
    return running
  }
  running = (async () => {
    try {
      await load()
      const before = JSON.stringify(state)
      const round = await linkRound({ client: await client(), state, me: me(), blobs })
      if (!on()) return // left the chain meanwhile
      round.commit(state)
      round.done.forEach(dropBlob)
      const cleared = !!error
      error = ''
      if (cleared || JSON.stringify(state) !== before) changed()
    } catch (err) {
      const msg = String(err?.message || err)
      if (msg !== error) {
        error = msg
        changed()
      }
    } finally {
      running = null
    }
    if (again) {
      again = false
      return checkLink()
    }
  })()
  return running
}

/** Call once at start, after loadStore(). Checks only while the app is on screen. */
export function startDeviceLink() {
  load().then(() => {
    changed()
    checkLink()
  })
  clearInterval(timer)
  timer = setInterval(() => AppState.currentState === 'active' && checkLink(), CHECK_MS)
  AppState.addEventListener('change', (st) => st === 'active' && checkLink())
  wasOn = on()
  // Joining says hello to the other devices; leaving forgets everything.
  onStoreChange(() => {
    if (on() === wasOn) return
    wasOn = on()
    if (wasOn) checkLink()
    else forget()
  })
}

function forget() {
  state = linkState()
  error = ''
  dropOldBlobs()
  changed()
}

/** Before the sync code is deleted: take this phone off the other devices' lists. */
export async function leaveDeviceLink() {
  if (on()) await unlink({ client: await client(), me: me() }).catch(() => {})
}
beforeLeave(leaveDeviceLink)

// ---------- sending ----------

/**
 * Send a tab. Only call this from the Send action of that very tab: it's the
 * only way a private tab ever leaves the phone. Resolves to a message for the user.
 */
export async function sendTabTo(to, tab, browser) {
  await load()
  const scroll = await Promise.resolve(browser?.run(tab.id, READ_SCROLL_JS)).catch(() => 0)
  const row = sendTab(state, { me: me(), to, id: Crypto.randomUUID(), url: tab.url, title: tab.title, scroll: Number(scroll) || 0, fromPrivate: !!tab.private })
  changed()
  await checkLink()
  if (state.sent.find((x) => x.id === row.id)?.state !== 'queued') return `Sent to ${row.toName}`
  if (!tab.private) return `It'll go to ${row.toName} when you're back online`
  state.sent = state.sent.filter((x) => x.id !== row.id) // private tabs don't wait around
  changed()
  throw new Error("Couldn't reach the sync server, so the private tab wasn't sent.")
}

async function sendBase64(to, name, base64, size) {
  const id = Crypto.randomUUID()
  await FileSystem.makeDirectoryAsync(OUT, { intermediates: true }).catch(() => {})
  await FileSystem.writeAsStringAsync(outFile(id), base64)
  try {
    const row = sendFile(state, { me: me(), to, id, name, size })
    changed()
    await checkLink()
    return state.sent.find((x) => x.id === id)?.state === 'queued' ? `${row.name} will go to ${row.toName} when you're back online` : `Sent to ${row.toName}`
  } catch (err) {
    dropBlob(id)
    throw err
  }
}

/** Send a file that's on the phone, e.g. a downloaded label: { path, filename }. */
export async function sendFileTo(to, { path, filename }) {
  await load()
  const info = await FileSystem.getInfoAsync(path)
  if (!info.exists) throw new Error('That file is no longer on this phone.')
  checkFile({ name: filename, size: info.size })
  return sendBase64(to, filename, await FileSystem.readAsStringAsync(path, { encoding: 'base64' }), info.size)
}

/** Let the user pick a file, then send it. Resolves to null when they cancel. */
export async function pickAndSendFile(to) {
  const res = await DocumentPicker.getDocumentAsync({ type: '*/*', copyToCacheDirectory: true, multiple: false })
  const file = res.assets?.[0]
  if (res.canceled || !file) return null
  try {
    return await sendFileTo(to, { path: file.uri, filename: file.name })
  } finally {
    FileSystem.deleteAsync(file.uri, { idempotent: true }).catch(() => {})
  }
}

export function cancelSend(id) {
  if (!cancelSent(state, id)) return
  dropBlob(id)
  changed()
  checkLink()
}

// ---------- answering ----------

const saving = new Set()

export function dismissItem(id) {
  if (answerItem(state, id, 'dismissed')) changed()
  checkLink()
}

/** The user tapped Open. openTab(url, { private }) is the app's own. */
export function openItem(id, { openTab, browser }) {
  const item = linkInbox(state).find((i) => i.id === id && i.kind === 'tab')
  if (!item) throw new Error('That was taken back, or has expired.')
  answerItem(state, id, 'opened')
  changed()
  checkLink()
  const tabId = openTab(item.url, item.private ? { private: true } : undefined)
  if (item.scroll && tabId != null) restoreScroll(browser, tabId, item.scroll)
}

async function restoreScroll(browser, tabId, scroll) {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms))
  await wait(1200)
  for (let i = 0; i < 40 && browser?.isLoading(tabId); i++) await wait(300)
  await Promise.resolve(browser?.run(tabId, restoreScrollJS(scroll))).catch(() => {})
}

/** The user tapped Save: only now is the file downloaded and written to Downloads. Resolves to the download. */
export async function saveItem(id) {
  const item = linkInbox(state).find((i) => i.id === id && i.kind === 'file')
  if (!item) throw new Error('That was taken back, or has expired.')
  if (saving.has(id)) return null
  saving.add(id)
  const temp = `${FileSystem.cacheDirectory}link-in-${Crypto.randomUUID()}`
  try {
    const base64 = await fetchFile({ client: await client(), item })
    await FileSystem.writeAsStringAsync(temp, base64, { encoding: 'base64' })
    const saved = await addLocalFile({ path: temp, filename: item.name, mime: mimeFor(item.name) })
    shareWithPhone(saved).catch(() => {}) // also in the phone's Downloads, like any download
    answerItem(state, id, 'saved')
    changed()
    checkLink()
    return saved
  } finally {
    saving.delete(id)
    FileSystem.deleteAsync(temp, { idempotent: true }).catch(() => {})
  }
}

// ---------- for the screens ----------

const subscribe = (l) => {
  listeners.add(l)
  return () => listeners.delete(l)
}

export function useDeviceLink() {
  useSyncExternalStore(subscribe, () => version)
  return {
    on: on(),
    error,
    devices: on() ? linkDevices(state, { me: getState().deviceId }) : [],
    inbox: on() ? linkInbox(state) : [],
    sent: on() ? state.sent.slice().reverse() : [],
  }
}

/** Recent tabs from your other devices. Private tabs are never in the synced list. */
export const recentElsewhere = () => (on() ? pickUpTabs(getState().records.tabs, { me: getState().deviceId }) : [])
