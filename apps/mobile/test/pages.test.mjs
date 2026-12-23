// The scripts the app puts into web pages, run in a real browser on local
// pages. Skipped where Playwright isn't installed.
import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import { createRequire } from 'node:module'
import { resetPhone, start } from './helpers/app.mjs'

let chromium = null
try {
  ;({ chromium } = createRequire(import.meta.url)('playwright'))
} catch {}
const skip = chromium ? false : 'Playwright is not installed'

resetPhone()
const { store, passwords, totp, media, autoconsent, downloadCapture } = await start('store', 'passwords', 'totp', 'media', 'autoconsent', 'download-capture')
await store.loadStore()

const PDF = '%PDF-1.4\n%%EOF'
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='
const pages = new Map()
let server, other, browser, base, otherBase
const listen = (s) => new Promise((r) => s.listen(0, '127.0.0.1', () => r(`http://127.0.0.1:${s.address().port}`)))
const answer = (req, res) => {
  const path = req.url.split('?')[0]
  if (path.endsWith('.pdf') || path === '/labels/77') return res.writeHead(200, { 'content-type': 'application/pdf' }).end(PDF)
  if (path === '/label_regen') return res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ label_url: `${base}/files/regen.pdf` }))
  res.writeHead(200, { 'content-type': 'text/html' }).end(pages.get(path) || '<p>empty</p>')
}

test.before(async () => {
  if (skip) return
  server = http.createServer(answer)
  other = http.createServer(answer) // another site; no CORS headers
  base = await listen(server)
  otherBase = await listen(other)
  browser = await chromium.launch()
})
test.after(async () => {
  await browser?.close()
  server?.close()
  other?.close()
})

let n = 0
/** Open a local page with the given app script in it. msgs collects what it tells the app. */
async function open(html, script, { url } = {}) {
  const context = await browser.newContext()
  const page = await context.newPage()
  const msgs = []
  const popups = []
  context.on('page', (p) => popups.push(p))
  await page.exposeFunction('__toApp', (s) => void msgs.push(JSON.parse(s)))
  await page.addInitScript('if (window.top === window && !window.opener) window.ReactNativeWebView = { postMessage: function(s){ window.__toApp(s) } };')
  if (script) await page.addInitScript(`if (window.top === window && !window.opener) { ${script} }`)
  const path = `/page${++n}`
  pages.set(path, html)
  await page.goto(url || base + path)
  const wait = async (fn, ms = 6000) => {
    for (const end = Date.now() + ms; Date.now() < end; ) {
      const hit = msgs.find(fn)
      if (hit) return hit
      await new Promise((r) => setTimeout(r, 30))
    }
    throw new Error(`Nothing arrived. Got: ${JSON.stringify(msgs).slice(0, 1500)}`)
  }
  return { page, msgs, popups, wait, close: () => context.close() }
}
const file = (m) => m.__bitFile
const textOf = (m) => Buffer.from(m.__bitFile.chunk, 'base64').toString()

// ---------- passwords ----------

const LOGIN = '<form><input name="user" autocomplete="username"><input type="password" name="pw"></form>'
const values = (page) => page.$$eval('input', (l) => l.map((i) => i.value))

test('a password is only filled on exactly its own site, in the top page', { skip }, async () => {
  const { page, close } = await open(LOGIN)
  for (const wrong of [undefined, '', otherBase, base + '/', base.replace('http:', 'https:'), `${base}.evil.example`]) {
    await page.evaluate(passwords.autofillJS('u', 'p"</script>', wrong))
    assert.deepEqual(await values(page), ['', ''], String(wrong))
  }
  await page.evaluate(passwords.autofillJS('u', 'p"</script>', base))
  assert.deepEqual(await values(page), ['u', 'p"</script>'])
  // The same site inside a frame of another page gets nothing.
  pages.set('/login', LOGIN)
  await page.goto(`${otherBase}/empty`)
  await page.setContent(`<iframe src="${base}/login"></iframe>`)
  const frame = await (await page.waitForSelector('iframe')).contentFrame()
  await frame.waitForSelector('input')
  await frame.evaluate(passwords.autofillJS('u', 'p', base))
  assert.deepEqual(await values(frame), ['', ''])
  assert.equal(await frame.evaluate(passwords.HAS_LOGIN_FIELD_JS), false)
  await close()
})

