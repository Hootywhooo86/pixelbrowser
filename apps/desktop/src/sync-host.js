// Desktop side of end-to-end encrypted sync: memory, history, open tabs and
// AI settings travel between your devices; the server only sees ciphertext.

const QRCode = require('qrcode')
const { SyncClient, createSyncCode, isValidSyncCode, syncOnce, syncQrPayload } = require('@pixelbrowser/sync-core')
const store = require('./store')

const AUTO_SYNC_MS = 2 * 60 * 1000
let timer = null
let debounce = null
let running = null
let lastError = ''
let listeners = new Set()

function cfg() {
  return store.settings.data.sync
}

function code() {
  return store.secrets.get('syncCode')
}

function status() {
  return {
    enabled: !!code(),
    server: cfg().server,
    lastSyncAt: cfg().lastSyncAt,
    syncKeys: !!cfg().syncKeys,
    error: lastError,
    deviceName: store.settings.data.deviceName,
  }
}

function onChange(fn) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

function notify(changedCollections = []) {
  for (const fn of listeners) fn({ status: status(), changed: changedCollections })
}

function client() {
  return new SyncClient({ server: cfg().server, code: code(), deviceId: store.settings.data.deviceId })
}

// ---------- passwords, addresses, cards and 2FA codes ----------
// Their records only say { stripped: true }; the real data is read from the
// vault when it's uploaded. (vault.js needs store.js first, so it's loaded late.)

const vault = () => require('./vault')
const SECRETS = {
  passwords: { on: 'syncPasswords', get: (id) => vault().getLogin(id) },
  addresses: { on: 'syncPasswords', get: (id) => vault().listAddresses().find((x) => x.id === id) },
  cards: { on: 'syncCards', get: (id) => vault().listCards().find((x) => x.id === id) },
  totp: { on: 'syncPasswords', get: (id) => vault().getTotp(id) },
}
const isOn = (c) => !!store.settings.data.vault?.[SECRETS[c].on]

/** The real data behind a stripped record, or null if this computer doesn't have it. */
function expand(collection, r) {
  const v = SECRETS[collection]?.get(r.id)
  // A newer version exists on another device but never got here: ours would undo it.
  if (!v || (r.deviceId !== store.settings.data.deviceId && (v.updatedAt || 0) < r.updatedAt)) return null
  const { id, ...data } = v
  return data
}

/** Make sure every saved secret has a record, and upload them all with the next sync. */
function prepareSecrets() {
  const me = store.settings.data.deviceId
  const on = Object.keys(SECRETS).filter(isOn)
  for (const c of on) {
    const saved = c === 'passwords' ? vault().loginIndex() : c === 'cards' ? vault().cardIndex() : c === 'totp' ? vault().totpIndex() : vault().listAddresses()
    for (const { id, updatedAt = 1 } of saved) {
      const r = store.records.data[c][id]
      // Keep the time it was really saved, so a newer edit from another device still wins.
      if (!r || updatedAt > r.updatedAt) store.records.data[c][id] = { id, updatedAt, deviceId: me, deleted: false, data: { stripped: true } }
    }
  }
  cfg().resend = on
  store.records.save()
}

async function qrFor(c) {
  return QRCode.toDataURL(syncQrPayload(c, cfg().server), { margin: 1, scale: 6, color: { dark: '#0b0b16', light: '#f4f1ff' } })
}

async function startChain(server, c) {
  await running // a round for the old chain must not write into the new one
  cfg().server = server.trim()
  store.secrets.set('syncCode', c)
  Object.assign(cfg(), { cursor: 0, lastPushedAt: 0, retry: [] })
  prepareSecrets()
  store.settings.save()
  await syncNow()
}

async function create(server) {
  const c = createSyncCode()
  await startChain(server, c)
  return { code: c, qr: await qrFor(c) }
}

async function join(server, c) {
  if (!isValidSyncCode(c)) throw new Error('That sync code is not valid. Check the 24 words.')
  await startChain(server, c.trim().toLowerCase().replace(/\s+/g, ' '))
  return status()
}

async function showCode() {
  const c = code()
  if (!c) return null
  return { code: c, qr: await qrFor(c) }
}

async function leave({ wipe = false } = {}) {
  await running
  if (wipe && code()) await client().wipe().catch(() => {})
  store.secrets.set('syncCode', '')
  cfg().cursor = 0
  cfg().lastPushedAt = 0
  store.settings.save()
  notify()
}

/** Called by the app whenever local data changes. */
function schedule() {
  if (!code()) return
  clearTimeout(debounce)
  debounce = setTimeout(() => syncNow().catch(() => {}), 5000)
}

function syncNow() {
  if (!code() || !cfg().server) return Promise.resolve(status())
  if (running) return running
  running = (async () => {
    try {
      const { resend = [], retry = [] } = cfg()
      const result = await syncOnce({
        client: client(),
        data: store.records.data,
        deviceId: store.settings.data.deviceId,
        cursor: cfg().cursor,
        lastPushedAt: cfg().lastPushedAt,
        skip: (collection, r) => (collection === 'settings' && r.id === 'ai-keys' && !cfg().syncKeys) || (!!SECRETS[collection] && !r.deleted && !isOn(collection)),
        expand,
        force: (collection, r) => resend.includes(collection) || retry.includes(`${collection}/${r.id}`),
      })
      cfg().resend = []
      cfg().retry = result.failed.slice(0, 500) // couldn't be read just now; sent next time
      cfg().cursor = result.cursor
      cfg().lastPushedAt = result.lastPushedAt
      cfg().lastSyncAt = Date.now()
      lastError = ''
      store.records.save()
      store.settings.save()
      notify(result.changed)
    } catch (err) {
      lastError = err.message
      notify()
    } finally {
      running = null
    }
    return status()
  })()
  return running
}

function start() {
  // Versions up to 0.6.5 could upload passwords as empty records after leaving
  // and rejoining. Send the real ones once.
  if (!cfg().healed) {
    if (code()) prepareSecrets()
    cfg().healed = true
    store.settings.save()
  }
  clearInterval(timer)
  timer = setInterval(() => syncNow().catch(() => {}), AUTO_SYNC_MS)
  syncNow().catch(() => {})
}

/** Tabs open on other devices, newest first. */
function remoteTabs() {
  const me = store.settings.data.deviceId
  return store
    .liveRecords('tabs')
    .filter((r) => r.id !== me)
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .map((r) => ({ deviceName: r.data.deviceName, updatedAt: r.updatedAt, tabs: r.data.tabs }))
}

module.exports = { status, create, join, showCode, leave, schedule, syncNow, start, onChange, remoteTabs }
