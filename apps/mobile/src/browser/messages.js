// Web pages talk to the app with postMessage, and any page can send anything.
// Every message is checked here first: right shape, right frame, right site.

import { originOf } from './address.js'

const str = (v) => typeof v === 'string'
const obj = (v) => !!v && typeof v === 'object' && !Array.isArray(v)

const SHAPES = {
  __bitPrintHtml: (v) => obj(v) && str(v.html),
  __bitMedia: obj,
  __bitImage: (v) => obj(v) && str(v.src || v.url || ''),
  __bitExternal: (v) => str(v) && /^(tel|sms|smsto|mailto|geo|intent|market|whatsapp):/i.test(v),
  __bitPick: (v) => v === null || v === false || (obj(v) && str(v.selector)),
  __bitTrackingText: (v) => str(v) || obj(v) || Array.isArray(v),
  __bitClip: obj,
  __bitFile: (v) => obj(v) && str(v.name),
  __bitDownload: (v) => obj(v) && str(v.url),
  __bitDownloadError: obj,
  __bitDlLog: obj,
  __bitFind: obj,
  __bitPermission: (v) => obj(v) && Array.isArray(v.kinds) && v.kinds.every((k) => /^(camera|microphone|location)$/.test(k)),
  __bitLogin: (v) => obj(v) && str(v.password),
  __bitNeedFill: obj,
  __bitAlias: obj,
}
const FROM_FRAMES = ['__bitBlocked', '__bitConsent', '__bitMedia', '__bitVideo', '__bitFullscreen']

/**
 * The message, or null if it should be ignored. Site names the page claims
 * (for passwords and permissions) are replaced by the tab's real address.
 */
export function checkMessage(raw, { pageUrl, isMainFrame }) {
  let msg
  try {
    msg = typeof raw === 'string' ? JSON.parse(raw) : raw
  } catch {
    return null
  }
  if (!obj(msg)) return null
  const keys = Object.keys(msg).filter((k) => k.startsWith('__bit') || k === '__pixel')
  for (const k of keys) if (SHAPES[k] && !SHAPES[k](msg[k])) return null
  if (isMainFrame === false && keys.some((k) => !FROM_FRAMES.includes(k))) return null

  const origin = originOf(pageUrl)
  if (msg.__bitLogin || msg.__bitNeedFill) {
    const key = msg.__bitLogin ? '__bitLogin' : '__bitNeedFill'
    if (!origin || (msg[key].url && originOf(msg[key].url) !== origin)) return null
    msg = { ...msg, [key]: { ...msg[key], url: pageUrl } }
  }
  if (msg.__bitPermission) {
    if (!origin) return null
    msg = { ...msg, __bitPermission: { ...msg.__bitPermission, host: origin.replace(/^https?:\/\//, '').replace(/:\d+$/, '') } }
  }
  return msg
}