test('a 2FA code is only filled on its own site', { skip }, async () => {
  const { page, close } = await open('<input autocomplete="one-time-code">')
  await page.evaluate(totp.otpFillJS('123456', otherBase))
  await page.evaluate(totp.otpFillJS('123456'))
  assert.deepEqual(await values(page), [''])
  await page.evaluate(totp.otpFillJS('123456', base))
  assert.deepEqual(await values(page), ['123456'])
  await close()
})

test('HAS_LOGIN_FIELD_JS sees login boxes and nothing else', { skip }, async () => {
  const { page, close } = await open('')
  for (const [html, want] of [
    [LOGIN, true],
    ['<input autocomplete="username webauthn">', true],
    ['<form action="/signin"><input type="email"></form>', true],
    ['<input type="password" style="display:none">', false],
    ['<div style="visibility:hidden"><input type="password"></div>', false],
    ['<input type="password" autocomplete="new-password">', false],
    ['<form class="newsletter"><input type="email"></form>', false],
    ['<input type="search">', false],
    ['', false],
  ]) {
    await page.setContent(html)
    assert.equal(await page.evaluate(passwords.HAS_LOGIN_FIELD_JS), want, html)
  }
  await close()
})

test('asks to fill when a password box is added or revealed, not for other changes', { skip }, async () => {
  const { page, msgs, wait, close } = await open('<button id="next">Next</button><div id="x"></div><input type="password" id="later" style="display:none">', passwords.CAPTURE_LOGIN_JS)
  await page.evaluate(() => {
    for (let i = 0; i < 50; i++) document.getElementById('x').append(document.createElement('p'))
    document.getElementById('later').className = 'y'
  })
  await page.waitForTimeout(600)
  assert.equal(msgs.length, 0)
  await page.evaluate(() => (document.getElementById('x').innerHTML = '<div><input type="password"></div>'))
  assert.ok((await wait((m) => m.__bitNeedFill)).__bitNeedFill.url.startsWith(base))
  msgs.length = 0
  await page.evaluate(() => {
    document.getElementById('x').innerHTML = ''
    document.getElementById('next').onclick = () => (document.getElementById('later').style.display = '')
  })
  await page.click('#next')
  await wait((m) => m.__bitNeedFill)
  await close()
})

// ---------- media ----------

test('background play: forms still see blur, and pages only stay "visible" after playing sound', { skip }, async () => {
  const { page, close } = await open('<input id="a"><input id="b"><video></video>', media.BACKGROUND_PLAY_JS)
  await page.evaluate(() => {
    window.seen = []
    document.getElementById('a').addEventListener('blur', () => window.seen.push('field'))
    document.addEventListener('blur', (e) => window.seen.push(`capture ${e.target.id}`), true)
    document.addEventListener('visibilitychange', () => window.seen.push('visibility'))
    window.addEventListener('blur', () => window.seen.push('window'))
    // A page that really is in the background.
    window.fakeHidden = () => {
      document.dispatchEvent(new Event('visibilitychange'))
      window.dispatchEvent(new Event('blur'))
      const s = window.seen
      window.seen = []
      return s
    }
  })
  await page.focus('#a')
  await page.focus('#b')
  assert.deepEqual(await page.evaluate(() => window.fakeHidden()), ['field', 'capture a', 'visibility', 'window'].sort((x, y) => (x === 'capture a' ? -1 : y === 'capture a' ? 1 : 0)))
  const play = (muted) => page.evaluate((m) => {
    const v = document.querySelector('video')
    Object.defineProperty(v, 'paused', { configurable: true, get: () => false })
    v.muted = m
    v.dispatchEvent(new Event('playing'))
  }, muted)
  await play(true)
  assert.deepEqual(await page.evaluate(() => window.fakeHidden()), ['visibility', 'window'])
  await play(false)
  assert.deepEqual(await page.evaluate(() => window.fakeHidden()), [])
  assert.deepEqual(await page.evaluate(() => [document.hidden, document.visibilityState]), [false, 'visible'])
  await page.focus('#a')
  await page.focus('#b')
  assert.deepEqual(await page.evaluate(() => window.seen), ['capture b', 'capture a', 'field'])
  await close()
})

