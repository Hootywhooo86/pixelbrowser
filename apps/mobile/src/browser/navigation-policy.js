// What happens to each address a page wants to open. One pure decision so it
// can be tested; App.js carries it out.
//
// req: { url, isTopFrame, hasGesture }  (Android sends all three; iPhone may
// leave some out, and missing means "top frame" and "unknown").

import { isWeb, sameAddress } from './address.js'

/** A rewrite that leads back to an address just asked for would loop. */
export const LOOP_MS = 8000

/**
 * deps: { kidsCheck, upgradeUrl, isDangerous, cleanLink, isBlocked, looksLikeDownload,
 *         last: { url, at } | undefined, now, nativeDownloads, pageUrl }
 * -> { action: 'allow' | 'ignore' | 'load' | 'upgrade' | 'kids' | 'danger' | 'external' | 'fetch' | 'download', url?, ...}
 */
export function decide(req, deps) {
  const { url } = req
  const top = req.isTopFrame !== false
  const app = !/^(https?|about|blob|data|javascript|file):/i.test(url)

  if (!top) {
    // Frames: ads can't throw you into other apps, and pages that build a
    // frame from blob: or data: just work.
    if (app) return req.hasGesture ? { action: 'external', url } : { action: 'ignore' }
    return isWeb(url) && deps.isBlocked(url, deps.pageUrl) ? { action: 'ignore' } : { action: 'allow' }
  }
  if (app) return { action: 'external', url, asked: req.hasGesture !== false }
  if (/^(blob|data):/i.test(url)) return { action: 'fetch', url }
  if (!isWeb(url)) return { action: 'allow' }

  const kids = deps.kidsCheck(url)
  if (kids.redirect) return { action: 'load', url: kids.redirect }
  if (kids.blocked) return { action: 'kids', url }

  const risky = deps.isDangerous(url)
  if (risky) return { action: 'danger', url, risky }

  const justAsked = (to) => !!deps.last && deps.now - deps.last.at < LOOP_MS && sameAddress(deps.last.url, to)

  const secure = deps.upgradeUrl(url)
  if (secure && !justAsked(secure)) return { action: 'upgrade', url: secure, from: url }

  const clean = deps.cleanLink(url)
  if (clean !== url && !justAsked(clean)) return { action: 'load', url: clean }

  // Android: the web view hands files to the app itself, sign-in included.
  if (!deps.nativeDownloads && deps.looksLikeDownload(url)) return { action: 'download', url }
  return { action: 'allow', url }
}
