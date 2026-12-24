// What to do with each request. No browser parts in here, so it can be tested.
/* global createMatcher, hostOf, findIn */
const lines = (text) => String(text || '').split('\n').filter(Boolean)

// eslint-disable-next-line no-unused-vars
function createShield() {
  let on = true
  let siteOff = new Set()
  let matcher = null
  let proxies = null // Tor mode: [{ type, host, port, proxyDNS }]
  const moves = new Map() // address -> where to go instead (https, without tracking tags)

  return {
    rules(m) {
      const json = JSON.parse(m.paths || '{}')
      matcher = createMatcher({ block: lines(m.block), block3p: lines(m.block3p), allow: lines(m.allow), pageAllow: lines(m.pageAllow), ...json })
    },
    state(m) {
      on = m.on !== false
      siteOff = new Set(m.siteOff || [])
    },
    proxy(m) {
      proxies = m.list?.length ? m.list : null
    },
    move(m) {
      moves.set(m.from, m.to)
      if (moves.size > 50) moves.delete(moves.keys().next().value)
    },
    /** For browser.proxy.onRequest. With Tor on there's no direct way out. */
    route: () => proxies || { type: 'direct' },
    /** { cancel } | { redirectUrl } | {}, and `page` when something was blocked. */
    request(d) {
      if (d.type === 'main_frame') {
        const to = moves.get(d.url)
        moves.delete(d.url)
        return to && d.method === 'GET' && to !== d.url ? { redirectUrl: to } : {}
      }
      if (!on || !matcher || !/^(https?|wss?):/i.test(d.url)) return {}
      const above = d.frameAncestors || []
      const page = above.length ? above[above.length - 1].url : d.documentUrl || d.originUrl || ''
      const host = hostOf(page)
      if (host && findIn(siteOff, host)) return {}
      return matcher.isBlocked(d.url, page) ? { cancel: true, page } : {}
    },
  }
}