// ---------- cookie banners ----------

const clicked = async (html) => {
  const { page, close } = await open(html.replace(/<button/g, '<button onclick="window.hit=this.textContent"'), autoconsent.AUTOCONSENT_JS)
  await page.waitForTimeout(700)
  const hit = await page.evaluate(() => window.hit || null)
  await close()
  return hit
}

test('cookie banners are still declined', { skip }, async () => {
  const words = '<p>We use cookies to improve your experience on this site.</p>'
  assert.equal(await clicked(`<div class="cookie-banner">${words}<div><button>Accept all</button><button>Reject all</button></div></div>`), 'Reject all')
  assert.equal(await clicked(`<div id="consent-popup" role="dialog">${words}<button>OK</button><button>No thanks</button></div>`), 'No thanks')
  assert.equal(await clicked('<div class="gdpr"><p>Wir verwenden Cookies und ähnliche Technologien.</p><button>Alle ablehnen</button></div>'), 'Alle ablehnen')
  assert.equal(await clicked('<div class="consent"><p>With your consent, we and our partners process personal data.</p><button>Decline</button></div>'), 'Decline')
  assert.equal(await clicked(`<div id="onetrust-banner-sdk">${words}<button id="onetrust-reject-all-handler">Reject All</button></div>`), 'Reject All')
})

test('ordinary dialogs are never answered', { skip }, async () => {
  const cookieLine = '<footer>We use cookies. See our cookie policy for more.</footer>'
  for (const html of [
    '<div role="dialog"><p>Sign up for our newsletter and get 10% off your order.</p><button>No thanks</button></div>',
    '<div role="alertdialog"><p>Allow this site to send notifications? See our privacy policy.</p><button>Deny</button></div>',
    '<div role="dialog"><p>Do you accept this invitation to the project?</p><button>Decline</button></div>',
    '<div role="dialog"><p>Maria wants to share her location, see our privacy notice and cookies.</p><button>Refuse</button></div>',
    `<div class="has-cookie-consent"><div role="dialog"><p>Join our mailing list for weekly offers and tips.</p><button>No thanks</button></div>${cookieLine}</div>`,
    '<div class="consent-form"><p>This app wants access to your account. It uses cookies.</p><input type="password"><button>Deny</button></div>',
    '<div class="oauth-consent"><p>Calendar App would like to see your events and your profile.</p><button>Decline</button></div>',
  ]) assert.equal(await clicked(html), null, html)
})

// ---------- downloads: the ways Shippo and others hand over a label ----------

const capture = downloadCapture.CAPTURE_DOWNLOADS_JS
const button = (js, label = 'Download label') => `<script>function go(){ ${js} }</script><button onclick="go()">${label}</button>`
const PDF_BLOB = `new Blob([${JSON.stringify(PDF)}], { type: 'application/pdf' })`
const label = async (js, text) => {
  const t = await open(button(js, text), capture)
  await t.page.click('button')
  return t
}
const oneFile = async (t, check = true) => {
  const m = await t.wait(file)
  await t.page.waitForTimeout(1800) // longer than every safety net waits
  assert.equal(t.msgs.filter((x) => file(x)?.index === 0).length, 1, 'saved exactly once')
  assert.equal(t.popups.length, 0, 'no empty tab')
  if (check) assert.equal(textOf(m), PDF)
  assert.ok(!JSON.stringify(t.msgs).includes('SESSION'))
  await t.close()
  return m.__bitFile
}

test('label: blank pop-up sent to a blob', { skip }, async () => {
  await oneFile(await label(`var w = window.open(''); setTimeout(function(){ var u = URL.createObjectURL(${PDF_BLOB}); w.location = u; URL.revokeObjectURL(u) }, 300)`))
  await oneFile(await label(`var w = window.open('about:blank', '_blank'); setTimeout(function(){ w.location.href = URL.createObjectURL(${PDF_BLOB}) }, 300)`))
})

