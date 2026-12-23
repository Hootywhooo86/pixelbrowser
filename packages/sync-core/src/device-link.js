// Send to device: hand a tab or a small file to one of your own devices, and
// see the tabs you had open on them. Shared by the phone and desktop apps.
//
// It uses the same sync chain, server and end-to-end encryption as normal
// sync (SyncClient), but its own collections and its own cursor. syncOnce
// only looks at the collections it knows, so older apps in the chain skip
// these records. The server sees blobs, never addresses, names or contents.
//
//   link-devices/<device>             "I'm here": { v, name, platform, seenAt }
//   link-items/<device>.<slot>        one sent tab or file, written by the sender
//   link-parts/<device>.<slot>.<n>    a file's contents, in pieces
//   link-acks/<device>                what that device did with items sent to it
//
// The server can't delete single records, so everything has a fixed place
// that is overwritten: each device has SLOTS places, a finished or expired
// item is replaced by an empty record, and the slot is used again.
//
// Receiving never opens or saves anything. Items wait in state.inbox until
// the user answers; a file's contents are only fetched after they accept.
//
// Everything received is checked again here: a sender may be an older, newer
// or misbehaving app.

import { decryptRecord } from './index.js'

export const LINK = Object.freeze({
  FILE_BYTES: 2 * 1024 * 1024, // biggest file
  FILES_WAITING: 3, // files on their way from one device at once
  SLOTS: 20, // items on their way from one device at once
  TAB_TTL: 7 * 24 * 3600e3,
  FILE_TTL: 3 * 24 * 3600e3,
  // 120,000 bytes a piece: about 213,400 characters once encrypted, under the server's 256 KB limit per record.
  PART_BYTES: 120_000,
})
const PARTS_PER_PUSH = 8 // under the server's 8 MB limit per upload
const PART_CHARS = (LINK.PART_BYTES / 3) * 4
const MAX_PARTS = Math.ceil(LINK.FILE_BYTES / LINK.PART_BYTES)
const SEEN_AGAIN = 24 * 3600e3 // tell the others we're still here, daily
const DEVICE_GONE = 45 * 24 * 3600e3
const GRACE = 24 * 3600e3 // clocks differ; a late answer must not touch a slot's next item
const INBOX_MAX = 50
const HISTORY_MAX = 30

const DEVICES = 'link-devices'
const ITEMS = 'link-items'
const PARTS = 'link-parts'
const ACKS = 'link-acks'
const FINAL = ['opened', 'saved', 'dismissed', 'refused']

// ---------- checking what is sent and received ----------

const INVISIBLE = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]/g
const plain = (s, max) => (typeof s === 'string' ? s : '').replace(INVISIBLE, ' ').replace(/\s+/g, ' ').trim().slice(0, max)

/** A web address that's fine to hand over, or ''. Sign-in details in it are dropped. */
export function linkUrl(url) {
  if (typeof url !== 'string' || url.length > 8000) return ''
  try {
    const u = new URL(url)
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return ''
    u.username = ''
    u.password = ''
    return u.href
  } catch {
    return ''
  }
}

// Programs, scripts, installers, shortcuts and documents with macros.
const RUNNABLE =
  /^(exe|com|scr|pif|cpl|msi|msp|msix|appx|appinstaller|bat|cmd|ps1|psm1|psd1|vb|vbs|vbe|js|jse|mjs|wsf|wsh|hta|jar|jnlp|reg|inf|lnk|url|scf|gadget|chm|hlp|dll|sys|drv|ocx|apk|apks|xapk|aab|ipa|app|dmg|pkg|command|terminal|workflow|scpt|sh|bash|zsh|csh|fish|run|bin|out|elf|deb|rpm|snap|flatpak|appimage|desktop|py|pyc|pyw|pl|rb|php|iso|img|vhd|vhdx|docm|dotm|xlsm|xltm|xlam|pptm|potm|ppam|ppsm|sldm|xll|html?|xhtml|mht|mhtml|svg|crx|xpi|mobileconfig|library-ms|search-ms|settingcontent-ms|website|webloc|inetloc|theme|themepack|diagcab)$/i
const RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)$/i

