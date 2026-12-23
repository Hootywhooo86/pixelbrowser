// On-device storage for the phone app. Same record model as desktop so the
// two sync cleanly. Secrets (API keys, sync code) live in the iOS Keychain /
// Android Keystore via expo-secure-store.
//
// This file: what the state is and how it changes. How it's kept on disk
// (split into parts, last-good copy, recovery) is in store-disk.js, and how
// update() turns edits into new objects is in store-draft.js.

import * as SecureStore from 'expo-secure-store'
import * as Crypto from 'expo-crypto'
import { useRef, useSyncExternalStore } from 'react'
import { edit } from './store-draft'
import { createDisk } from './store-disk'

const HISTORY_LIMIT = 1500
const MAX_URL = 8192 // longer addresses (data: pages, giant sign-in links) aren't kept in history or synced tabs
const MAX_TITLE = 300

let state = null
let version = 0
const listeners = new Set()
const changeListeners = new Set()

function defaults() {
  return {
    deviceId: Crypto.randomUUID(),
    deviceName: 'Phone',
    ai: { provider: 'anthropic', providers: {} },
    keysPresent: {},
    memoryEnabled: true,
    aiEnabled: true, // the AI slider; off = nothing is sent to any AI (per device, never synced)
    searchEngine: 'duckduckgo',
    checkUpdates: true,
    customSearchUrl: '',
    sync: { server: '', enabled: false, cursor: 0, lastPushedAt: 0, lastSyncAt: 0, syncKeys: false, error: '' },
    updatedAt: { ai: 0, search: 0 },
    records: { memory: {}, history: {}, tabs: {}, settings: {}, passwords: {}, addresses: {}, cards: {}, bookmarks: {}, notes: {}, packages: {}, readlater: {}, totp: {}, watchers: {} },
    // Settings screen (v0.2)
    homepage: '', // '' = the search engine's home page
    tabLayout: 'grid',
    closeTabsOnExit: false,
    fullscreenVideo: true,
    rotateFullscreen: true,
    ntpShowSynced: true,
    textZoom: 100,
    // Bit Password Manager: secrets live in SecureStore; these indexes hold no secrets.
    offerToSavePasswords: true,
    syncPasswords: false,
    syncCards: false,
    passwordIndex: [], // [{ id, origin, username, updatedAt }]
    addressIndex: [], // [{ id, label, updatedAt }]
    cardIndex: [], // [{ id, holder, last4, exp, updatedAt }]
    // 128bit family: everything off until the user connects and opts in.
    family: { connected: false, account: null, xp: 0, streak: 0, share: {}, queue: [] },
    // v0.3
    shields: {
      enabled: true,
      lists: { easylist: true, easyprivacy: true, ublock: true, ublockQuick: true, peterlowe: true, annoyances: false, cookies: false },
      regional: [], // extra regional list ids
      siteOff: {}, // host -> true when Shields are down for that site (synced)
      totals: { ads: 0, trackers: 0, pages: 0 },
      lastUpdate: 0,
    },
    autoplay: 'muted', // 'off' | 'muted' | 'on'
    theme: 'bit', // theme id from src/themes.js, or 'custom'
    customTheme: null, // { accent, bg, panel, ink }
    tabSkin: 'classic',
    sounds: false, // retro sound effects, off by default
    spending: { capDay: 0, capMonth: 0, spent: {} }, // dollars; 0 = no cap; spent: 'YYYY-MM-DD' -> dollars
    agentLog: [], // [{ id, at, site, kind, text }] newest last, capped
    spaces: [
      { id: 'personal', name: 'Personal' },
      { id: 'work', name: 'Work' },
      { id: '128bit', name: '128bit' },
    ],
    activeSpace: 'personal',
    privateLock: false, // fingerprint/face to open private tabs
    phishing: { enabled: true, lastUpdate: 0 },
    // v0.6.1
    cleanLinks: true, // remove tracking tags from links, skip AMP and redirect trackers
    linksCleaned: 0,
    hiddenElements: {}, // host -> [CSS selectors] hidden with "Hide part of this page"
    forgetVisited: {}, // site -> [hosts] visited on "forget when closed" sites, wiped once closed
    homeShortcuts: [], // addresses put on the home screen
    xp: { total: 0, streak: 0, lastDay: '', badges: {}, counters: {} },
    familyLinks: { bitcaller: true, tracker: true },
    callWith: 'phone', // phone numbers on pages: 'phone' (phone app, number filled in) or 'bitcaller'
    startOnHome: true, // open a fresh homepage tab every launch
    // v0.4
    closedTabs: [], // [{ url, title, space, closedAt }] newest last, for "Reopen closed tab"
    darkSites: 'off', // dark websites: 'off' | 'on' | 'theme'
    phoneDownloads: true, // Android: downloads also go to the phone's Downloads folder
    siteSettings: {}, // host -> { desktop, noDark, camera, microphone, location, notifications: 'ask'|'allow'|'block', textZoom, translate }
    businessProfile: null, // { company, name, street, city, region, postal, country, phone, email } for form filling
    autoPrintLabels: false, // open the print dialog right after a PDF label downloads
    crashReports: false, // opt-in; reports stay on the phone until you share them
    crashLog: [], // [{ at, message, stack, version }]
    quests: { week: '', progress: {}, done: {} },
    ntp: { shortcuts: null, showStats: true }, // new tab page; null shortcuts = defaults
  }
}

