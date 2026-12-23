// Shipping desk logic: which downloads are labels or invoices, which package
// a file belongs to, and how packages are grouped. Pure (no React Native):
// tested in apps/mobile/test/shipping.test.mjs.
//
// Nothing here guesses. A file belongs to a package only when you linked it
// or the package's tracking number is in the file's name or address, and a
// package only has a status or expected day when one was really recorded.

import { detectTracking } from '@pixelbrowser/tracking-core'

export const SHIPPO_LABELS_URL = 'https://apps.goshippo.com/shipments'

// ---------- files ----------

// Sites whose downloads are shipping papers.
const SHIP_SITES = [
  [/(^|\.)goshippo\.com$|^shippo-delivery[a-z0-9-]*\.s3\b.*\.amazonaws\.com$/, 'Shippo'],
  [/(^|\.)ups\.com$/, 'UPS'],
  [/(^|\.)usps\.com$/, 'USPS'],
  [/(^|\.)fedex\.com$/, 'FedEx'],
  [/(^|\.)(canadapost-postescanada\.ca|canadapost\.ca)$/, 'Canada Post'],
  [/(^|\.)dhl\.(com|de)$/, 'DHL'],
  [/(^|\.)purolator\.com$/, 'Purolator'],
  [/(^|\.)pirateship\.com$/, 'Pirate Ship'],
  [/(^|\.)shipstation\.com$/, 'ShipStation'],
  [/(^|\.)stamps\.com$/, 'Stamps.com'],
  [/(^|\.)easyship\.com$/, 'Easyship'],
  [/(^|\.)chitchats\.com$/, 'Chit Chats'],
  [/(^|\.)stallionexpress\.ca$/, 'Stallion Express'],
]

