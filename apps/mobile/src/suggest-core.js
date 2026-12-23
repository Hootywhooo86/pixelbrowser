// Suggestions while typing in the address bar: ranking, what may be sent to a
// search engine, and the debounced live lookup. Pure (no React Native), so it
// runs in Node tests: apps/mobile/test/suggest.test.mjs.
//
// Pages are indexed once (buildIndex); each keystroke only scans strings that
// are already lowercased and split up.

import { SEARCH_ENGINES } from '@pixelbrowser/ai-core'
import { cleanUrl } from '@pixelbrowser/shields-core'

const DAY = 86400000

// ---------- addresses ----------

/**
 * Splits a web address without `new URL` (slow on phones, and this runs for
 * every history item). null when it isn't http(s).
 */
function parts(url) {
  const m = /^https?:\/\/(?:[^/?#@]*@)?([^/?#]+)([^?#]*)(\?[^#]*)?/i.exec(url)
  if (!m) return null
  const host = m[1].toLowerCase().replace(/^www\./, '').replace(/:(80|443)$/, '')
  return { host, path: m[2].replace(/\/+$/, ''), query: m[3] && m[3].length > 1 ? m[3] : '' }
}

/** The same page always gives the same key: no scheme, www, trailing slash, #part or tracking tags. */
export function addressKey(url) {
  const s = String(url || '')
  const p = parts(s.includes('?') ? cleanUrl(s) : s)
  return p ? p.host + p.path + p.query : ''
}

const decode = (s) => {
  if (!/[%+]/.test(s)) return s
  try {
    return decodeURIComponent(s.replace(/\+/g, ' '))
  } catch {
    return s
  }
}

/** Short address to show under a title. */
export function displayAddress(url) {
  const p = parts(String(url || ''))
  if (!p) return ''
  return decode(p.host + p.path)
}

const SEARCH_HOSTS = [
  [/^(noai\.)?duckduckgo\.com$/, /^\/?$/, 'q'],
  [/^search\.brave\.com$/, /^\/search$/, 'q'],
  [/^startpage\.com$/, /^\/(do|sp)\//, 'query|q'],
  [/^mojeek\.com$/, /^\/search$/, 'q'],
  [/^qwant\.com$/, /^\/?$/, 'q'],
  [/^kagi\.com$/, /^\/search$/, 'q'],
  [/^ecosia\.org$/, /^\/search$/, 'q'],
  [/^google\.[a-z.]+$/, /^\/search$/, 'q'],
  [/^bing\.com$/, /^\/search$/, 'q'],
]

/** The words searched for when an address is a search results page, else ''. */
export function searchTermIn(url) {
  const p = parts(String(url || ''))
  if (!p || !p.query) return ''
  for (const [host, path, names] of SEARCH_HOSTS) {
    if (!host.test(p.host) || !path.test(p.path)) continue
    const m = new RegExp(`[?&](?:${names})=([^&]+)`).exec(p.query)
    return m ? decode(m[1]).trim().replace(/\s+/g, ' ').slice(0, 120) : ''
  }
  return ''
}

/** Does typed text go to a page rather than a search? Same rule as the address bar's Go key. */
export const isAddress = (text) => /^https?:\/\//i.test(text) || /^[^\s]+\.[^\s]{2,}$/.test(text)

// ---------- the index ----------

// Lowercase, accents removed, so "cafe" finds "Café".
const fold = (s) => {
  const l = String(s || '').toLowerCase()
  return /[^\x00-\x7f]/.test(l) ? l.normalize('NFD').replace(/[\u0300-\u036f]/g, '') : l
}

// Records don't change once saved (a change gets a new updatedAt), so the
// string work for each is kept between rebuilds.
let prepared = new Map()

function prepare(kind, r) {
  const d = r.data
  const term = kind === 'history' ? searchTermIn(d.url) : ''
  if (term) return { term, termKey: fold(term), at: d.visitedAt || r.updatedAt || 0, visits: d.visits > 0 ? d.visits : 1 }
  const url = d.url.includes('?') ? cleanUrl(d.url) : d.url
  const p = parts(url)
  if (!p) return null
  const title = String(d.title && d.title !== d.url ? d.title : '').replace(/\s+/g, ' ').trim().slice(0, 200)
  return {
    kind,
    key: p.host + p.path + p.query,
    url,
    title,
    host: p.host,
    root: !p.path && !p.query,
    address: fold(decode(p.host + p.path)),
    fTitle: fold(title),
    at: (kind === 'history' ? d.visitedAt : 0) || (kind === 'history' ? r.updatedAt : 0) || 0,
    visits: kind === 'history' ? (d.visits > 0 ? d.visits : 1) : 0,
  }
}

/**
 * Index history and bookmark records ({ id, updatedAt, deleted, data }).
 * The same page saved several times (with tracking tags, as http and https,
 * as a bookmark too) becomes one entry with the visits added up.
 */
export function buildIndex({ history = [], bookmarks = [] } = {}) {
  const pages = new Map()
  const terms = new Map()
  const next = new Map()
  const take = (kind, list) => {
    for (const r of list) {
      if (!r || r.deleted || typeof r.data?.url !== 'string') continue
      const id = `${kind}:${r.id}:${r.updatedAt}:${r.data.url}`
      let e = prepared.get(id)
      if (e === undefined) e = prepare(kind, r)
      next.set(id, e)
      if (!e) continue
      if (e.term) {
        const t = terms.get(e.termKey)
        if (!t) terms.set(e.termKey, { text: e.term, key: e.termKey, at: e.at, visits: e.visits })
        else {
          t.visits += e.visits
          if (e.at > t.at) t.at = e.at
        }
        continue
      }
      const had = pages.get(e.key)
      if (!had) {
        pages.set(e.key, { ...e })
        continue
      }
      had.visits += e.visits
      // Bookmarks keep the name you gave them; otherwise the newest visit wins.
      if (kind === 'bookmark' && had.kind !== 'bookmark') {
        had.kind = 'bookmark'
        if (e.title) (had.title = e.title), (had.fTitle = e.fTitle)
        had.url = e.url
      } else if (had.kind !== 'bookmark' && e.at > had.at) {
        had.url = e.url
        if (e.title) (had.title = e.title), (had.fTitle = e.fTitle)
      }
      if (e.at > had.at) had.at = e.at
    }
  }
  take('history', history)
  take('bookmark', bookmarks)
  prepared = next
  return { pages: [...pages.values()], terms: [...terms.values()] }
}

// ---------- ranking ----------

// Open tabs are matched afresh on each keystroke; their addresses rarely change.
const tabCache = new Map()
function tabParts(url) {
  let t = tabCache.get(url)
  if (!t) {
    const p = parts(url)
    t = p ? { host: p.host, address: fold(decode(p.host + p.path)), root: !p.path && !p.query, key: addressKey(url) } : { host: '' }
    if (tabCache.size > 300) tabCache.clear()
    tabCache.set(url, t)
  }
  return t
}

const HOST_PREFIX = 1000 // anything that starts the site's name comes first

const wordStart = (hay, i) => i === 0 || !/[a-z0-9\u00c0-\uffff]/.test(hay[i - 1])

/** Best place `needle` appears in `hay`: 2 = start of a word, 1 = inside one, 0 = nowhere. */
function hit(hay, needle) {
  let i = hay.indexOf(needle)
  if (i < 0) return 0
  while (i >= 0) {
    if (wordStart(hay, i)) return 2
    i = hay.indexOf(needle, i + 1)
  }
  return 1
}

/** How well the typed words match one page; 0 = not at all. */
function matchPage(e, words, typed) {
  if (typed && e.address.startsWith(typed)) return HOST_PREFIX + (e.root ? 60 : 0)
  let total = 0
  for (const w of words) {
    // Part of the site's name: "shippo" in apps.shippo.com.
    const h = hit(e.host, w)
    const t = h === 2 ? 0 : hit(e.fTitle, w)
    const s = h === 2 ? 600 : t === 2 ? (e.fTitle.startsWith(w) ? 450 : 400) : h ? 260 : t ? 150 : hit(e.address, w) * 100
    if (!s) return 0
    total += s
  }
  return total / words.length
}

/** Up to ~150 points for pages opened often and lately. */
function habit(visits, at, now) {
  const often = Math.min(90, 26 * Math.log2(1 + visits))
  const lately = at ? 60 * Math.pow(2, -Math.max(0, now - at) / (14 * DAY)) : 0
  return often + lately
}

const cleanTyped = (q) => fold(q).trim().replace(/\s+/g, ' ')

/**
 * Pages matching what's typed, best first:
 * [{ type: 'tab', id, url, title, sub } | { type: 'open', kind, url, title, sub }].
 * An open tab wins over the same page in bookmarks or history.
 */
export function rankPages(index, query, { tabs = [], isPrivate = false, activeId = null, limit = 6, now = Date.now() } = {}) {
  const typedRaw = cleanTyped(query)
  if (!typedRaw) return []
  const typed = typedRaw.includes(' ') ? '' : typedRaw.replace(/^https?:\/\//, '').replace(/^www\./, '')
  const words = typed ? [typed] : typedRaw.split(' ')
  if (!words[0]) return []
  const found = []
  const tabKeys = new Set()

  for (const t of tabs) {
    // Private tabs are only offered while you're in a private tab yourself.
    if (!t || t.id === activeId || (t.private && !isPrivate)) continue
    const p = tabParts(String(t.url || ''))
    if (!p.host) continue
    const title = String(t.title || '')
    const s = matchPage({ ...p, fTitle: fold(title) }, words, typed)
    if (!s || tabKeys.has(p.key)) continue
    tabKeys.add(p.key)
    found.push({ score: s + 120, type: 'tab', kind: 'tab', id: t.id, url: t.url, title: title || p.host, sub: displayAddress(t.url) })
  }

  for (const e of index?.pages || []) {
    const s = matchPage(e, words, typed)
    if (s && !tabKeys.has(e.key)) found.push({ score: s + habit(e.visits, e.at, now) + (e.kind === 'bookmark' ? 45 : 0), e })
  }
  found.sort((a, b) => b.score - a.score)
  return found.slice(0, limit).map((f) => {
    if (!f.e) return f
    return { score: f.score, type: 'open', kind: f.e.kind, url: f.e.url, title: f.e.title || displayAddress(f.e.url), sub: displayAddress(f.e.url) }
  })
}

/** Your own past searches that match, best first: ['blue lamp', …]. */
export function rankTerms(index, query, { limit = 3, now = Date.now() } = {}) {
  const q = cleanTyped(query)
  if (!q) return []
  const words = q.split(' ')
  const found = []
  for (const t of index?.terms || []) {
    if (t.key === q) continue
    let s = 0
    if (t.key.startsWith(q)) s = 300
    else if (words.every((w) => hit(t.key, w) === 2)) s = 150
    if (s) found.push({ s: s + habit(t.visits, t.at, now), text: t.text })
  }
  return found.sort((a, b) => b.s - a.s).slice(0, limit).map((f) => f.text)
}

/**
 * Every row to show, in order: pages on a site whose name you're typing, what
 * Go would do, other pages, your past searches, then live suggestions. Live
 * ones arrive late, so they go last and never move a row under your finger.
 */
export function suggestionRows(index, query, { tabs = [], isPrivate = false, activeId = null, live = [], limit = 8, now = Date.now() } = {}) {
  const q = String(query || '').trim()
  // ">" is the command bar and "?" asks Bitter.
  if (!q || /^[>?]/.test(q)) return []
  const pages = rankPages(index, q, { tabs, isPrivate, activeId, limit: 5, now })
  const rows = []
  const sites = pages.filter((p) => p.score >= HOST_PREFIX).slice(0, 3)
  const page = (p) => ({ key: p.type === 'tab' ? `t:${p.id}` : `u:${p.url}`, ...p, fill: p.url })
  const term = (text, source) => ({ key: `s:${text.toLowerCase()}`, type: 'search', source, text, title: text, sub: source === 'past' ? 'You searched this before' : '', fill: text })
  for (const p of sites) rows.push(page(p))
  if (isAddress(q)) {
    const url = /^https?:\/\//i.test(q) ? q : `https://${q}`
    if (!rows.some((r) => addressKey(r.url) === addressKey(url))) rows.push({ key: 'go', type: 'open', kind: 'go', url, title: q, sub: 'Go to this address', fill: q })
  } else rows.push({ ...term(q, 'typed'), key: 'typed', sub: 'Search' })
  for (const p of pages) if (!sites.includes(p)) rows.push(page(p))
  const seen = new Set([q.toLowerCase()])
  const addTerms = (list, source, max) => {
    let n = 0
    for (const text of list) {
      const k = text.toLowerCase()
      if (n >= max || seen.has(k)) continue
      seen.add(k)
      rows.push(term(text, source))
      n++
    }
  }
  addTerms(rankTerms(index, q, { now }), 'past', 3)
  const own = rows.slice(0, limit)
  rows.length = 0
  rows.push(...own)
  if (!isPrivate) addTerms(live, 'live', 5)
  return rows
}

// ---------- live suggestions from the search engine ----------

// Each engine's own public suggestion address, so what you type only goes to
// the company that would get the search anyway. Engines without one here
// (Startpage, Mojeek, custom) never get anything while you type.
const LIVE = {
  duckduckgo: 'https://duckduckgo.com/ac/?type=list&q=%s',
  brave: 'https://search.brave.com/api/suggest?q=%s',
  google: 'https://www.google.com/complete/search?client=firefox&ie=utf-8&oe=utf-8&q=%s',
  bing: 'https://www.bing.com/osjson.aspx?query=%s',
  ecosia: 'https://ac.ecosia.org/autocomplete?type=list&q=%s',
  qwant: 'https://api.qwant.com/v3/suggest?locale=en_US&version=2&q=%s',
  kagi: 'https://kagi.com/api/autosuggest?q=%s',
}

export const hasLive = (engine) => Object.prototype.hasOwnProperty.call(LIVE, engine || 'duckduckgo')

export const engineName = (engine) => SEARCH_ENGINES[engine]?.label || SEARCH_ENGINES.duckduckgo.label

/** Is the setting on? Not set yet = on for private engines, off for ones that track you. */
export function liveOn(state) {
  return hasLive(state?.searchEngine) && (state?.searchSuggestions ?? !!SEARCH_ENGINES[state?.searchEngine || 'duckduckgo']?.private) && !state?.kids?.on
}

const SECRET_WORDS = /\b(pass(word|code|phrase|wd)?|pwd|pin|cvv|cvc|otp|ssn|iban|secret|api ?key|token|login)\b\s*(is\b|:|=|\d)/i

/**
 * Text that must never leave the phone while it's being typed: addresses,
 * emails, card/phone/account numbers and things that may be passwords.
 * Errs on the side of keeping quiet; pressing Go still searches as usual.
 */
export function looksPrivate(text) {
  const s = String(text || '').trim()
  if (/^[>?]/.test(s) || s.length > 80) return true
  if (/@|:\/\/|\\/.test(s)) return true
  if (SECRET_WORDS.test(s)) return true
  // Four or more digits on their own, or six in a row however they're spaced.
  if (/^[\d\s()+./-]*$/.test(s) && s.replace(/\D/g, '').length >= 4) return true
  if (/\d(?:[\s().-]*\d){5,}/.test(s)) return true
  for (const w of s.split(/\s+/)) {
    if (/[^\s.]\.[^\s.]{2,}/.test(w) || /^localhost\b/i.test(w) || /\w\/\w*\//.test(w) || /^\w+:/.test(w)) return true
    if (w.length > 24) return true
    const digit = /\d/.test(w)
    const letter = /\p{L}/u.test(w)
    if (w.length >= 6 && letter && /[!#$%^*=+~<>{}[\]|;]|_/.test(w)) return true
    if (w.length >= 8 && letter && digit) return true
    if (w.length >= 6 && digit && /\p{Ll}/u.test(w) && /\p{Lu}/u.test(w)) return true
    if ((w.match(/\p{Ll}\p{Lu}/gu) || []).length >= 2) return true
  }
  return false
}

/** May this text be sent to the search engine for suggestions right now? */
export function mayAskLive(text, state, isPrivate) {
  const s = String(text || '').trim()
  return !isPrivate && liveOn(state) && s.length >= 2 && !looksPrivate(s)
}

export function liveUrl(engine, text) {
  const id = engine || 'duckduckgo'
  return hasLive(id) ? LIVE[id].replace('%s', encodeURIComponent(String(text).trim())) : ''
}

/** Suggestion words out of an engine's answer: ["q", ["a", "b"]], or Qwant's items. */
export function parseLive(body) {
  let j = body
  if (typeof body === 'string') {
    try {
      j = JSON.parse(body)
    } catch {
      return []
    }
  }
  const list = Array.isArray(j) && Array.isArray(j[1]) ? j[1] : Array.isArray(j?.data?.items) ? j.data.items.map((i) => i?.value) : []
  return list
    .filter((s) => typeof s === 'string')
    .map((s) => s.replace(/[\x00-\x1f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, '').replace(/\s+/g, ' ').trim())
    .filter((s) => s && s.length <= 120)
    .slice(0, 8)
}

/**
 * Debounced, cancellable lookup. ask(text, state, isPrivate) waits for a
 * pause in typing, drops the answer if you've typed on, and calls
 * onResult({ query, list }). Anything not allowed is never requested.
 */
export function createLiveLookup({ onResult, fetchImpl = (...a) => fetch(...a), delay = 220, timeout = 3000 }) {
  let timer = null
  let abort = null
  let turn = 0
  const recent = new Map() // kept in memory only, for deleting and retyping

  const cancel = () => {
    turn++
    clearTimeout(timer)
    timer = null
    abort?.abort()
    abort = null
  }

  const ask = (text, state, isPrivate) => {
    cancel()
    const query = String(text || '').trim()
    if (!mayAskLive(query, state, isPrivate)) return false
    const url = liveUrl(state?.searchEngine, query)
    if (recent.has(url)) {
      onResult({ query, list: recent.get(url) })
      return true
    }
    const mine = turn
    timer = setTimeout(async () => {
      const ctl = new AbortController()
      abort = ctl
      const giveUp = setTimeout(() => ctl.abort(), timeout)
      try {
        // No cookies: the lookup isn't tied to any account you're signed in to.
        const res = await fetchImpl(url, { signal: ctl.signal, credentials: 'omit', headers: { Accept: 'application/json' } })
        const list = res.ok && res.status !== 204 ? parseLive(await res.text()) : []
        if (mine !== turn) return
        if (res.ok) {
          recent.set(url, list)
          if (recent.size > 40) recent.delete(recent.keys().next().value)
        }
        onResult({ query, list })
      } catch {
        // Offline, slow or cancelled: your own suggestions are still there.
      } finally {
        clearTimeout(giveUp)
      }
    }, delay)
    return true
  }

  return { ask, cancel }
}
