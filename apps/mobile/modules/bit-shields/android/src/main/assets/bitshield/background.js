// Bit Shields inside the engine: stops ad and tracker requests, and sends
// everything through Tor when Tor mode is on. Pages wait until the app has said
// which of these are on, so nothing slips out first.
/* global createShield, hostOf */
const shield = createShield()
let known = false
let start
const started = new Promise((r) => (start = r))
let port = null
let blocked = new Map() // "page\nhost" -> how many
let telling = null

function tell() {
  telling = null
  const list = [...blocked].map(([k, n]) => [...k.split('\n'), n])
  blocked = new Map()
  // As text: the engine drops messages with a list of lists in them.
  port?.postMessage({ type: 'blocked', list: JSON.stringify(list) })
}

function decide(d) {
  const { page, ...answer } = shield.request(d)
  if (answer.cancel) {
    const key = `${page.split('#')[0]}\n${hostOf(d.url)}`
    blocked.set(key, (blocked.get(key) || 0) + 1)
    telling = telling || setTimeout(tell, 400)
  }
  return answer
}

browser.webRequest.onBeforeRequest.addListener((d) => (known ? decide(d) : started.then(() => decide(d))), { urls: ['<all_urls>'] }, ['blocking'])
browser.proxy.onRequest.addListener(() => (known ? shield.route() : started.then(() => shield.route())), { urls: ['<all_urls>'] })

function connect() {
  port = browser.runtime.connectNative('bitShield')
  port.onMessage.addListener((m) => {
    try {
      if (m.type === 'start') {
        known = true
        start()
      } else shield[m.type]?.(m)
    } catch (e) {
      port?.postMessage({ type: 'log', text: String(e) })
    }
    if (m.n) port?.postMessage({ type: 'done', n: m.n })
  })
  port.onDisconnect.addListener(() => {
    port = null
    setTimeout(connect, 250)
  })
}
connect()