function withDefaults(saved) {
  const base = defaults()
  const records = { ...base.records, ...saved.records }
  for (const c of Object.keys(records)) records[c] = records[c] || {}
  return { ...base, ...saved, family: { ...base.family, ...saved.family }, sync: { ...base.sync, ...saved.sync }, updatedAt: { ...base.updatedAt, ...saved.updatedAt }, records }
}

const tell = () => {
  version += 1
  for (const l of [...listeners]) l()
}

const disk = createDisk({ getState: () => state, onProblem: () => state && tell() })
let loading = null

/** Load everything. Safe to call twice (the app and a background check may both do it). */
export function loadStore() {
  loading = loading || disk.load().then((saved) => {
    state = withDefaults(saved)
    disk.changed()
    return state
  })
  return loading
}

/**
 * null, or what went wrong with saved data: { kind, message }.
 * 'recovered'   an older copy or part of the data was used; saving works.
 * 'unreadable'  the data couldn't be read; the original is untouched. Saving
 *               is off unless storeReadOnly() says otherwise.
 * 'writeFailed' the last save didn't work; it's tried again by itself.
 */
export const storeProblem = () => disk.problem()

/** True while nothing is being saved, to protect data that couldn't be read. */
export const storeReadOnly = () => disk.readOnly()

/** The user chose to go on without the unreadable data. It stays on the phone, untouched. */
export function startFreshStore() {
  disk.startFresh()
  tell()
}

/** Save now instead of in a moment (call when the app goes to the background). Resolves true when it's all on disk. */
export const flushStore = () => (state ? disk.flush() : Promise.resolve(false))

export function getState() {
  return state
}

/**
 * Change state with a mutating function; re-renders subscribers and saves.
 * `fn` edits a draft: everything it touches becomes a new object, so whoever
 * selected it with useStore sees the change. Nothing changes if it throws.
 */
export function update(fn) {
  if (!edit(state, fn)) return
  tell()
  disk.changed()
}

const subscribe = (l) => {
  listeners.add(l)
  return () => listeners.delete(l)
}

/** Call fn after every store change; returns an unsubscribe function. */
export const onStoreChange = subscribe

// The same, or a fresh wrapper around the same things (`s.x || []`, filtered lists).
function same(a, b) {
  if (Object.is(a, b)) return true
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return false
  const keys = Object.keys(a)
  return keys.length === Object.keys(b).length && keys.every((k) => Object.prototype.hasOwnProperty.call(b, k) && Object.is(a[k], b[k]))
}

/**
 * React hook. With a selector, re-renders only when what it returns changes;
 * without one, on every change.
 */
export function useStore(selector) {
  const last = useRef(null)
  const snapshot = () => {
    const l = last.current
    if (l && l.version === version && l.selector === selector) return l.snapshot
    let value = selector ? selector(state) : state
    if (l && same(l.value, value)) value = l.value
    // The state object itself stays the same object, so it changes with the version.
    last.current = { version, selector, value, snapshot: value === state ? version : value }
    return last.current.snapshot
  }
  useSyncExternalStore(subscribe, snapshot, snapshot)
  return last.current.value
}

// ---------- secrets ----------

const secretKey = (name) => name.replace(/[^A-Za-z0-9._-]/g, '_')

export async function getSecret(name) {
  return (await SecureStore.getItemAsync(secretKey(name))) || ''
}

