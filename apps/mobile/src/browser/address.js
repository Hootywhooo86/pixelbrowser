// Reading and comparing web addresses. No app imports, so Node can test it.

const parts = (url) => String(url || '').match(/^([a-z][a-z0-9+.-]*):\/\/(?:[^/?#@]*@)?(\[[^\]]+\]|[^/?#:]*)(:\d+)?([^?#]*)(\?[^#]*)?(#.*)?$/i)

export const isWeb = (url) => /^https?:\/\//i.test(url || '')

export function hostOf(url) {
  const m = parts(url)
  return m ? (m[2] + (m[3] || '')).toLowerCase() : ''
}

const DEFAULT_PORT = { http: ':80', https: ':443' }

export function originOf(url) {
  const m = parts(url)
  if (!m || !/^https?$/i.test(m[1])) return ''
  const scheme = m[1].toLowerCase()
  const port = m[3] && m[3] !== DEFAULT_PORT[scheme] ? m[3] : ''
  return `${scheme}://${m[2].toLowerCase()}${port}`
}

/** Same page? Ignores host case, a default port and the bare "/" browsers add. */
export function sameAddress(a, b) {
  if (a === b) return true
  const A = parts(a)
  const B = parts(b)
  if (!A || !B || !originOf(a) || originOf(a) !== originOf(b)) return false
  const rest = (m) => (m[4] || '/') + (m[5] || '') + (m[6] || '')
  return rest(A) === rest(B)
}

const LOCAL = /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|[^./]+\.local\b)/i

/**
 * What typed text means: { url, guessed } for an address, or null for a search.
 * `guessed` is true when we added https:// ourselves, so http can be tried next.
 */
export function typedAddress(input) {
  const text = String(input || '').trim()
  if (/^https?:\/\/\S+$/i.test(text)) return { url: text, guessed: false }
  if (/\s/.test(text) || !text) return null
  // Routers, printers and other things on your own network rarely have https.
  if (LOCAL.test(text) && /^([\w-]+\.)*[\w-]+(:\d+)?([/?#]|$)/.test(text)) return { url: `http://${text}`, guessed: false }
  if (/^[^\s/?#@]+\.[^\s/?#@.\d][^\s/?#@.]+(:\d+)?([/?#]|$)/.test(text) || /^\d{1,3}(\.\d{1,3}){3}(:\d+)?([/?#]|$)/.test(text)) return { url: `https://${text}`, guessed: true }
  return null
}