/** A file name that is only ever a name: no folders, no hidden characters, no reserved or hidden names. */
export function safeFileName(name) {
  const last = String(name || '').normalize('NFC').replace(INVISIBLE, '').split(/[\\/]/).pop()
  const clean = last.replace(/[<>:"|?*%]/g, '_').replace(/\s+/g, ' ').replace(/^[.\s~-]+/, '').replace(/[.\s]+$/, '')
  const dot = clean.lastIndexOf('.')
  let base = dot > 0 ? clean.slice(0, dot) : clean
  const ext = dot > 0 ? clean.slice(dot + 1).replace(/[^A-Za-z0-9]/g, '').slice(0, 10) : ''
  base = base.slice(0, 80).trim() || 'file'
  if (RESERVED.test(base.split('.')[0])) base = `_${base}`
  return ext ? `${base}.${ext}` : base
}

/** Programs and scripts can't be sent this way, in either direction. */
export const isRunnable = (name) => {
  const parts = safeFileName(name).split('.')
  return parts.length > 1 && RUNNABLE.test(parts.at(-1))
}

const isBase64 = (s) => typeof s === 'string' && s.length % 4 === 0 && /^[A-Za-z0-9+/]*={0,2}$/.test(s)
const base64Bytes = (s) => (s.length / 4) * 3 - (s.endsWith('==') ? 2 : s.endsWith('=') ? 1 : 0)
const idOk = (s, max = 80) => typeof s === 'string' && s.length > 0 && s.length <= max && /^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(s)
const fraction = (n) => (Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0)

/** A received item record → what we keep, or null if it isn't for us or isn't right. */
function readItem(rec, me, now) {
  const d = rec.data
  if (!d || d.v !== 1 || d.to !== me.id || rec.deviceId === me.id || !idOk(d.id)) return null
  const m = /^(.+)\.(\d{1,2})$/.exec(rec.id)
  if (!m || m[1] !== rec.deviceId) return null
  const ttl = d.kind === 'file' ? LINK.FILE_TTL : LINK.TAB_TTL
  const createdAt = Math.min(Number(d.createdAt) || 0, now)
  const expiresAt = Math.min(Number(d.expiresAt) || 0, createdAt + ttl)
  if (expiresAt <= now) return null
  const item = { id: d.id, key: rec.id, from: rec.deviceId, fromName: plain(d.fromName, 40) || 'Another device', kind: d.kind, createdAt, expiresAt }
  if (d.kind === 'tab') {
    const url = linkUrl(d.url)
    if (!url) return { ...item, bad: true }
    return { ...item, url, title: plain(d.title, 200) || url, scroll: fraction(d.scroll), private: d.private === true }
  }
  if (d.kind === 'file') {
    const size = Number(d.size)
    const parts = Number(d.parts)
    if (!Number.isInteger(size) || size < 1 || size > LINK.FILE_BYTES || parts !== Math.ceil(size / LINK.PART_BYTES) || !Number.isInteger(d.since) || d.since < 0 || isRunnable(d.name)) return { ...item, parts: Math.min(MAX_PARTS, Math.max(0, parts | 0)), bad: true }
    return { ...item, name: safeFileName(d.name), size, parts, since: d.since }
  }
  return null // a newer kind of item: leave it alone
}

// ---------- state ----------
// Plain JSON the app saves. File contents waiting to go out are kept
// separately, through `blobs`, because they're too big for settings storage.

export function linkState(saved) {
  const s = saved && typeof saved === 'object' ? saved : {}
  return {
    chain: s.chain || '', // which sync chain this belongs to
    cursor: Number(s.cursor) || 0,
    seenAt: Number(s.seenAt) || 0, // when we last said we're here…
    seenAs: s.seenAs || '', // …and under what name
    devices: s.devices && typeof s.devices === 'object' ? s.devices : {}, // id -> { name, platform, seenAt }
    inbox: Array.isArray(s.inbox) ? s.inbox : [],
    sent: Array.isArray(s.sent) ? s.sent : [],
    acks: s.acks && typeof s.acks === 'object' ? s.acks : {}, // item id -> { s: state, exp }
    acksPushed: s.acksPushed || '{}',
    clear: Array.isArray(s.clear) ? s.clear : [], // slots to empty on the server: [{ key, parts, id }]
  }
}

/** What may be written to storage: a private tab that hasn't gone out yet only exists in memory. */
export const savable = (state) => ({ ...state, sent: state.sent.filter((x) => !(x.private && x.url)) })

/** Devices you can send to, most recently seen first. Only apps that can receive are here. */
export function linkDevices(state, { me, now = Date.now() }) {
  return Object.entries(state.devices || {})
    .filter(([id, d]) => id !== me && now - d.seenAt < DEVICE_GONE)
    .map(([id, d]) => ({ id, name: d.name, platform: d.platform, seenAt: d.seenAt }))
    .sort((a, b) => b.seenAt - a.seenAt)
}

/** Items waiting for an answer on this device, oldest first. */
export const linkInbox = (state, { now = Date.now() } = {}) => (state.inbox || []).filter((i) => i.expiresAt > now)

const occupied = (x) => !x.cleared
function freeSlot(state) {
  const used = new Set(state.sent.filter(occupied).map((x) => x.slot))
  for (let i = 0; i < LINK.SLOTS; i++) if (!used.has(i)) return i
  throw new Error('Too many things are waiting to be received. Open Bit Browser on the other device, or cancel some.')
}

function queue(state, { me, to, id, now }, item) {
  const device = state.devices[to]
  if (!device || to === me.id) throw new Error('Pick one of your other devices.')
  if (!idOk(id)) throw new Error('Could not send that.')
  const slot = freeSlot(state)
  const row = { id, slot, to, toName: device.name, createdAt: now, state: 'queued', ...item }
  state.sent = trimSent([...state.sent, row])
  return row
}
const trimSent = (sent) => {
  const extra = sent.length - HISTORY_MAX
  let dropped = 0
  return extra > 0 ? sent.filter((x) => occupied(x) || dropped++ >= extra) : sent
}

/**
 * Queue a tab. scroll is how far down the page, 0 to 1 (screens differ).
 * Only call this for a private tab when the user chose Send on that tab, and
 * say so with fromPrivate: its address is then forgotten here once it's sent.
 */
export function sendTab(state, { me, to, id, url, title = '', scroll = 0, fromPrivate = false, now = Date.now() }) {
  const clean = linkUrl(url)
  if (!clean || clean.length > 8000) throw new Error('Only web pages (http or https) can be sent.')
  return queue(state, { me, to, id, now }, { kind: 'tab', url: clean, title: plain(title, 200) || clean, scroll: fraction(scroll), private: !!fromPrivate, expiresAt: now + LINK.TAB_TTL })
}

/** Check a file before reading or sending it. Returns the cleaned name; throws a message for the user. */
export function checkFile({ name, size }) {
  if (isRunnable(name)) throw new Error("Programs, scripts and web page files can't be sent this way.")
  if (!(size > 0)) throw new Error('That file is empty.')
  if (size > LINK.FILE_BYTES) throw new Error(`That file is too big. The limit is ${LINK.FILE_BYTES / 1024 / 1024} MB.`)
  return safeFileName(name)
}

/** Queue a file. The app must have saved its contents (base64) with blobs.put(id, base64) first. */
export function sendFile(state, { me, to, id, name, size, now = Date.now() }) {
  const clean = checkFile({ name, size })
  if (state.sent.filter((x) => x.kind === 'file' && occupied(x)).length >= LINK.FILES_WAITING) throw new Error(`Only ${LINK.FILES_WAITING} files can wait at once. Accept or cancel one first.`)
  return queue(state, { me, to, id, now }, { kind: 'file', name: clean, size, parts: Math.ceil(size / LINK.PART_BYTES), expiresAt: now + LINK.FILE_TTL })
}

/** Take back something that hasn't been answered yet. */
export function cancelSent(state, id) {
  const x = state.sent.find((s) => s.id === id)
  if (!x || !occupied(x) || FINAL.includes(x.state)) return false
  x.state = 'cancelled'
  return true
}

/** The user answered an item: 'opened', 'saved' or 'dismissed'. Returns the item, or null if it's gone. */
export function answerItem(state, id, answer) {
  if (!FINAL.includes(answer)) throw new Error('Unknown answer.')
  const item = state.inbox.find((i) => i.id === id)
  if (!item) return null
  finish(state, item, answer)
  return item
}

function finish(state, item, answer) {
  state.inbox = state.inbox.filter((i) => i.id !== item.id)
  state.acks = { ...state.acks, [item.id]: { s: answer, exp: item.expiresAt } }
  if (!state.clear.some((c) => c.id === item.id)) state.clear = [...state.clear, { key: item.key, parts: item.parts || 0, id: item.id }]
}

// ---------- talking to the server ----------

/** Like SyncClient.pull, but only our collections, and it notices a server that started over. */
async function pullLink(client, since, collections, onRecord) {
  let cursor = since
  for (;;) {
    // Servers without the filter ignore it and send everything; we skip the rest.
    const res = await client.fetch(client.url(`/records?since=${encodeURIComponent(cursor)}&collections=${collections.join(',')}`), { headers: client.headers() })
    if (!res.ok) throw new Error(`Couldn't check for things sent to this device (${res.status}).`)
    const page = await res.json()
    if (page.seq < cursor) return { seq: page.seq, restarted: true }
    for (const r of page.records || []) {
      if (!collections.includes(r.collection)) continue
      let rec
      try {
        rec = decryptRecord(client.encKey, r.collection, r.id, r.blob)
      } catch {
        continue // not written with this code
      }
      if (rec && rec.id === r.id && onRecord(r.collection, rec) === false) return { seq: page.seq }
    }
    cursor = page.seq
    if (!page.more) return { seq: cursor }
  }
}

// Apply what the server sent. Runs twice: on the round's copy, and on the
// live state afterwards (which the user may have changed meanwhile).
function applyPulled(state, records, me, now) {
  for (const [collection, rec] of records) {
    if (collection === DEVICES) {
      if (rec.id === me.id || rec.deviceId !== rec.id || !idOk(rec.id)) continue
      const devices = { ...state.devices }
      if (rec.deleted || !rec.data) delete devices[rec.id]
      else devices[rec.id] = { name: plain(rec.data.name, 40) || 'Device', platform: plain(rec.data.platform, 20), seenAt: Math.min(Number(rec.data.seenAt) || 0, now) }
      state.devices = devices
    } else if (collection === ITEMS) {
      // Whatever was in this slot before is replaced (cancelled, expired or reused).
      if (rec.id.startsWith(`${me.id}.`)) continue
      const id = rec.data?.id
      state.inbox = state.inbox.filter((i) => i.key !== rec.id || i.id === id)
      state.clear = state.clear.filter((c) => c.key !== rec.id || c.id === id)
      if (rec.deleted) continue
      const item = readItem(rec, me, now)
      if (!item) continue
      const answered = state.acks[item.id]?.s
      // Answered before, but uploaded again after a dropped connection: just empty it.
      if (FINAL.includes(answered)) {
        finish(state, item, answered)
        continue
      }
      if (item.bad) finish(state, item, 'refused')
      else {
        state.inbox = [...state.inbox.filter((i) => i.id !== item.id), item].slice(-INBOX_MAX)
        state.acks = { ...state.acks, [item.id]: { s: 'delivered', exp: item.expiresAt } }
      }
    } else if (collection === ACKS && rec.id !== me.id && rec.deviceId === rec.id) {
      const acks = rec.data?.acks || {}
      state.sent = state.sent.map((x) => {
        const a = x.to === rec.id && Object.hasOwn(acks, x.id) ? acks[x.id]?.s : null
        if (a === 'delivered' && x.state === 'sent') return { ...x, state: 'delivered' }
        // The receiver empties the slot in the same upload as its answer.
        if (FINAL.includes(a) && !FINAL.includes(x.state)) return forget({ ...x, state: a, cleared: true })
        return x
      })
    }
  }
  // Time's up: received items leave (and are emptied), old answers are dropped.
  for (const i of state.inbox.filter((x) => x.expiresAt <= now)) {
    state.inbox = state.inbox.filter((x) => x !== i)
    if (now < i.expiresAt + GRACE) state.clear = [...state.clear.filter((c) => c.id !== i.id), { key: i.key, parts: i.parts || 0, id: i.id }]
  }
  state.acks = Object.fromEntries(Object.entries(state.acks).filter(([, a]) => a.exp + GRACE > now))
  state.sent = state.sent.map((x) => (occupied(x) && x.expiresAt <= now && x.state !== 'cancelled' && x.state !== 'expired' ? { ...x, state: 'expired' } : x))
}

// A private tab's address isn't kept once it's gone.
const forget = (x) => (x.private && x.url ? { ...x, url: '', title: 'Private tab' } : x)

const emptied = (key, parts, now) => [
  { collection: ITEMS, id: key, updatedAt: now, deleted: true },
  ...Array.from({ length: parts }, (_, n) => ({ collection: PARTS, id: `${key}.${n}`, updatedAt: now, deleted: true })),
]

/**
 * One round: fetch what's new, then upload what's waiting.
 *
 * @param {object} opts
 * @param {SyncClient} opts.client
 * @param {object} opts.state  from linkState(); not changed
 * @param {{ id: string, name: string, platform: string }} opts.me
 * @param {{ get(id): Promise<string|null> }} opts.blobs  contents of files waiting to go out, base64
 * @returns {Promise<{ commit(live): object[], done: string[] }>}
 *   commit applies the round to the live state, and returns items that just
 *   arrived. `done` are file ids whose saved contents can be deleted.
 */
export async function linkRound({ client, state: live, me, blobs, now = Date.now() }) {
  const state = linkState(JSON.parse(JSON.stringify(live)))
  const reset = state.chain !== client.chainId
  if (reset) Object.assign(state, linkState({ chain: client.chainId }))

  const pulled = []
  const collect = (collection, rec) => void pulled.push([collection, rec])
  let page = await pullLink(client, state.cursor, [DEVICES, ITEMS, ACKS], collect)
  // The server's data was wiped or replaced: read it from the start and say hello again.
  const restarted = !!page.restarted
  if (restarted) {
    pulled.length = 0
    page = await pullLink(client, 0, [DEVICES, ITEMS, ACKS], collect)
  }
  applyPulled(state, pulled, me, now)

  const pushed = { sent: {}, cleared: [], clear: [], acks: null, seen: null }
  const small = []

  const seenAs = `${me.name}|${me.platform}`
  if (restarted || state.seenAs !== seenAs || now - state.seenAt > SEEN_AGAIN) {
    small.push({ collection: DEVICES, id: me.id, updatedAt: now, data: { v: 1, name: plain(me.name, 40) || 'Device', platform: plain(me.platform, 20), seenAt: now } })
    pushed.seen = seenAs
  }
  const acks = JSON.stringify(state.acks)
  for (const c of state.clear) {
    small.push(...emptied(c.key, c.parts, now))
    pushed.clear.push(c.id)
  }
  if (acks !== state.acksPushed || (restarted && acks !== '{}')) {
    small.push({ collection: ACKS, id: me.id, updatedAt: now, data: { v: 1, acks: state.acks } })
    pushed.acks = acks
  }
  for (const x of state.sent.filter(occupied)) {
    if (x.state === 'cancelled' || (x.state === 'expired' && !x.emptied)) {
      small.push(...emptied(`${me.id}.${x.slot}`, x.parts || 0, now))
      pushed.cleared.push(x.id)
    }
  }
  if (small.length) await client.push(small)

  for (const x of state.sent.filter((s) => occupied(s) && s.state === 'queued')) {
    const key = `${me.id}.${x.slot}`
    const base = { v: 1, id: x.id, to: x.to, fromName: plain(me.name, 40), kind: x.kind, createdAt: x.createdAt, expiresAt: x.expiresAt }
    if (x.kind === 'tab') {
      await client.push([{ collection: ITEMS, id: key, updatedAt: now, data: { ...base, url: x.url, title: x.title, scroll: x.scroll, private: !!x.private } }])
      pushed.sent[x.id] = 'sent'
      continue
    }
    const b64 = await blobs?.get(x.id).catch(() => null)
    if (!b64 || !isBase64(b64) || base64Bytes(b64) !== x.size) {
      pushed.sent[x.id] = 'failed'
      continue
    }
    // Contents first, then the item, so nobody sees a file that isn't there
    // yet. `since` says where in the chain the contents start.
    let since = null
    for (let i = 0; i < x.parts; i += PARTS_PER_PUSH) {
      const batch = []
      for (let n = i; n < Math.min(x.parts, i + PARTS_PER_PUSH); n++) batch.push({ collection: PARTS, id: `${key}.${n}`, updatedAt: now, data: { m: x.id, n, d: b64.slice(n * PART_CHARS, (n + 1) * PART_CHARS) } })
      const { seq } = await client.push(batch)
      since ??= seq - batch.length
    }
    await client.push([{ collection: ITEMS, id: key, updatedAt: now, data: { ...base, name: x.name, size: x.size, parts: x.parts, since } }])
    pushed.sent[x.id] = 'sent'
  }

  return {
    done: Object.keys(pushed.sent).concat(pushed.cleared),
    commit(target) {
      if (target.chain !== client.chainId) Object.assign(target, linkState({ chain: client.chainId }))
      const had = new Set(target.inbox.map((i) => i.id))
      applyPulled(target, pulled, me, now)
      target.cursor = page.seq
      if (pushed.seen) Object.assign(target, { seenAs: pushed.seen, seenAt: now })
      if (pushed.acks) target.acksPushed = pushed.acks
      target.clear = target.clear.filter((c) => !pushed.clear.includes(c.id))
      target.sent = trimSent(
        target.sent.map((x) => {
          if (pushed.cleared.includes(x.id)) return forget(x.state === 'cancelled' ? { ...x, cleared: true } : { ...x, emptied: true })
          if (!pushed.sent[x.id]) return x
          if (pushed.sent[x.id] === 'failed') return { ...x, state: 'failed', cleared: true }
          return forget(x.state === 'queued' ? { ...x, state: 'sent' } : x)
        }).map((x) => (x.emptied && !x.cleared && now > x.expiresAt + GRACE ? { ...x, cleared: true } : x))
      )
      return target.inbox.filter((i) => !had.has(i.id))
    },
  }
}

/**
 * Fetch an accepted file's contents: base64. Call only after the user said yes.
 * Every piece is encrypted for this chain, and names its file and place.
 */
export async function fetchFile({ client, item }) {
  if (item?.kind !== 'file') throw new Error('That is not a file.')
  const parts = new Array(item.parts)
  let got = 0
  await pullLink(client, item.since, [PARTS], (_c, rec) => {
    const m = /^(.+)\.(\d{1,3})$/.exec(rec.id)
    const n = Number(m?.[2])
    if (m?.[1] !== item.key || rec.deleted || rec.data?.m !== item.id || rec.data.n !== n || !(n < item.parts) || !isBase64(rec.data.d)) return true
    if (parts[n] === undefined) got += 1
    parts[n] = rec.data.d
    return got < item.parts
  })
  const b64 = parts.join('')
  if (got < item.parts || !isBase64(b64) || base64Bytes(b64) !== item.size) throw new Error('This file is no longer available. Ask for it to be sent again.')
  return b64
}

/** Leaving the chain: take our name off the others' lists. */
export async function unlink({ client, me, now = Date.now() }) {
  await client.push([{ collection: DEVICES, id: me.id, updatedAt: now, deleted: true }])
}

// ---------- pick up where you left off ----------

/**
 * Recent tabs from your other devices, from the normal synced 'tabs' records
 * ({ [deviceId]: record }). Private tabs are never in those.
 * Returns [{ deviceId, deviceName, updatedAt, tabs: [{ url, title }] }].
 */
export function pickUpTabs(records, { me, now = Date.now(), perDevice = 5, maxAge = 14 * 24 * 3600e3 }) {
  return Object.values(records || {})
    .filter((r) => r && !r.deleted && r.id !== me && r.data && Array.isArray(r.data.tabs) && now - r.updatedAt < maxAge)
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .map((r) => {
      const seen = new Set()
      const tabs = r.data.tabs
        .map((t, i) => ({ t: t || {}, i }))
        .filter(({ t }) => !t.private)
        // Last used first; older apps don't say, so then the newest tab first.
        .sort((a, b) => (Number(b.t.at) || 0) - (Number(a.t.at) || 0) || b.i - a.i)
        .map(({ t }) => ({ url: linkUrl(t.url), title: plain(t.title, 200) }))
        .filter((t) => t.url && !seen.has(t.url) && seen.add(t.url))
        .slice(0, perDevice)
        .map((t) => ({ url: t.url, title: t.title || t.url }))
      return { deviceId: r.id, deviceName: plain(r.data.deviceName, 40) || 'Another device', updatedAt: r.updatedAt, tabs }
    })
    .filter((d) => d.tabs.length)
}

// ---------- scroll position (runs in the page) ----------

export const READ_SCROLL_JS = `(() => { const h = Math.max(document.documentElement.scrollHeight, document.body ? document.body.scrollHeight : 0) - innerHeight; return h > 0 ? Math.min(1, Math.max(0, scrollY / h)) : 0 })()`

export const restoreScrollJS = (scroll) =>
  `(() => { const f = ${fraction(Number(scroll))}; if (!f) return false; let n = 0; const go = () => { const h = Math.max(document.documentElement.scrollHeight, document.body ? document.body.scrollHeight : 0) - innerHeight; if (scrollY < 5) scrollTo(0, f * h); if (++n < 4 && scrollY < 5) setTimeout(go, 500) }; go(); return true })()`

/** "2 days ago" is the app's job; this is the short state of a sent item. */
export const SENT_TEXT = Object.freeze({
  queued: 'Waiting to send', sent: 'Sent', delivered: 'Delivered', opened: 'Opened', saved: 'Saved', dismissed: 'Dismissed',
  refused: 'Not accepted', expired: 'Expired', cancelled: 'Cancelled', failed: "Couldn't be sent",
})