test('label: blank pop-up sent to a PDF link, or opened again with one', { skip }, async () => {
  const f = await oneFile(await label("var w = window.open('', '_blank'); setTimeout(function(){ w.location.assign('/files/label.pdf') }, 200)"))
  assert.equal(f.name, 'label.pdf')
  await oneFile(await label("var w = window.open(''); setTimeout(function(){ w.open('/files/label.pdf', '_self') }, 200)"))
  await oneFile(await label("var w = window.open(''); setTimeout(function(){ w.location.replace('/labels/77') }, 200)"))
})

test('label: blob opened directly, and a blob link', { skip }, async () => {
  await oneFile(await label(`window.open(URL.createObjectURL(${PDF_BLOB}))`))
  const f = await oneFile(await label(`var a = document.createElement('a'); a.href = URL.createObjectURL(${PDF_BLOB}); a.download = 'mine.pdf'; a.click()`))
  assert.equal(f.name, 'mine.pdf')
})

test('label: PDF frame written into the pop-up', { skip }, async () => {
  await oneFile(await label("var w = window.open(''); w.document.write('<embed src=\"/files/label.pdf\" type=\"application/pdf\">'); w.document.close()", 'Print'))
})

test('label: drawn with document.write and printed', { skip }, async () => {
  const t = await label(`var w = window.open(''); w.document.write('<html><body><img src="${PNG}"><p>To: somebody</p></body></html>'); w.document.close(); w.focus(); w.print(); w.close()`, 'Print label')
  const m = await t.wait((x) => x.__bitPrintHtml)
  assert.match(m.__bitPrintHtml.html, /To: somebody/)
  assert.equal(t.popups.length, 0)
  await t.close()
})

test('label: an answer with a link, a fetched PDF, and a preview frame', { skip }, async () => {
  assert.equal((await oneFile(await label("fetch('/label_regen', { method: 'POST' })"))).name, 'regen.pdf')
  await oneFile(await label("fetch('/files/x.pdf').then(function(r){ return r.blob() })"))
  await oneFile(await label("var x = new XMLHttpRequest(); x.open('GET', '/files/x.pdf'); x.responseType = 'arraybuffer'; x.send()"))
  await oneFile(await label("var f = document.createElement('iframe'); f.src = '/files/label.pdf'; document.body.append(f)"))
})

test('label on another server: handed to the app, without the page\'s cookies', { skip }, async () => {
  const t = await open(button(`document.cookie = 'sid=SESSION'; var w = window.open(''); w.location = '${otherBase}/files/label.pdf'`), capture)
  await t.page.click('button')
  const d = (await t.wait((m) => m.__bitDownload)).__bitDownload
  assert.equal(d.url, `${otherBase}/files/label.pdf`)
  assert.equal(d.needsNative, true)
  assert.ok(!('cookie' in d))
  assert.ok(!JSON.stringify(t.msgs).includes('SESSION'))
  await t.close()
})

test('sign-in pop-ups are real windows that stay open and can answer', { skip }, async () => {
  pages.set('/signin', "<script>opener.postMessage('signed-in', '*')</script>")
  const js = "window.w = window.open('', 'login'); window.addEventListener('message', function(e){ window.got = e.data }); setTimeout(function(){ w.location = '/signin' }, 200)"
  for (const text of ['Sign in with Google', 'Print']) {
    // "Print" gets the stand-in at first; it must hand over to the real window.
    const t = await label(js, text)
    await t.page.waitForFunction(() => window.got === 'signed-in')
    assert.equal(await t.page.evaluate(() => window.w.closed), false, text)
    assert.equal(t.popups.length, 1)
    await t.page.evaluate(() => window.w.close())
    await t.page.waitForFunction(() => window.w.closed === true)
    await t.close()
  }
})

test('without a download tap, PDFs and file links in the background are left alone', { skip }, async () => {
  const t = await label(`URL.createObjectURL(${PDF_BLOB}); fetch('/label_regen'); fetch('/files/x.pdf')`, 'Show more')
  await t.page.waitForTimeout(2500)
  assert.equal(t.msgs.filter(file).length, 0)
  await t.close()
})
