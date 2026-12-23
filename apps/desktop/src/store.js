// Local storage for the desktop app. Everything lives in the user's profile
// folder. Secrets (API keys, the sync code) are encrypted with the OS
// keychain through Electron's safeStorage.

const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')
const { app, safeStorage } = require('electron')

function dir() {
  return app.getPath('userData')
}

// Files that couldn't be read at startup: [{ file, backup }] (backup = where the original was kept).
const problems = []

/** A name next to `file` that isn't taken: x.json.bak, x.json.2.bak, … */
function backupName(file) {
  let name = `${file}.bak`
  for (let i = 2; fs.existsSync(name); i++) name = `${file}.${i}.bak`
  return name
}

class JsonFile {
  constructor(name, defaults) {
    this.file = path.join(dir(), name)
    this.timer = null
    this.unread = false // the file on disk holds something we couldn't read
    this.data = structuredClone(defaults)
    let text
    try {
      text = fs.readFileSync(this.file, 'utf8')
      const saved = JSON.parse(text)
      if (!saved || typeof saved !== 'object' || Array.isArray(saved)) throw new Error('not a JSON object')
      Object.assign(this.data, saved)
    } catch (err) {
      if (err.code === 'ENOENT') return
      this.unread = true
      console.error(`Couldn't read ${this.file}: ${err.message}`)
      this.keepUnread()
    }
  }

  /** Move a file we couldn't read out of the way. It's never overwritten; throws if it can't be moved. */
  keepUnread() {
    if (!this.unread) return
    const backup = backupName(this.file)
    try {
      fs.renameSync(this.file, backup)
    } catch (err) {
      if (err.code !== 'ENOENT') {
        if (!this.stuck) problems.push((this.stuck = { file: this.file, backup: '' }))
        return
      }
    }
    this.unread = false
    if (this.stuck) this.stuck.backup = backup
    else problems.push({ file: this.file, backup })
  }

  save() {
    clearTimeout(this.timer)
    this.timer = setTimeout(() => this.flush(), 300)
  }

  flush() {
    clearTimeout(this.timer)
    this.keepUnread()
    if (this.unread) return // still can't be read or moved: leave it alone
    const tmp = `${this.file}.tmp`
    fs.mkdirSync(path.dirname(this.file), { recursive: true })
    // On disk before the rename, or a power cut could leave an empty file.
    const fd = fs.openSync(tmp, 'w')
    try {
      fs.writeFileSync(fd, JSON.stringify(this.data))
      fs.fsyncSync(fd)
    } finally {
      fs.closeSync(fd)
    }
    fs.renameSync(tmp, this.file)
  }
}

