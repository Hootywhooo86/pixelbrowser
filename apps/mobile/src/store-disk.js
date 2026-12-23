// How the store is kept on disk (AsyncStorage). Nothing here ever overwrites
// data it couldn't read.
//
//   pixel2/manifest        the list of parts that make up the current state
//   pixel2/manifest-good   the list that was last read back without problems
//   pixel2/p/<part>/<version>/<n>   the parts themselves, in pieces
//
// - Android can't read a row over 2 MB, so state is split into parts (settings,
//   open tabs, one or more per record collection) and big parts into pieces.
// - Only parts that changed are written, always under a new name. Writing the
//   manifest is the last step, so a crash half-way leaves the old state whole.
// - The parts of the last-good list are kept, to fall back on.
// - Passwords, 2FA keys, addresses, cards, AI keys and shared items are
//   encrypted (XChaCha20-Poly1305) with a key kept in SecureStore.
//
// Versions up to 0.6.5 kept everything in one row, OLD_KEY. It's read once,
// then stays behind (without its secrets) for one release as a safety net.
// TODO after 0.7: delete OLD_KEY once the manifest exists.

import AsyncStorage from '@react-native-async-storage/async-storage'
import * as SecureStore from 'expo-secure-store'
import * as Crypto from 'expo-crypto'
import { encryptRecord, decryptRecord } from '@pixelbrowser/sync-core'

const OLD_KEY = 'pixel-state-v1'
const ROOT = 'pixel2/'
const MANIFEST = `${ROOT}manifest`
const GOOD = `${ROOT}manifest-good`
const SEAL_KEY = 'storeKey'
const PIECE = 250000 // characters; at most 750 KB
const MAX_URL = 8192
const SAVE_AFTER = 400
const SAVE_WITHIN = 2500 // even if changes keep coming
const ORPHAN_AGE = 10 * 60 * 1000

