// Phone side of end-to-end encrypted sync. Same protocol and merge as
// desktop (both use syncOnce from @pixelbrowser/sync-core).

import { SyncClient, createSyncCode, isValidSyncCode, normalizeSyncCode, syncOnce } from '@pixelbrowser/sync-core'
import { PROVIDERS } from '@pixelbrowser/ai-core'
import { getState, update, getSecret, setSecret, onLocalChange, liveRecords, trimHistory } from './store'
import { secretForSync, staysHome, prepareSecretsForSync, applyRemotePasswords } from './passwords'
import './totp' // 2FA codes register themselves with passwords.js
import { listShares, syncShares } from './sharing'
import { applyRemoteShields } from './shields'
import { applyRemoteTheme } from './theme'
import { mergeRemoteXp } from './xp'
import { applyRemoteSiteSettings } from './site-settings'

let running = null
let debounce = null
let timer = null

async function client() {
  const s = getState()
  return new SyncClient({ server: s.sync.server, code: await getSecret('syncCode'), deviceId: s.deviceId })
}

async function startChain(server, code) {
  await running // a round for the old chain must not write into the new one
  await setSecret('syncCode', code)
  update((s) => Object.assign(s.sync, { server: server.trim(), enabled: true, cursor: 0, lastPushedAt: 0, error: '', retry: [], keysSent: false }))
  prepareSecretsForSync()
  await syncNow()
}

export async function createChain(server) {
  const code = createSyncCode()
  await startChain(server, code)
  return code
}

export async function joinChain(server, code) {
  if (!isValidSyncCode(code)) throw new Error('That sync code is not valid. Check the 24 words.')
  await startChain(server, normalizeSyncCode(code))
}

// Things to finish while the sync code still works (device-link.js signs off).
const leaving = new Set()
export const beforeLeave = (fn) => leaving.add(fn)

export async function leaveChain({ wipe = false } = {}) {
  await running
  for (const fn of leaving) await fn()
  if (wipe) await (await client()).wipe().catch(() => {})
  await setSecret('syncCode', '')
  update((s) => Object.assign(s.sync, { enabled: false, cursor: 0, lastPushedAt: 0 }))
}

export function showCode() {
  return getSecret('syncCode')
}

/** Sync now: your own devices first, then family shares. Never throws; errors land in state.sync.error. */
export function syncNow() {
  const s = getState()
  const personal = s.sync.enabled && s.sync.server
  if (!personal && !listShares().length) return Promise.resolve()
  if (running) return running
  running = (async () => {
    try {
      if (personal) await syncPersonal()
    } catch (err) {
      update((st) => (st.sync.error = err.message))
    }
    await syncShares()
  })().finally(() => (running = null))
  return running
}

const isKeys = (collection, r) => collection === 'settings' && r.id === 'ai-keys'

/** Upload AI keys once after "Sync AI keys" is turned on, even if they didn't change since. */
const keysDue = (s) => s.sync.syncKeys && !s.sync.keysSent

async function aiKeys() {
  const keys = {}
  for (const id of Object.keys(PROVIDERS)) {
    const k = await getSecret(`apiKey:${id}`)
    if (k) keys[id] = k
  }
  return keys
}

async function syncPersonal() {
  await applyRemotePasswords().catch(() => {})
  const s = getState()
  const data = Object.fromEntries(Object.entries(s.records).map(([c, recs]) => [c, { ...recs }])) // syncOnce edits the maps
  const { resend = [], retry = [] } = s.sync
  const sendKeys = keysDue(s)
  const { syncKeys } = s.sync
  const result = await syncOnce({
    client: await client(),
    data,
    deviceId: s.deviceId,
    cursor: s.sync.cursor,
    lastPushedAt: s.sync.lastPushedAt,
    skip: (collection, r) => (isKeys(collection, r) && !syncKeys) || staysHome(collection, r),
    expand: (collection, r) => (isKeys(collection, r) ? aiKeys() : secretForSync(collection, r)),
    force: (collection, r) => resend.includes(collection) || retry.includes(`${collection}/${r.id}`) || (sendKeys && isKeys(collection, r)),
  })
  update((st) => {
    // Keep anything this device wrote during the round.
    for (const collection of result.changed) {
      const next = { ...getState().records[collection] }
      for (const [id, r] of Object.entries(data[collection])) if (!next[id] || next[id].updatedAt <= r.updatedAt) next[id] = r
      st.records[collection] = collection === 'history' ? trimHistory(next) : next
    }
    Object.assign(st.sync, { cursor: result.cursor, lastPushedAt: result.lastPushedAt, lastSyncAt: Date.now(), error: '', keysSent: !!syncKeys })
    // Secrets the phone couldn't read just now are sent next time.
    st.sync.retry = result.failed.slice(0, 500)
    st.sync.resend = (st.sync.resend || []).filter((c) => !resend.includes(c))
  })
  await applyRemotePasswords().catch(() => {})
  if (result.changed.includes('settings')) await applyRemoteSettings()
  await applyRemoteKeys()
}

/** AI keys from another device go into SecureStore, never stay in the record. */
async function applyRemoteKeys() {
  const s = getState()
  const rec = s.records.settings['ai-keys']
  if (!rec?.data || rec.deleted || rec.data.stripped) return
  if (rec.deviceId !== s.deviceId) {
    if (!s.sync.syncKeys) return
    for (const [id, k] of Object.entries(rec.data)) if (PROVIDERS[id] && k) await setSecret(`apiKey:${id}`, k)
  }
  update((st) => {
    const cur = st.records.settings['ai-keys']
    if (cur?.updatedAt === rec.updatedAt) cur.data = { stripped: true }
  })
}

async function applyRemoteSettings() {
  const s = getState()
  const rec = s.records.settings.ai
  if (rec && !rec.deleted && rec.deviceId !== s.deviceId && rec.updatedAt > s.updatedAt.ai) {
    update((st) => {
      st.ai = { provider: rec.data.provider, providers: rec.data.providers || {} }
      st.updatedAt.ai = rec.updatedAt
    })
  }
  const search = s.records.settings.search
  if (search && !search.deleted && search.deviceId !== s.deviceId && search.updatedAt > (s.updatedAt.search || 0)) {
    update((st) => {
      st.searchEngine = search.data.engine
      st.customSearchUrl = search.data.customUrl || ''
      st.updatedAt.search = search.updatedAt
    })
  }
  await applyRemoteShields().catch(() => {})
  mergeRemoteXp()
  applyRemoteSiteSettings()
  await applyRemoteTheme().catch(() => {})
}

export function startSync() {
  applyRemoteKeys().catch(() => {})
  // Versions up to 0.6.5 could upload passwords as empty records after leaving
  // and rejoining. Send the real ones once.
  if (!getState().sync.healed) {
    if (getState().sync.enabled) prepareSecretsForSync()
    update((s) => (s.sync.healed = true))
  }
  onLocalChange(() => {
    clearTimeout(debounce)
    debounce = setTimeout(() => syncNow(), 5000)
  })
  clearInterval(timer)
  timer = setInterval(() => syncNow(), 2 * 60 * 1000)
  syncNow()
}

export function remoteTabs() {
  const me = getState().deviceId
  return liveRecords('tabs')
    .filter((r) => r.id !== me)
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .map((r) => ({ deviceName: r.data.deviceName, tabs: r.data.tabs || [] }))
}