const settings = new JsonFile('pixel-settings.json', {
  deviceId: crypto.randomUUID(),
  deviceName: `${process.platform === 'darwin' ? 'Mac' : process.platform === 'win32' ? 'Windows PC' : 'Linux PC'}`,
  ai: { provider: 'anthropic', providers: {} }, // providers[id] = { model, baseUrl }
  memoryEnabled: true,
  aiEnabled: true, // the AI slider; off = nothing is sent to any AI (per device, never synced)
  searchEngine: 'duckduckgo',
  autoUpdate: true,
  customSearchUrl: '',
  sync: { server: '', cursor: 0, lastPushedAt: 0, lastSyncAt: 0, syncKeys: false },
  updatedAt: { ai: 0 },
  // v0.3
  shields: {
    enabled: true,
    lists: { easylist: true, easyprivacy: true, ublock: true, ublockQuick: true, peterlowe: true, annoyances: false, cookies: false },
    regional: [], // extra regional list ids (see shields.js)
    siteOff: {}, // host -> true when Shields are down for that site (synced)
    totals: { ads: 0, trackers: 0 },
    lastUpdate: 0,
    updatedAt: 0,
  },
  autoplay: 'muted', // 'off' | 'muted' | 'on' (applies after a restart)
  theme: { id: 'bit', custom: null, skin: 'classic', updatedAt: 0 },
  sounds: false, // retro sound effects, off by default
  privacy: { doh: 'automatic', dohCustom: '', panicRange: '1h' },
  privateLock: { enabled: false, pin: '', minutes: 5 }, // pin = salted hash
  phishing: { enabled: true, lastUpdate: 0 },
  cleanLinks: true, // remove tracking tags from links, skip AMP and redirect trackers
  linksCleaned: 0,
  spaces: {
    list: [
      { id: 'personal', name: 'Personal' },
      { id: 'work', name: 'Work' },
      { id: '128bit', name: '128bit' },
    ],
    updatedAt: 0,
  },
  xp: { counters: { blocked: 0, tabsCleaned: 0, streakDays: 0 }, lastDay: '', streak: 0, updatedAt: 0 },
  familyLinks: { bitcaller: true, tracker: true },
  // v0.3.4
  startup: 'restore', // 'restore' = reopen my tabs, 'new' = a new tab (pinned tabs always reopen)
  session: { windows: [], savedAt: 0 }, // open tabs, saved for next start
  // v0.4
  bookmarksBar: true, // the bar under the toolbar (Ctrl+Shift+B)
  bookmarkFolders: [], // empty folders made in the bookmarks manager (folders with bookmarks come from the bookmarks)
  newTabPage: 'bit', // 'bit' = the pixel new tab page, 'search' = the search engine's home page
  ntpShortcuts: null, // [{ title, url }]; null = the defaults
  sitePerms: {}, // host -> { camera, microphone, location, notifications: 'allow' | 'block' } (synced as 'site-settings')
  sitePermsUpdatedAt: 0,
  downloads: { folder: '', ask: false, autoPrintLabels: false }, // folder '' = the system Downloads folder
  business: null, // { company, name, street, city, region, postal, country, phone, email }; this device only
  vault: { offerToSave: true, syncPasswords: false, syncCards: false, never: [] }, // never = origins not to offer saving for
  crashReports: false, // opt-in: problems are written to a local log only
  quests: { week: '', progress: {}, done: {} },
  // v0.5
  privacy5: { httpsUpgrade: true, cookieBanners: true, fingerprint: true, siteOff: {} }, // siteOff[host] = { cookieBanners, fingerprint } turned off for that site
  httpOnly: {}, // host -> time https failed, so it loads over http next time
  verticalTabs: false,
  groups: {}, // group id -> { name, color, collapsed }
  breachCheck: { enabled: false, lastRun: 0, results: {} }, // results[loginId] = { pwned, checkedAt }
  aliases: { provider: '', lastAlias: '' }, // 'simplelogin' | 'addy'; the API key lives in secrets
  kids: { enabled: false, pin: '', safeSearch: true, mode: 'block', allow: [], block: [], minutesPerDay: 0, usedToday: 0, day: '' },
  family: { server: '', account: null }, // 128bit account (coming soon)
  sharing: [], // [{ id, name, collections: ['bookmarks'], code-in-secrets }]
  watcherMinutes: 30,
})
settings.save()

// Synced collections, stored as { [id]: { id, updatedAt, deviceId, deleted?, data } }
const records = new JsonFile('pixel-records.json', { memory: {}, history: {}, tabs: {}, settings: {}, bookmarks: {}, passwords: {}, addresses: {}, cards: {}, notes: {}, packages: {}, readlater: {}, totp: {}, watchers: {} })
// Files from older versions lack the newer collections; sync merges into them.
for (const c of ['memory', 'history', 'tabs', 'settings', 'bookmarks', 'passwords', 'addresses', 'cards', 'notes', 'packages', 'readlater', 'totp', 'watchers']) records.data[c] = records.data[c] || {}

const secretsFile = new JsonFile('pixel-secrets.json', {})

const secrets = {
  get(name) {
    const value = secretsFile.data[name]
    if (!value) return ''
    try {
      return safeStorage.isEncryptionAvailable() ? safeStorage.decryptString(Buffer.from(value, 'base64')) : Buffer.from(value, 'base64').toString('utf8')
    } catch {
      return ''
    }
  },
  set(name, plain) {
    if (!plain) delete secretsFile.data[name]
    else {
      const buf = safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(plain) : Buffer.from(plain, 'utf8')
      secretsFile.data[name] = buf.toString('base64')
    }
    secretsFile.flush()
  },
  has(name) {
    return !!secretsFile.data[name]
  },
}

