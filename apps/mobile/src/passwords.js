// Bit Password Manager: logins, addresses and payment cards.
//
// Every secret lives in the iOS Keychain / Android Keystore (expo-secure-store),
// one item per entry. The app state only keeps an index (site + username, card
// last 4 digits) so lists render without unlocking anything.
//
// Sync is opt-in. With "Sync passwords" on, each login and address also has a
// 'passwords' / 'addresses' record, but that record only says { stripped: true }:
// the secret is read from SecureStore at the moment it's uploaded (see
// secretForSync, used by sync.js) and sync-core encrypts it end to end. What
// arrives from other devices is moved into SecureStore and stripped the same
// way. Card numbers are only synced with "Sync cards".
// Call startPasswordSync() once at app start.

import * as SecureStore from 'expo-secure-store'
import * as Crypto from 'expo-crypto'
import { getState, update, putRecord, putRecords, onStoreChange } from './store'
import { originOf as addressOrigin } from './browser/address'

const LOGIN = (id) => `pw_${id}`
const ADDR = (id) => `addr_${id}`
const CARD = (id) => `card_${id}`

/** 'https://example.com' for a web address, else ''. Logins match on exactly this. */
export function originOf(url) {
  const text = String(url || '')
  // Browsers read "\\" as "/" and skip line breaks, so what looks like the site may not be it.
  return /[\\\s\x00-\x1f]/.test(text.split(/[?#]/)[0]) ? '' : addressOrigin(text)
}

async function readJson(key) {
  try {
    const raw = await SecureStore.getItemAsync(key)
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

const writeJson = (key, value) => SecureStore.setItemAsync(key, JSON.stringify(value))

// ---------- logins ----------

/** Index only (no passwords): [{ id, origin, username, updatedAt }]. */
export function loginIndex() {
  return getState().passwordIndex || []
}

/** Every login with its password. Unlock first (see unlock()). */
export async function listLogins() {
  const out = []
  for (const i of loginIndex()) {
    const v = await readJson(LOGIN(i.id))
    if (v) out.push({ id: i.id, origin: v.origin, username: v.username, password: v.password, updatedAt: v.updatedAt })
  }
  return out
}

/** Saved logins for exactly the site of this URL: [{ id, origin, username, password }]. Pass `origin` on to autofillJS. */
export async function findLogins(url) {
  const origin = originOf(url)
  if (!origin) return []
  const out = []
  for (const i of loginIndex().filter((x) => originOf(x.origin) === origin)) {
    const v = await readJson(LOGIN(i.id))
    if (v) out.push({ id: i.id, origin, username: v.username, password: v.password })
  }
  return out
}

/** True if this exact login is already saved (used before offering to save). */
export async function hasLogin({ url, username, password }) {
  const hits = await findLogins(url)
  return hits.some((h) => h.username === (username || '') && h.password === password)
}

async function storeLogin(id, data, { sync = true } = {}) {
  const updatedAt = data.updatedAt || Date.now()
  const entry = { origin: data.origin, username: data.username || '', password: data.password || '', updatedAt }
  await writeJson(LOGIN(id), entry)
  update((s) => {
    s.passwordIndex = [...(s.passwordIndex || []).filter((x) => x.id !== id), { id, origin: entry.origin, username: entry.username, updatedAt }]
  })
  if (sync && getState().syncPasswords) noteForSync('passwords', id, updatedAt)
}

/** Save a login; updates the existing one for the same site + username. */
export async function saveLogin({ url, origin, username = '', password }) {
  const o = originOf(origin || url)
  if (!o || !password) return null
  const existing = loginIndex().find((x) => originOf(x.origin) === o && x.username === username)
  const id = existing?.id || Crypto.randomUUID()
  await storeLogin(id, { origin: o, username, password })
  return id
}

export async function updateLogin(id, patch) {
  const cur = await readJson(LOGIN(id))
  if (!cur) return
  const next = { ...cur, ...patch, updatedAt: Date.now() }
  if (patch.url) next.origin = originOf(patch.url) || cur.origin
  delete next.url
  await storeLogin(id, next)
}

export async function deleteLogin(id) {
  await SecureStore.deleteItemAsync(LOGIN(id)).catch(() => {})
  update((s) => (s.passwordIndex = (s.passwordIndex || []).filter((x) => x.id !== id)))
  if (getState().syncPasswords || getState().records.passwords?.[id]) putRecord('passwords', id, null, { deleted: true })
}

// ---------- addresses ----------

export function addressIndex() {
  return getState().addressIndex || []
}

export async function listAddresses() {
  const out = []
  for (const i of addressIndex()) {
    const v = await readJson(ADDR(i.id))
    if (v) out.push({ id: i.id, ...v })
  }
  return out
}

async function storeAddress(id, data, { sync = true } = {}) {
  const updatedAt = data.updatedAt || Date.now()
  const entry = { ...data, updatedAt }
  delete entry.id
  await writeJson(ADDR(id), entry)
  const label = [entry.name, entry.street, entry.city].filter(Boolean).join(', ') || 'Address'
  update((s) => (s.addressIndex = [...(s.addressIndex || []).filter((x) => x.id !== id), { id, label, updatedAt }]))
  if (sync && getState().syncPasswords) noteForSync('addresses', id, updatedAt)
}

/** Fields: name, street, city, region, postal, country, phone, email. Pass id to edit. */
export async function saveAddress(address) {
  const id = address.id || Crypto.randomUUID()
  await storeAddress(id, { ...address, updatedAt: Date.now() })
  return id
}

export async function deleteAddress(id) {
  await SecureStore.deleteItemAsync(ADDR(id)).catch(() => {})
  update((s) => (s.addressIndex = (s.addressIndex || []).filter((x) => x.id !== id)))
  if (getState().records.addresses?.[id]) putRecord('addresses', id, null, { deleted: true })
}

// ---------- payment cards ----------

export function cardIndex() {
  return getState().cardIndex || []
}

export async function listCards() {
  const out = []
  for (const i of cardIndex()) {
    const v = await readJson(CARD(i.id))
    if (v) out.push({ id: i.id, ...v })
  }
  return out
}

async function storeCard(id, data, { sync = true } = {}) {
  const number = String(data.number || '').replace(/\D/g, '')
  const updatedAt = data.updatedAt || Date.now()
  const entry = { holder: data.holder || '', number, exp: data.exp || '', nickname: data.nickname || '', updatedAt }
  await writeJson(CARD(id), entry)
  const meta = { id, holder: entry.holder, last4: number.slice(-4), exp: entry.exp, updatedAt }
  update((s) => (s.cardIndex = [...(s.cardIndex || []).filter((x) => x.id !== id), meta]))
  // The full card number only leaves this phone if the user opted in.
  if (sync && getState().syncCards) noteForSync('cards', id, updatedAt)
}

/** Fields: holder, number, exp (MM/YY), nickname. Pass id to edit. */
export async function saveCard(card) {
  const id = card.id || Crypto.randomUUID()
  await storeCard(id, { ...card, updatedAt: Date.now() })
  return id
}

export async function deleteCard(id) {
  await SecureStore.deleteItemAsync(CARD(id)).catch(() => {})
  update((s) => (s.cardIndex = (s.cardIndex || []).filter((x) => x.id !== id)))
  if (getState().records.cards?.[id]) putRecord('cards', id, null, { deleted: true })
}

// ---------- sync ----------

/** Tell sync that a secret changed. The record never holds the secret itself. */
export const noteForSync = (collection, id, updatedAt) => putRecords(collection, [{ id, data: { stripped: true }, updatedAt }])

const COLLECTIONS = {
  passwords: { on: 'syncPasswords', index: () => loginIndex(), key: LOGIN, store: storeLogin, remove: (id) => SecureStore.deleteItemAsync(LOGIN(id)), field: 'passwordIndex' },
  addresses: { on: 'syncPasswords', index: () => addressIndex(), key: ADDR, store: storeAddress, remove: (id) => SecureStore.deleteItemAsync(ADDR(id)), field: 'addressIndex' },
  cards: { on: 'syncCards', index: () => cardIndex(), key: CARD, store: storeCard, remove: (id) => SecureStore.deleteItemAsync(CARD(id)), field: 'cardIndex' },
}

/**
 * Other secret stores (2FA codes in totp.js) join the same sync rules.
 * spec: { on, index, key, store, remove, field }; `on` is the setting that turns their sync on.
 */
export function registerSecretCollection(name, spec) {
  COLLECTIONS[name] = { on: 'syncPasswords', ...spec }
}

/** True for a secret record the user hasn't chosen to sync. Deletions always go through. */
export const staysHome = (collection, r) => !!COLLECTIONS[collection] && !r.deleted && !getState()[COLLECTIONS[collection].on]

/** The real data behind a stripped record, for uploading it. null if this phone doesn't have it. */
export async function secretForSync(collection, r) {
  const c = COLLECTIONS[collection]
  const v = c && (await readJson(c.key(r.id)))
  // A newer version exists on another device but never got here: ours would undo it.
  if (!v || (r.deviceId !== getState().deviceId && (v.updatedAt || 0) < r.updatedAt)) return null
  return v
}

/**
 * Make sure everything saved has a record, and have the next sync upload all of
 * it, even what was sent before. Used when the user turns sync on, starts or
 * joins a chain, and once after the update that fixed empty uploads.
 */
export function prepareSecretsForSync(names = Object.keys(COLLECTIONS)) {
  const on = names.filter((n) => COLLECTIONS[n] && getState()[COLLECTIONS[n].on])
  if (!on.length) return
  update((s) => (s.sync.resend = [...new Set([...(s.sync.resend || []), ...on])]))
  for (const name of on) {
    const recs = getState().records[name] || {}
    // Keep the time it was really saved, so a newer edit from another device still wins.
    const missing = COLLECTIONS[name].index().filter((x) => !recs[x.id] || (x.updatedAt || 0) > recs[x.id].updatedAt)
    putRecords(name, missing.map((x) => ({ id: x.id, data: { stripped: true }, updatedAt: x.updatedAt || 1 })))
  }
}

/** Push everything saved so far, 2FA codes included (used when the user turns sync on). */
export async function pushAllForSync() {
  prepareSecretsForSync()
}

let applying = null
let again = false

/**
 * Move secrets that arrived by sync into SecureStore and strip them from the
 * local records. Safe to call any time; startPasswordSync() calls it after
 * every store change.
 */
export function applyRemotePasswords() {
  if (applying) again = true
  applying = applying || (async () => {
    try {
      do {
        again = false
        await applyOnce()
      } while (again)
    } finally {
      applying = null
    }
  })()
  return applying
}

async function applyOnce() {
  const s = getState()
  for (const [collection, c] of Object.entries(COLLECTIONS)) {
    const strip = new Map()
    for (const r of Object.values(s.records[collection] || {})) {
      if (!r.deleted && (!r.data || r.data.stripped)) continue
      const known = c.index().find((x) => x.id === r.id)
      if (r.deleted) {
        if (known && r.deviceId !== s.deviceId && r.updatedAt >= (known.updatedAt || 0)) {
          await c.remove(r.id).catch(() => {})
          update((st) => (st[c.field] = (st[c.field] || []).filter((x) => x.id !== r.id)))
        }
        continue
      }
      try {
        if (!known || r.updatedAt > (known.updatedAt || 0)) await c.store(r.id, { ...r.data, updatedAt: r.updatedAt }, { sync: false })
        // Only drop it here once it's certain that SecureStore has it.
        if (await readJson(c.key(r.id))) strip.set(r.id, r.updatedAt)
      } catch {} // tried again after the next change
    }
    if (strip.size) update((st) => {
      for (const [id, at] of strip) {
        const cur = st.records[collection][id]
        if (cur?.data && cur.updatedAt === at) cur.data = { stripped: true }
      }
    })
  }
}

let started = false
let timer = null

export function startPasswordSync() {
  if (started) return
  started = true
  onStoreChange(() => {
    clearTimeout(timer)
    timer = setTimeout(() => applyRemotePasswords().catch(() => {}), 300)
  })
  applyRemotePasswords().catch(() => {})
}

// ---------- unlock ----------

/** Ask for fingerprint/face/PIN before showing passwords. Resolves true if allowed. */
export async function unlock(reason = 'Unlock Bit Password Manager') {
  try {
    const LocalAuth = require('expo-local-authentication')
    const hasHw = await LocalAuth.hasHardwareAsync()
    const enrolled = hasHw && (await LocalAuth.isEnrolledAsync())
    if (!enrolled) {
      // No biometrics: fall back to the device PIN/pattern if one is set.
      const level = await LocalAuth.getEnrolledLevelAsync?.()
      if (!level) return true
    }
    const res = await LocalAuth.authenticateAsync({ promptMessage: reason, disableDeviceFallback: false })
    return !!res.success
  } catch {
    return false
  }
}

// ---------- page scripts ----------

/**
 * Injected into every page. When a form with a password field is submitted,
 * posts { __bitLogin: { url, username, password } } to the app, which offers to save it.
 */
export const CAPTURE_LOGIN_JS = `(function(){
  if (window.__bitLoginHook) return; window.__bitLoginHook = true;
  function visible(el){ return !!(el && (el.offsetWidth || el.offsetHeight || el.getClientRects().length)); }
  function grab(form){
    try {
      var root = form || document;
      var pw = Array.prototype.filter.call(root.querySelectorAll('input[type=password]'), function(e){ return e.value && visible(e); })[0];
      if (!pw) return;
      var inputs = Array.prototype.slice.call(root.querySelectorAll('input'));
      var user = '';
      for (var i = inputs.indexOf(pw) - 1; i >= 0; i--) {
        var t = (inputs[i].type || 'text').toLowerCase();
        if ((t === 'text' || t === 'email' || t === 'tel') && inputs[i].value) { user = inputs[i].value; break; }
      }
      if (!user) { var u = root.querySelector('input[autocomplete=username],input[type=email],input[name*=user i],input[name*=email i]'); if (u) user = u.value || ''; }
      // Two-step sign-ins (Google, Microsoft…) ask for the email on an earlier screen.
      if (!user) { try { user = sessionStorage.getItem('__bitUser') || '' } catch (e) {} }
      var key = location.host + '|' + user + '|' + pw.value;
      if (window.__bitLastLogin === key) return; window.__bitLastLogin = key;
      window.ReactNativeWebView && window.ReactNativeWebView.postMessage(JSON.stringify({ __bitLogin: { url: location.href, username: user, password: pw.value } }));
    } catch (e) {}
  }
  // Remember the email/username typed on the first step of a two-step sign-in.
  document.addEventListener('change', function(e){
    var el = e.target; if (!el || el.tagName !== 'INPUT' || !el.value) return;
    var t = (el.type || 'text').toLowerCase(), ac = (el.autocomplete || '').toLowerCase(), n = (el.name || el.id || '').toLowerCase();
    if (t === 'email' || ac === 'username' || ac === 'email' || /user|email|login|identifier/.test(n)) { try { sessionStorage.setItem('__bitUser', el.value) } catch (x) {} }
  }, true);
  document.addEventListener('submit', function(e){ grab(e.target); }, true);
  document.addEventListener('click', function(e){
    var b = e.target && e.target.closest && e.target.closest('button,input[type=submit],[role=button]');
    if (!b) return;
    var f = b.form || b.closest('form');
    if (f ? f.querySelector('input[type=password]') : document.querySelector('input[type=password]')) setTimeout(function(){ grab(f); }, 0);
  }, true);
  document.addEventListener('keydown', function(e){
    if (e.key === 'Enter' && e.target && e.target.form && e.target.form.querySelector('input[type=password]')) grab(e.target.form);
  }, true);
  // A password box that appears without a page load (Google's second step):
  // ask the app to offer the saved login again.
  var asked = typeof WeakSet === 'function' ? new WeakSet() : null, wait;
  function check(){
    try {
      var pw = Array.prototype.filter.call(document.querySelectorAll('input[type=password]'), function(e){ return !e.value && visible(e); })[0];
      if (!pw || !asked || asked.has(pw)) return; asked.add(pw);
      window.ReactNativeWebView && window.ReactNativeWebView.postMessage(JSON.stringify({ __bitNeedFill: { url: location.href } }));
    } catch (e) {}
  }
  function soon(ms){ clearTimeout(wait); wait = setTimeout(check, ms) }
  // It may also have been there all along, hidden until "Next" is pressed.
  document.addEventListener('click', function(e){ if (e.target && e.target.closest && e.target.closest('button,input[type=submit],[role=button]') && document.querySelector('input[type=password]')) soon(700) }, true);
  document.addEventListener('keydown', function(e){ if (e.key === 'Enter' && document.querySelector('input[type=password]')) soon(700) }, true);
  try {
    new MutationObserver(function(list){
      for (var i = 0; i < list.length; i++) for (var j = 0; j < list[i].addedNodes.length; j++) {
        var n = list[i].addedNodes[j];
        if (n.nodeType === 1 && ((n.tagName === 'INPUT' && n.type === 'password') || (n.firstElementChild && n.querySelector('input[type=password]')))) return soon(400);
      }
    }).observe(document, { childList: true, subtree: true });
  } catch (e) {}
})(); true;`

/** A yes/no expression: is there a login field on screen in the top page right now? */
export const HAS_LOGIN_FIELD_JS = `(function(){
  try {
    if (window.top !== window.self) return false;
    var fields = Array.prototype.filter.call(document.querySelectorAll('input'), function(el){
      return !el.disabled && !el.readOnly && !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length) && getComputedStyle(el).visibility !== 'hidden';
    });
    return fields.some(function(el){
      var type = (el.type || 'text').toLowerCase(), ac = (el.getAttribute('autocomplete') || '').toLowerCase();
      if (type === 'password') return ac.indexOf('new-password') < 0;
      if (type !== 'text' && type !== 'email' && type !== 'tel') return false;
      if (/(^|\\s)username(\\s|$)/.test(ac)) return true;
      var f = el.form;
      return !!f && /log.?in|sign.?in|identifier/i.test([f.id, f.name, f.className, f.getAttribute('action'), el.name, el.id].join(' '));
    });
  } catch (e) { return false }
})()`

/** The start of a script that only does something in the top page of exactly this site. */
export const onlyOn = (origin) => `if (window.top !== window.self || !${JSON.stringify(String(origin || ''))} || location.origin !== ${JSON.stringify(String(origin || ''))}) return;`

/** JS that fills a saved login into the page's login form, if the page is still on `origin` (from findLogins). */
export function autofillJS(username, password, origin) {
  return `(function(){
  try {
    ${onlyOn(origin)}
    var U = ${JSON.stringify(String(username || ''))}, P = ${JSON.stringify(String(password || ''))};
    function visible(el){ return !!(el && (el.offsetWidth || el.offsetHeight || el.getClientRects().length)); }
    function set(el, v){
      var proto = Object.getPrototypeOf(el); var d = Object.getOwnPropertyDescriptor(proto, 'value');
      if (d && d.set) d.set.call(el, v); else el.value = v;
      el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true }));
    }
    var pw = Array.prototype.filter.call(document.querySelectorAll('input[type=password]'), visible)[0];
    var inputs = Array.prototype.slice.call(document.querySelectorAll('input')).filter(visible);
    var user = null;
    if (pw) {
      for (var i = inputs.indexOf(pw) - 1; i >= 0; i--) {
        var t = (inputs[i].type || 'text').toLowerCase();
        if (t === 'text' || t === 'email' || t === 'tel') { user = inputs[i]; break; }
      }
    }
    if (!user) user = document.querySelector('input[autocomplete=username],input[type=email]');
    if (user && U) set(user, U);
    if (pw) set(pw, P);
  } catch (e) {}
})(); true;`
}