const hostOf = (url) => (/^https?:\/\/(?:[^/?#@]*@)?([^/?#:]+)/i.exec(String(url || '')) || [])[1]?.toLowerCase() || ''

// "label_9400.pdf" → "label 9400 pdf", "shippingLabel" → "shipping label".
const words = (name) =>
  String(name || '')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/[^A-Za-z0-9\u00c0-\uffff]+/g, ' ')
    .toLowerCase()

/** Downloads made from a private tab never show up here. */
export const isPrivateFile = (d) => !!(d?.private || d?.isPrivate || d?.incognito || d?.fromPrivate)

const isPaper = (d) => /pdf|^image\/(png|jpe?g|gif)|zpl/i.test(d?.mimeType || '') || /\.(pdf|png|jpe?g|gif|zpl)$/i.test(d?.filename || '')

/** Shipping site a file came from ('Shippo', 'UPS'…), or ''. */
export function siteOfFile(d) {
  for (const url of [d?.url, d?.pageUrl, d?.referer]) {
    const host = hostOf(url)
    const s = host && SHIP_SITES.find(([re]) => re.test(host))
    if (s) return s[1]
  }
  return ''
}

/**
 * What a download is: { kind: 'label' | 'invoice' | 'other', why, site }.
 * `mark` is your own choice and always wins. "why" is shown on screen.
 */
export function classifyFile(d, mark) {
  const site = siteOfFile(d)
  if (mark === 'label' || mark === 'invoice' || mark === 'other') return { kind: mark, why: 'Marked by you', site }
  if (!isPaper(d)) return { kind: 'other', why: '', site }
  const w = ` ${words(d.filename)} `
  if (/ (commercial )?invoices? | facture | receipt | packing (slip|list) | packingslip /.test(w)) return { kind: 'invoice', why: site ? `From ${site}` : 'Named like an invoice', site }
  if (/ (shipping|return|postage|ship)? ?labels? | shiplabel | shippinglabel | waybill | etiquette | shippo /.test(w)) return { kind: 'label', why: site ? `From ${site}` : 'Named like a label', site }
  // Label files served by Shippo often have a random name (its end-of-day manifests don't).
  if (site === 'Shippo' && !/ manifest | scan ?form /.test(w)) return { kind: 'label', why: 'From Shippo', site }
  return { kind: 'other', why: '', site }
}

/** Is this exact tracking number in the text, not as part of a longer one? */
function hasNumber(text, number) {
  const n = String(number || '').toUpperCase()
  if (n.length < 8) return false
  const re = new RegExp(`(^|[^0-9A-Z])${n.replace(/[^0-9A-Z]/g, '').split('').join('[ -]?')}($|[^0-9A-Z])`)
  let t = String(text || '')
  try {
    t = decodeURIComponent(t)
  } catch {}
  return re.test(t.toUpperCase())
}

/**
 * The package a file belongs to: { pkg, how: 'linked' | 'number' }, or null
 * when that isn't known.
 */
export function packageForFile(d, packages, link) {
  if (link?.packageId) {
    const pkg = packages.find((p) => p.id === link.packageId)
    if (pkg) return { pkg, how: 'linked' }
  }
  if (link?.packageId === '') return null // you unlinked it
  const hits = packages.filter((p) => hasNumber(d?.filename, p.number) || hasNumber(d?.url, p.number))
  return hits.length === 1 ? { pkg: hits[0], how: 'number' } : null
}

/**
 * Tracking numbers in a file's name that aren't saved yet. Only the long or
 * lettered kinds with a check digit: a short number is as likely a date or order.
 */
export function numbersInName(d, packages = []) {
  const saved = new Set(packages.map((p) => p.number))
  return detectTracking(String(d?.filename || '').replace(/\.[a-z0-9]{2,4}$/i, '').replace(/[^A-Za-z0-9]+/g, ' | ')).filter(
    (t) => !saved.has(t.number) && (t.number.length >= 18 || /^[A-Z]{2}\d{9}[A-Z]{2}$/.test(t.number))
  )
}

/**
 * Downloads → { papers, others }. `papers` are labels and invoices, `others`
 * the remaining PDFs and pictures (so one with an unhelpful name can be marked).
 * Each: { file, kind, why, site, pkg, how }.
 */
export function shippingFiles(downloads, packages, links = {}) {
  const papers = []
  const others = []
  for (const file of downloads || []) {
    if (!file || file.status !== 'done' || isPrivateFile(file) || !(isPaper(file) || links[file.id]?.kind)) continue
    const link = links[file.id]
    const c = classifyFile(file, link?.kind)
    const known = packageForFile(file, packages, link)
    const row = { file, ...c, pkg: known?.pkg || null, how: known?.how || '' }
    ;(c.kind === 'other' ? others : papers).push(row)
  }
  const newest = (a, b) => (b.file.startedAt || 0) - (a.file.startedAt || 0)
  return { papers: papers.sort(newest), others: others.sort(newest) }
}

// ---------- packages ----------

export const GROUPS = [
  { id: 'late', title: 'Late' },
  { id: 'moving', title: 'On the way' },
  { id: 'delivered', title: 'Delivered' },
  { id: 'unknown', title: 'Unknown' },
]

const pad = (n) => String(n).padStart(2, '0')

/** 'YYYY-MM-DD' in the phone's own time. */
export function dayKey(at = Date.now()) {
  const d = new Date(at)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

/** A real calendar day as 'YYYY-MM-DD', or ''. */
export function parseDay(text) {
  const m = /^\s*(\d{4})-(\d{1,2})-(\d{1,2})\s*$/.exec(String(text || ''))
  if (!m) return ''
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
  if (d.getMonth() !== Number(m[2]) - 1 || d.getDate() !== Number(m[3])) return ''
  return dayKey(d.getTime())
}

/** The day `n` days from now. */
export function dayFromNow(n, now = Date.now()) {
  const d = new Date(now)
  return dayKey(new Date(d.getFullYear(), d.getMonth(), d.getDate() + n).getTime())
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
export function showDay(key) {
  const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(key || '')
  return m ? `${MONTHS[Number(m[2]) - 1]} ${Number(m[3])}` : ''
}

const daysBetween = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000)

/**
 * Where a package stands, only from what was recorded on it:
 *   status: 'moving' | 'delivered', statusAt, expectedOn: 'YYYY-MM-DD'
 * Returns { group, text }. Late means the expected day has passed and it
 * isn't marked delivered. With nothing recorded it says so.
 */
export function packageState(p, now = Date.now()) {
  const today = dayKey(now)
  const due = parseDay(p?.expectedOn)
  if (p?.status === 'delivered') return { group: 'delivered', text: `Marked delivered${p.statusAt ? ` ${showDay(dayKey(p.statusAt))}` : ''}` }
  if (due && due < today) {
    const n = daysBetween(due, today)
    return { group: 'late', text: `Expected ${showDay(due)}, ${n} ${n === 1 ? 'day' : 'days'} ago. Not marked delivered` }
  }
  const expect = due ? (due === today ? 'expected today' : `expected ${showDay(due)}`) : ''
  if (p?.status === 'moving') return { group: 'moving', text: `Marked on the way${expect ? `, ${expect}` : ''}` }
  return { group: 'unknown', text: `No status yet${expect ? `, ${expect}` : ''}` }
}

/** Packages in the four groups, each package with its `state`. */
export function groupPackages(packages, now = Date.now()) {
  const out = Object.fromEntries(GROUPS.map((g) => [g.id, []]))
  for (const p of packages || []) {
    const state = packageState(p, now)
    out[state.group].push({ ...p, state })
  }
  const soonest = (a, b) => (a.expectedOn || '9999').localeCompare(b.expectedOn || '9999') || (b.addedAt || 0) - (a.addedAt || 0)
  out.late.sort(soonest)
  out.moving.sort(soonest)
  out.delivered.sort((a, b) => (b.statusAt || 0) - (a.statusAt || 0))
  out.unknown.sort(soonest)
  return out
}

// ---------- search ----------

const squash = (s) => String(s || '').toLowerCase().replace(/[\s-]/g, '')

/** Every word must appear; tracking numbers match with or without spaces. */
export function matches(query, texts, numbers = []) {
  const q = String(query || '').trim().toLowerCase()
  if (!q) return true
  const compact = squash(q)
  if (compact.length >= 3 && /\d/.test(compact) && numbers.some((n) => squash(n).includes(compact))) return true
  const hay = [...texts, ...numbers].join(' ').toLowerCase()
  return q.split(/\s+/).every((w) => hay.includes(w))
}

export const packageMatches = (p, q) => matches(q, [p.label, p.carrierName], [p.number])
export const fileMatches = (r, q) => matches(q, [r.file.filename, r.site, r.kind, r.pkg?.label, r.pkg?.carrierName], [r.pkg?.number || ''])

// ---------- links between files and packages ----------

/**
 * New links map after a change to one file. Links are { [fileId]: { packageId?, kind? } };
 * ones for files that are gone are dropped.
 */
export function changeLink(links, fileId, change, fileIds) {
  const keep = new Set([...fileIds, fileId])
  const out = {}
  for (const [id, l] of Object.entries(links || {})) if (keep.has(id)) out[id] = l
  out[fileId] = { ...out[fileId], ...change }
  return out
}

// ---------- the open page ----------

/**
 * Expression that returns text around anything shaped like a tracking number.
 * Run only when you tap the button; the app checks the numbers itself and
 * nothing is sent anywhere.
 */
export const READ_TRACKING_JS = `(function(){
  var text = ((document.body && document.body.innerText) || '').slice(0, 300000);
  var re = /\\b(1Z[0-9A-Z]{16}|TBA\\d{12}|JJ?D\\d{16,20}|[A-Z]{2}\\d{9}[A-Z]{2}|[A-Z]{3}\\d{9}|\\d(?:[ ]?\\d){9,21})\\b/gi;
  var parts = [], m;
  while ((m = re.exec(text)) && parts.length < 200) parts.push(text.slice(Math.max(0, m.index - 80), m.index + m[0].length + 80).replace(/\\s+/g, ' '));
  return parts.join(' | ');
})()`

/** Numbers found in the page's text: [{ carrier, carrierName, number, url, saved }]. */
export function numbersOnPage(text, packages = []) {
  const saved = new Set(packages.map((p) => p.number))
  return detectTracking(text).map((t) => ({ ...t, saved: saved.has(t.number) }))
}