const changeListeners = new Set()

/** Called after this device changes a synced record (sync uploads it soon). */
function onLocalChange(fn) {
  changeListeners.add(fn)
}

/** Write a record this device changed. */
function putRecord(collection, id, data, { deleted = false } = {}) {
  // Always later than the version it replaces, or sync would skip the change.
  const updatedAt = Math.max(Date.now(), (records.data[collection][id]?.updatedAt || 0) + 1)
  records.data[collection][id] = { id, updatedAt, deviceId: settings.data.deviceId, deleted, data: deleted ? null : data }
  records.save()
  for (const fn of changeListeners) fn(collection)
}

function liveRecords(collection) {
  return Object.values(records.data[collection] || {}).filter((r) => !r.deleted)
}

// ---------- memory (what the assistant remembers) ----------

// Kept per Space. Record data stays a plain string (older versions read
// it); the Space is in the id: '<space>:<uuid>', or a bare uuid = Personal.
const memSpace = (r) => (String(r.id).includes(':') ? String(r.id).split(':')[0] : 'personal')
const activeSpace = () => settings.data.activeSpace || 'personal'

function memoryFor(space) {
  const mine = () => liveRecords('memory').filter((r) => typeof r.data === 'string' && memSpace(r) === (space || activeSpace()))
  return {
    items() {
      return mine().sort((a, b) => a.updatedAt - b.updatedAt).map((r) => r.data)
    },
    add(text) {
      const clean = String(text || '').trim().slice(0, 500)
      if (!clean || this.items().includes(clean)) return
      const sp = space || activeSpace()
      putRecord('memory', sp === 'personal' ? crypto.randomUUID() : `${sp}:${crypto.randomUUID()}`, clean)
    },
    remove(text) {
      const hit = mine().find((r) => r.data === text)
      if (!hit) return false
      putRecord('memory', hit.id, null, { deleted: true })
      return true
    },
  }
}

// The active Space's memory; forSpace(id) for a specific one.
const memory = {
  items: () => memoryFor().items(),
  add: (text) => memoryFor().add(text),
  remove: (text) => memoryFor().remove(text),
  forSpace: (space) => memoryFor(space),
}

// ---------- browsing history ----------

const HISTORY_LIMIT = 3000

const history = {
  add(url, title) {
    if (!/^https?:/.test(url)) return
    const id = crypto.createHash('sha256').update(url).digest('hex').slice(0, 24)
    putRecord('history', id, { url, title: title || url, visitedAt: Date.now() })
    const all = Object.values(records.data.history)
    if (all.length > HISTORY_LIMIT * 1.2) {
      all.sort((a, b) => b.updatedAt - a.updatedAt)
      records.data.history = Object.fromEntries(all.slice(0, HISTORY_LIMIT).map((r) => [r.id, r]))
    }
  },
  recent(limit = 50) {
    return liveRecords('history').sort((a, b) => b.data.visitedAt - a.data.visitedAt).slice(0, limit).map((r) => r.data)
  },
  /** History entries with ids, newest first, optionally matching words. */
  search(query = '', limit = 500) {
    const q = String(query || '').trim().toLowerCase()
    return liveRecords('history')
      .filter((r) => r.data && (!q || `${r.data.title} ${r.data.url}`.toLowerCase().includes(q)))
      .sort((a, b) => b.data.visitedAt - a.data.visitedAt)
      .slice(0, limit)
      .map((r) => ({ id: r.id, ...r.data }))
  },
  remove(id) {
    if (records.data.history[id]) putRecord('history', id, null, { deleted: true })
  },
  /** Delete visits since a time (0 = everything). Returns how many. */
  clearSince(since = 0) {
    let n = 0
    for (const r of liveRecords('history')) {
      if ((r.data?.visitedAt || r.updatedAt) >= since) {
        putRecord('history', r.id, null, { deleted: true })
        n += 1
      }
    }
    return n
  },
}

module.exports = { settings, records, secrets, putRecord, liveRecords, onLocalChange, memory, history, JsonFile, problems }