const HISTORY_BUCKETS = 16
const SEALED_COLLECTIONS = ['passwords', 'addresses', 'cards', 'totp']
// State outside `records` that changes often, or matters most, gets its own part.
const PART_OF = {
  savedTabs: 'tabs',
  savedActive: 'tabs',
  closedTabs: 'tabs',
  tabGroups: 'tabs',
  agentLog: 'logs',
  crashLog: 'logs',
  shareRecords: 'shares',
  deviceId: 'index',
  passwordIndex: 'index',
  addressIndex: 'index',
  cardIndex: 'index',
  totpIndex: 'index',
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function retry(fn, waits = [60, 250]) {
  for (let i = 0; ; i++) {
    try {
      return await fn()
    } catch (e) {
      if (i >= waits.length) throw e
      await sleep(waits[i])
    }
  }
}

const isSealed = (part) => part === 'shares' || part === 'r/settings/keys' || SEALED_COLLECTIONS.some((c) => part.startsWith(`r/${c}/`))

function bucketOf(collection, id) {
  if (collection === 'settings') return id === 'ai-keys' ? 'keys' : '0'
  if (collection !== 'history') return '0'
  const n = parseInt(String(id).slice(0, 1), 16)
  return (Number.isNaN(n) ? 0 : n % HISTORY_BUCKETS).toString(16)
}

/** Split text without cutting an emoji in half (half of one doesn't survive UTF-8). */
export function pieces(text, size = PIECE) {
  const out = []
  for (let at = 0; at < text.length; ) {
    let end = Math.min(text.length, at + size)
    const c = text.charCodeAt(end - 1)
    if (end < text.length && c >= 0xd800 && c <= 0xdbff) end -= 1
    out.push(text.slice(at, end))
    at = end
  }
  return out.length ? out : ['']
}

/** The state as parts: Map name -> plain object of entries. */
function partsOf(state) {
  const parts = new Map([['main', {}], ['tabs', {}], ['logs', {}], ['index', {}]])
  const put = (name, key, value) => {
    if (!parts.has(name)) parts.set(name, {})
    parts.get(name)[key] = value
  }
  for (const [k, v] of Object.entries(state)) if (k !== 'records' && v !== undefined) put(PART_OF[k] || 'main', k, v)
  for (const [c, recs] of Object.entries(state.records)) for (const [id, r] of Object.entries(recs || {})) put(`r/${c}/${bucketOf(c, id)}`, id, r)
  return parts
}

// A saved tab with a giant address (some sign-ins, data in the link) comes back at the site's front page.
function shortTabs(entries) {
  const short = (t) => {
    if (String(t?.url || '').length <= MAX_URL && String(t?.title || '').length <= MAX_URL) return t
    const url = String(t.url || '')
    return { ...t, title: String(t.title || '').slice(0, 300), url: url.length <= MAX_URL ? url : (/^https?:\/\/[^/?#]{1,255}/i.exec(url) || ['about:blank'])[0] }
  }
  const out = { ...entries }
  for (const k of ['savedTabs', 'closedTabs']) if (Array.isArray(out[k])) out[k] = out[k].map(short)
  return out
}

function sameEntries(a, b) {
  if (!a) return false
  const keys = Object.keys(b)
  return keys.length === Object.keys(a).length && keys.every((k) => a[k] === b[k])
}

/** Put a part's entries where they belong in `state`. */
function place(state, part, entries) {
  const m = /^r\/([^/]+)\//.exec(part)
  if (m) state.records[m[1]] = { ...state.records[m[1]], ...entries }
  else Object.assign(state, entries)
}

// The old single row, with its secrets taken out. Safe to call on any version of it.
function withoutSecrets(old) {
  const records = { ...old.records }
  for (const c of SEALED_COLLECTIONS) {
    records[c] = Object.fromEntries(Object.entries(records[c] || {}).map(([id, r]) => [id, r?.data && !r.data.stripped ? { ...r, data: { stripped: true } } : r]))
  }
  if (records.settings?.['ai-keys']) {
    records.settings = { ...records.settings }
    delete records.settings['ai-keys']
  }
  const { shareRecords, ...rest } = old
  return { ...rest, records }
}

export function createDisk({ getState, onProblem }) {
  let manifest = { v: 2, parts: {} }
  let good = null // the last-good manifest
  let saved = new Map() // part -> the entries last written
  let sealKey = null // bytes, once known
  let sealKeyError = false
  let readOnly = false
  let loadProblem = null
  let writeProblem = null
  let timer = null
  let firstChange = 0
  let writing = null
  let dirty = false
  let retryIn = 15000
  const locked = new Set() // encrypted parts we can't open right now: left alone

  const problem = () => writeProblem || loadProblem
  const setWriteProblem = (p) => {
    if (!!p === !!writeProblem) return
    writeProblem = p
    onProblem()
  }

  // ---------- reading ----------

  // { status: 'ok' | 'missing' | 'bad' | 'error', value, raw }
  async function readJson(key) {
    let raw
    try {
      raw = await retry(() => AsyncStorage.getItem(key))
    } catch {
      return { status: 'error' }
    }
    if (raw == null) return { status: 'missing' }
    try {
      const value = JSON.parse(raw)
      if (!value || typeof value !== 'object' || Array.isArray(value)) return { status: 'bad', raw }
      return { status: 'ok', value, raw }
    } catch {
      return { status: 'bad', raw }
    }
  }

  async function readManifest(key) {
    const r = await readJson(key)
    return r.status === 'ok' && (!r.value.parts || typeof r.value.parts !== 'object') ? { status: 'bad', raw: r.raw } : r
  }

  async function readPart(part, entry) {
    let text
    try {
      const list = await Promise.all(Array.from({ length: entry.n }, (_, i) => retry(() => AsyncStorage.getItem(`${entry.k}/${i}`))))
      if (list.some((x) => x == null)) return { status: 'missing' }
      text = list.join('')
    } catch {
      return { status: 'error' }
    }
    if (text.length !== entry.len) return { status: 'bad' }
    if (isSealed(part)) {
      if (!sealKey) return { status: sealKeyError ? 'locked' : 'lost' }
      try {
        return { status: 'ok', value: decryptRecord(sealKey, 'store', part, text) }
      } catch {
        return { status: 'lost' }
      }
    }
    try {
      return { status: 'ok', value: JSON.parse(text) }
    } catch {
      return { status: 'bad' }
    }
  }

  async function loadSealKey() {
    try {
      const hex = await retry(() => SecureStore.getItemAsync(SEAL_KEY))
      sealKeyError = false
      if (/^[0-9a-f]{64}$/.test(hex || '')) sealKey = Uint8Array.from(hex.match(/../g), (x) => parseInt(x, 16))
    } catch {
      sealKeyError = true
    }
  }

  async function needSealKey() {
    if (sealKey) return sealKey
    if (sealKeyError) await loadSealKey()
    if (sealKey || sealKeyError) return sealKey
    const bytes = Uint8Array.from(Crypto.getRandomBytes(32))
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
    try {
      await SecureStore.setItemAsync(SEAL_KEY, hex)
      if ((await SecureStore.getItemAsync(SEAL_KEY)) === hex) sealKey = bytes
    } catch {}
    return sealKey
  }

  const NOT_READABLE = "Your saved data couldn't be read this time. Nothing was deleted, and nothing new is being saved until it can be read again. Try closing and reopening Bit Browser."

  async function load() {
    try {
      return await loadParts()
    } catch {
      readOnly = true
      loadProblem = { kind: 'unreadable', message: NOT_READABLE }
      return {}
    }
  }

  async function loadParts() {
    const [cur, bak] = [await readManifest(MANIFEST), await readManifest(GOOD)]
    await loadSealKey()
    if (cur.status === 'ok') manifest = cur.value
    else if (bak.status === 'ok') manifest = bak.value
    else return loadOld(cur, bak)
    good = bak.status === 'ok' ? bak.value : null
    if (cur.status !== 'ok') {
      loadProblem = { kind: 'recovered', message: 'Your saved data was damaged, so Bit Browser went back to the last good copy. The newest changes may be missing.' }
      if (cur.status === 'bad') await AsyncStorage.setItem(`${ROOT}kept/manifest-${Date.now()}`, cur.raw).catch(() => {})
    }

    const state = { records: {} }
    let old = null
    const readOld = async () => (old = old || (await readJson(OLD_KEY)))
    const kept = [...(manifest.kept || [])]
    let relearn = false
    for (const [part, entry] of Object.entries(manifest.parts)) {
      const got = await readPart(part, entry)
      if (got.status === 'ok') {
        place(state, part, got.value)
        saved.set(part, got.value)
        continue
      }
      if (got.status === 'locked') {
        locked.add(part)
        continue
      }
      if (part.startsWith('r/')) relearn = true
      kept.push(entry)
      if (got.status === 'lost') continue // the key is gone (a restored phone); SecureStore has nothing to match it either
      const spare = good?.parts[part]
      const older = spare && spare.k !== entry.k ? await readPart(part, spare) : { status: 'missing' }
      if (older.status === 'ok') place(state, part, older.value)
      else {
        // The old single row is stale, but far better than nothing.
        const o = await readOld()
        const from = o.status === 'ok' ? partsOf({ ...o.value, records: o.value.records || {} }).get(part) : null
        if (from) place(state, part, from)
        else if (got.status === 'error') {
          readOnly = true
          loadProblem = { kind: 'unreadable', message: NOT_READABLE }
        }
      }
      loadProblem = loadProblem || { kind: 'recovered', message: "Some of your saved data couldn't be read, so an older copy was used. The newest changes may be missing." }
    }
    if (kept.length) manifest = { ...manifest, kept: kept.slice(-50) }

    // Secrets that hadn't made it out of the old row yet.
    if (!manifest.oldDone && (await readOld()).status === 'ok') {
      const parts = partsOf({ ...old.value, records: old.value.records || {} })
      for (const [part, entries] of parts) if (isSealed(part) && !manifest.parts[part]) place(state, part, entries)
    }
    // Ask the sync server for everything again if some of it was lost here.
    if (relearn && state.sync) state.sync = { ...state.sync, cursor: 0 }

    if (!loadProblem) {
      // Everything was just read back, so this list is the new last-good one.
      if (cur.raw !== bak.raw) {
        good = manifest
        AsyncStorage.setItem(GOOD, cur.raw).catch(() => {})
      }
      writing = sweep().catch(() => {}).then(() => (writing = null))
    }
    return state
  }

  // No usable manifest: the first start after updating, or a new install.
  async function loadOld(cur, bak) {
    const old = await readJson(OLD_KEY)
    const broken = cur.status !== 'missing' || bak.status !== 'missing'
    if (broken) {
      // Newer data exists but can't be read now. Show the old copy if there is one, and touch nothing.
      readOnly = true
      loadProblem = { kind: 'unreadable', message: NOT_READABLE }
    } else if (old.status === 'error') {
      readOnly = true
      loadProblem = { kind: 'unreadable', message: NOT_READABLE }
    } else if (old.status === 'bad') {
      // It will never be readable: leave it where it is and start over next to it.
      manifest = { ...manifest, oldDone: true, keepOld: true }
      loadProblem = { kind: 'unreadable', message: "Your saved data was damaged and couldn't be read. Bit Browser started fresh and kept the damaged copy." }
    } else if (old.status === 'missing') manifest = { ...manifest, oldDone: true }
    return old.status === 'ok' ? old.value : {}
  }

  // Delete parts no list mentions (left by a crash). Recent ones may belong to
  // a background check that is saving right now.
  async function sweep() {
    const inUse = new Set([manifest, good].flatMap((m) => [...Object.values(m?.parts || {}), ...(m?.kept || [])]).map((e) => e.k))
    const gone = (await AsyncStorage.getAllKeys()).filter((key) => {
      const m = /^(pixel2\/p\/.+\/([0-9a-z]+)-[0-9a-z]+)\/\d+$/.exec(key)
      return m && !inUse.has(m[1]) && Date.now() - parseInt(m[2], 36) > ORPHAN_AGE
    })
    if (gone.length) await AsyncStorage.multiRemove(gone)
  }

  // ---------- writing ----------

  async function write() {
    const state = getState()
    const version = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
    const now = partsOf(state)
    const next = { ...manifest, v: 2, savedAt: Date.now(), parts: {} }
    const wrote = new Map()
    let secretsSafe = true
    for (const [part, entries] of now) {
      if (manifest.parts[part] && (locked.has(part) || sameEntries(saved.get(part), entries))) {
        next.parts[part] = manifest.parts[part]
        continue
      }
      let text
      if (isSealed(part)) {
        const key = await needSealKey()
        if (!key) {
          // Never write a secret in the open. It stays in memory and is tried again next time.
          secretsSafe = false
          if (manifest.parts[part]) next.parts[part] = manifest.parts[part]
          continue
        }
        text = encryptRecord(key, 'store', part, entries)
      } else text = JSON.stringify(part === 'tabs' ? shortTabs(entries) : entries)
      const k = `${ROOT}p/${part}/${version}`
      const list = pieces(text)
      for (let i = 0; i < list.length; i += 6) await AsyncStorage.multiSet(list.slice(i, i + 6).map((x, j) => [`${k}/${i + j}`, x]))
      next.parts[part] = { k, n: list.length, len: text.length }
      wrote.set(part, entries)
    }
    for (const part of locked) if (manifest.parts[part]) next.parts[part] = manifest.parts[part]
    if (!wrote.size && Object.keys(next.parts).length === Object.keys(manifest.parts).length && manifest.savedAt) return
    await AsyncStorage.setItem(MANIFEST, JSON.stringify(next))
    const before = manifest
    manifest = next
    for (const [part, entries] of wrote) saved.set(part, entries)
    for (const part of [...saved.keys()]) if (!next.parts[part]) saved.delete(part)

    // Tidy up. None of this matters if it fails.
    const inUse = new Set([...Object.values(next.parts), ...Object.values(good?.parts || {}), ...(next.kept || [])].map((e) => e.k))
    const gone = Object.values(before.parts).filter((e) => !inUse.has(e.k)).flatMap((e) => Array.from({ length: e.n }, (_, i) => `${e.k}/${i}`))
    if (gone.length) await AsyncStorage.multiRemove(gone).catch(() => {})
    if (!manifest.oldDone && secretsSafe) await finishOld().catch(() => {})
  }

  // The new parts are in place: read them back, then take the secrets out of the old row.
  async function finishOld() {
    for (const [part, entry] of Object.entries(manifest.parts)) if (!locked.has(part) && (await readPart(part, entry)).status !== 'ok') return
    const old = await readJson(OLD_KEY)
    if (old.status === 'error') return
    if (old.status === 'ok') await AsyncStorage.setItem(OLD_KEY, JSON.stringify(withoutSecrets(old.value)))
    const next = { ...manifest, oldDone: true }
    await AsyncStorage.setItem(MANIFEST, JSON.stringify(next))
    manifest = next
  }

  // Storage is full: the last-good copy and the old row are only safety nets.
  async function makeRoom() {
    const inUse = new Set([...Object.values(manifest.parts), ...(manifest.kept || [])].map((e) => e.k))
    const spare = Object.values(good?.parts || {}).filter((e) => !inUse.has(e.k)).flatMap((e) => Array.from({ length: e.n }, (_, i) => `${e.k}/${i}`))
    good = null
    await AsyncStorage.multiRemove([GOOD, ...spare, ...(manifest.oldDone && manifest.savedAt && !manifest.keepOld ? [OLD_KEY] : [])])
  }

  async function save() {
    try {
      await write()
    } catch (e) {
      if (!/full|quota/i.test(String(e?.message || e))) throw e
      await makeRoom()
      await write()
    }
  }

  /** Write everything that changed. Resolves true when it's all on disk. */
  async function flush() {
    clearTimeout(timer)
    timer = null
    if (readOnly) return false
    while (writing) await writing
    if (!dirty) return !writeProblem
    dirty = false
    firstChange = 0
    let ok = true
    writing = save()
      .then(
        () => {
          retryIn = 15000
          setWriteProblem(null)
        },
        () => {
          ok = false
          dirty = true
          setWriteProblem({ kind: 'writeFailed', message: "Your latest changes couldn't be saved. The phone's storage may be full. Bit Browser keeps trying." })
          clearTimeout(timer)
          timer = setTimeout(flush, retryIn)
          retryIn = Math.min(retryIn * 2, 5 * 60 * 1000)
        }
      )
      .finally(() => (writing = null))
    await writing
    return ok && (dirty ? flush() : true)
  }

  function changed() {
    if (readOnly) return
    dirty = true
    firstChange = firstChange || Date.now()
    clearTimeout(timer)
    timer = setTimeout(flush, Math.max(0, Math.min(SAVE_AFTER, firstChange + SAVE_WITHIN - Date.now())))
  }

  function startFresh() {
    if (!readOnly) return
    readOnly = false
    loadProblem = null
    // Keep pointing at everything that couldn't be read, so it's never swept away.
    const all = [manifest, good].flatMap((m) => [...Object.values(m?.parts || {}), ...(m?.kept || [])])
    manifest = { v: 2, parts: {}, kept: all, oldDone: true, keepOld: true }
    good = null
    saved = new Map()
    changed()
  }

  return { load, flush, changed, problem, readOnly: () => readOnly, startFresh }
}