export async function setSecret(name, value) {
  if (value) await SecureStore.setItemAsync(secretKey(name), value)
  else await SecureStore.deleteItemAsync(secretKey(name))
  if (name.startsWith('apiKey:')) update((s) => (s.keysPresent[name.slice(7)] = !!value))
}

// ---------- synced records ----------

export function onLocalChange(fn) {
  changeListeners.add(fn)
}

// Very long addresses would push the open-tabs record past what sync accepts.
const tidy = (collection, data) =>
  collection === 'tabs' && Array.isArray(data?.tabs)
    ? { ...data, tabs: data.tabs.filter((t) => String(t?.url || '').length <= MAX_URL).map((t) => ({ ...t, title: String(t.title || '').slice(0, MAX_TITLE) })) }
    : data

/**
 * Write many records in one go: [{ id, data, deleted, updatedAt }]. One
 * re-render and one save, however many there are. updatedAt is only for data
 * that was written earlier (default: now).
 */
export function putRecords(collection, items) {
  if (!items?.length) return
  const now = Date.now()
  // By hand instead of with update(): this runs on every page, and history is long.
  const next = { ...state.records[collection] }
  // Always later than the version it replaces, or sync would skip the change.
  for (const { id, data, deleted = false, updatedAt = Math.max(now, (next[id]?.updatedAt || 0) + 1) } of items) next[id] = { id, updatedAt, deviceId: state.deviceId, deleted, data: deleted ? null : tidy(collection, data) }
  state.records = { ...state.records, [collection]: next }
  tell()
  disk.changed()
  for (const fn of changeListeners) fn(collection)
}

export function putRecord(collection, id, data, { deleted = false } = {}) {
  putRecords(collection, [{ id, data, deleted }])
}

export function liveRecords(collection) {
  return Object.values(state?.records[collection] || {}).filter((r) => !r.deleted)
}

// Memory is kept per Space (Personal, Work, 128bit…). Record data stays a
// plain string so older versions can still read it; the Space is in the id:
// '<space>:<uuid>', or a bare uuid for Personal (and every older entry).
const memSpace = (r) => (String(r.id).includes(':') ? String(r.id).split(':')[0] : 'personal')
const memText = (r) => (typeof r.data === 'string' ? r.data : '')

export const memory = {
  items: (space = state.activeSpace || 'personal') =>
    liveRecords('memory')
      .filter((r) => memSpace(r) === space)
      .sort((a, b) => a.updatedAt - b.updatedAt)
      .map(memText)
      .filter(Boolean),
  add(text, space = state.activeSpace || 'personal') {
    const clean = String(text || '').trim().slice(0, 500)
    if (!clean || memory.items(space).includes(clean)) return
    const id = space === 'personal' ? Crypto.randomUUID() : `${space}:${Crypto.randomUUID()}`
    putRecord('memory', id, clean)
  },
  remove(text, space = state.activeSpace || 'personal') {
    const hit = liveRecords('memory').find((r) => memText(r) === text && memSpace(r) === space)
    if (!hit) return false
    putRecord('memory', hit.id, null, { deleted: true })
    return true
  },
}

/** Pick the address-bar search engine (synced to your other devices). */
export function setSearchEngine(engine, customUrl = '') {
  update((s) => {
    s.searchEngine = engine
    s.customSearchUrl = String(customUrl || '').trim().slice(0, 500)
    s.updatedAt.search = Date.now()
  })
  putRecord('settings', 'search', { engine, customUrl: state.customSearchUrl })
}

/** The newest visits only, or the same object if there aren't too many. */
export function trimHistory(records) {
  const all = Object.values(records)
  if (all.length <= HISTORY_LIMIT * 1.2) return records
  return Object.fromEntries(all.sort((a, b) => b.updatedAt - a.updatedAt).slice(0, HISTORY_LIMIT).map((r) => [r.id, r]))
}

export async function addHistory(url, title) {
  if (!/^https?:/.test(url) || url.length > MAX_URL) return
  const id = (await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, url)).slice(0, 24)
  const had = state.records.history?.[id]
  putRecord('history', id, { url, title: String(title || url).slice(0, MAX_TITLE), visitedAt: Date.now(), visits: Math.min(999, (had && !had.deleted ? had.data?.visits || 1 : 0) + 1) })
  const kept = trimHistory(state.records.history)
  if (kept !== state.records.history) update((s) => (s.records.history = kept))
}
