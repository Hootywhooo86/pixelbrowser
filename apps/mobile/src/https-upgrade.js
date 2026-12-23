// HTTPS upgrade: http:// addresses are tried over https:// first. If the
// secure version fails (no certificate, connection refused…), the site is
// remembered as http-only and loaded over http, marked "not secure".
// Setting: state.httpsUpgrade (on unless set to false). Learned hosts live
// in state.httpOnlyHosts on this device only.

import { getState, update } from './store'
import { upgradeUrl as upgradeCore, isUpgradeFailure, hostOfUrl } from './web-tools-core'

export { isUpgradeFailure }

const httpOnly = () => new Set(getState()?.httpOnlyHosts || [])
const pending = new Map() // tabId -> { https, http, doneAt } while an upgraded load is in flight
const recent = new Map() // http address -> { first, last } of its upgrades, to notice sites that send us back

// Android says "load finished" just before it says "that failed".
const LATE_ERROR = 1500
const BOUNCE = 10000

export const httpsUpgradeOn = () => getState()?.httpsUpgrade !== false

const addressKey = (url) => String(url).replace(/#.*$/, '').replace(/^(https?:\/\/[^/?#]+)\/?$/i, '$1/').replace(/^[^/?#]*\/\/[^/?#]+/, (x) => x.toLowerCase().replace(/:80$/, ''))

// The site just got upgraded and asks for http again: it sent us back, and
// upgrading once more would go round in circles. A different http page of the
// same site is normal (an old link), unless it keeps happening.
function bounced(url) {
  const now = Date.now()
  let sameHost = 0
  for (const [k, r] of recent) {
    if (now - r.last > BOUNCE) recent.delete(k)
    else if (hostOfUrl(k) === hostOfUrl(url)) sameHost += 1
  }
  const r = recent.get(addressKey(url))
  // Two questions about the same load can come right after each other.
  return (!!r && now - r.first > 50) || sameHost >= 4
}

/** https:// version of an http:// URL, or null to load it as is. */
export function upgradeUrl(url) {
  if (!httpsUpgradeOn()) return null
  const https = upgradeCore(url, httpOnly())
  if (https && bounced(url)) {
    onUpgradeFailed(url)
    return null
  }
  return https
}

/** Remember that a site only works over http. */
export function onUpgradeFailed(urlOrHost) {
  const host = /^[a-z]+:/i.test(String(urlOrHost)) ? hostOfUrl(urlOrHost) : String(urlOrHost).toLowerCase()
  if (!host) return
  update((s) => {
    const list = new Set(s.httpOnlyHosts || [])
    list.add(host.replace(/^www\./, ''))
    s.httpOnlyHosts = [...list].slice(-500)
  })
}

/** Track an upgraded load so a failure can fall back to http. */
export function noteUpgrade(tabId, httpUrl, httpsUrl) {
  pending.set(tabId, { http: httpUrl, https: httpsUrl, doneAt: 0 })
  const key = addressKey(httpUrl)
  recent.set(key, { first: recent.get(key)?.first || Date.now(), last: Date.now() })
}

/**
 * Call from the WebView's onError. Returns the http:// URL to load instead
 * when the failure was our upgrade, else null.
 */
export function fallbackFor(tabId, failedUrl, description, code) {
  const p = pending.get(tabId)
  if (!p) return null
  if (p.doneAt && Date.now() - p.doneAt > LATE_ERROR) {
    pending.delete(tabId)
    return null
  }
  const sameHost = hostOfUrl(failedUrl || p.https) === hostOfUrl(p.https)
  if (!sameHost || !isUpgradeFailure(description, code)) return null
  pending.delete(tabId)
  onUpgradeFailed(p.http)
  return p.http
}

/**
 * Call from onLoadEnd: the upgraded page loaded (or the user moved on). An
 * error that follows within a moment still counts as this load's.
 */
export function clearUpgrade(tabId) {
  const p = pending.get(tabId)
  if (p && !p.doneAt) p.doneAt = Date.now()
}

/** Forget learned http-only sites (Settings → Shields & privacy). */
export function resetHttpOnly() {
  recent.clear()
  update((s) => (s.httpOnlyHosts = []))
}
