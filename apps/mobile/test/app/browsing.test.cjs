// The things people do all day in a browser, against the real App.js.
const test = require('node:test')
const assert = require('node:assert/strict')
const { start, S } = require('./harness.cjs')

const A = 'https://a.example/'
const B = 'https://b.example/x'
let app
const last = () => S.sources[S.sources.length - 1]

test.before(async () => { app = await start() })
test.beforeEach(async () => {
  await app.go(A)
  await app.load(A)
  for (const k of ['sources', 'commands', 'native', 'alerts', 'injected']) S[k] = []
})
test.after(() => setTimeout(() => process.exit(), 50))

test('typing an address the tab was sent to before loads it again', async () => {
  await app.load(B)
  await app.go(A)
  assert.deepEqual(S.sources, [A])
  await app.load(A)
  await app.load(B)
  await app.go(A)
  assert.deepEqual(S.sources, [A, A])
})

test('Go on the page already open reloads it', async () => {
  await app.go(A)
  assert.deepEqual(S.commands, ['reload'])
})

test('the same tracked link works every time', async () => {
  const dirty = 'https://c.example/p?utm_source=x&id=1'
  const now = Date.now
  let skip = 0
  Date.now = () => now() + skip
  try {
    for (let i = 0; i < 3; i++) {
      skip += 20000
      assert.equal(await app.tap(dirty), false)
      assert.equal(S.sources.length, i + 1)
      assert.equal(last(), 'https://c.example/p?id=1')
      await app.load(last())
      await app.load(A)
    }
  } finally {
    Date.now = now
  }
})

test('a normal link is allowed and shows it is loading at once', async () => {
  assert.equal(await app.tap(B), true)
  assert.ok(app.has('Stop loading'))
  await app.load(B)
  assert.ok(app.has('Reload this page'))
})

test('Stop always brings Reload back', async () => {
  await app.tap(B)
  await app.press('Stop loading')
  assert.deepEqual(S.commands, ['stop'])
  assert.ok(app.has('Reload this page'))
})

test('http-only sites open, and failed pages stay out of history', async () => {
  assert.equal(await app.tap('http://old.example/'), false)
  assert.equal(last(), 'https://old.example/')
  await app.fail('https://old.example/', -6, 'net::ERR_CONNECTION_REFUSED')
  assert.equal(last(), 'http://old.example/')
  await app.flush(900)
  assert.ok(!app.store.liveRecords('history').some((r) => r.data.url === 'https://old.example/'))
})

test('errors show our own page, and Try again retries the same address', async () => {
  await app.go(B)
  await app.fail(B, -2, 'net::ERR_NAME_NOT_RESOLVED')
  assert.ok(/find that site/i.test(app.text()))
  S.sources = []
  await app.press(/try again/i)
  assert.deepEqual(S.sources, [B])
  await app.load(B)
  assert.ok(!/find that site/i.test(app.text()))
})

test('a crashed page comes back with a fresh web view', async () => {
  const dead = app.view()
  await app.act(async () => { dead.props.onRenderProcessGone({ nativeEvent: { didCrash: false } }) })
  await app.flush()
  assert.notEqual(app.view(), dead)
  assert.equal(last(), A)
})

test('system Back: page, then home, then out', async () => {
  assert.equal(await app.back(), true)
  assert.deepEqual(S.commands, ['goBack'])
  await app.load(B, { canGoBack: false })
  assert.equal(await app.back(), true) // to the homepage
  assert.equal(S.webviews.length, 0)
  assert.equal(await app.back(), false) // nothing left: Android leaves the app
})

test('Back in a tab opened by a page returns to that page', async () => {
  await app.event('onOpenTab', { url: B, private: false })
  assert.equal(last(), B)
  await app.load(B, { canGoBack: false })
  assert.equal(await app.back(), true)
  assert.equal(S.webviews.length, 1)
  assert.equal(app.view().props.source.uri, A)
})

test('a tab opened only for a file closes itself', async () => {
  await app.event('onOpenTab', { url: 'https://f.example/label.pdf', private: false })
  assert.equal(S.webviews.length, 2)
  await app.event('onDownload', { url: 'https://f.example/label.pdf', mimetype: 'application/pdf', contentDisposition: '' })
  assert.equal(S.webviews.length, 1)
})

test('phone numbers fill in the phone app; other app links open their app', async () => {
  assert.equal(await app.tap('tel:+1-780-555-0100'), false)
  assert.deepEqual(S.native.pop(), ['dial', '+17805550100'])
  await app.post({ __bitExternal: 'tel:7805550101' })
  assert.deepEqual(S.native.pop(), ['dial', '7805550101'])
  await app.event('onOpenTab', { url: 'tel:7805550102' })
  assert.deepEqual(S.native.pop(), ['dial', '7805550102'])
  await app.flush(1300)
  await app.tap('mailto:a@b.example')
  assert.deepEqual(S.native.filter((x) => x[0] === 'app').pop(), ['app', 'mailto:a@b.example'])
})

test('ads cannot open apps or tabs without a tap', async () => {
  await app.flush(1300)
  await app.tap({ url: 'market://details?id=x', isTopFrame: false, hasGesture: false })
  await app.post({ __bitExternal: 'market://x' }, { isMainFrame: false })
  assert.deepEqual(S.native, [])
  await app.tap({ url: 'market://details?id=x', isTopFrame: true, hasGesture: false })
  assert.match(S.alerts[0][0], /another app/i)
  await app.event('onPopupBlocked', { url: B })
  assert.ok(/Pop-up blocked/.test(app.text()))
})

test('a page cannot get another site’s password offered', async () => {
  const { saveLogin } = require('../../src/passwords.js')
  await saveLogin({ url: 'https://bank.example/login', username: 'me', password: 'secret' })
  await app.post({ __bitNeedFill: { url: 'https://bank.example/login' } })
  await app.flush(50)
  assert.ok(!app.has(/^fill$/i))
  await app.go('https://bank.example/login')
  await app.load('https://bank.example/login')
  await app.post({ __bitNeedFill: { url: 'https://bank.example/login' } })
  await app.flush(50)
  assert.ok(app.has(/^fill$/i))
  await app.load(B) // the offer leaves with the site
  assert.ok(!app.has(/^fill$/i))
})

test('broken messages from a page do nothing', async () => {
  for (const m of [null, 1, { __bitPrintHtml: {} }, { __bitPermission: {} }, { __bitFile: {} }, { __bitLogin: 'x' }]) await app.post(m)
})

test('full-screen video never traps you', async () => {
  await app.post({ __bitFullscreen: true })
  assert.ok(!app.has('Menu'))
  assert.equal(await app.back(), true)
  assert.ok(app.has('Menu'))
})

test('unrelated changes do not redraw the browser', async () => {
  await app.flush(900)
  const before = S.render
  for (let i = 0; i < 10; i++) await app.act(async () => { app.store.update((s) => { s.linksCleaned = i }) })
  assert.ok(S.render - before <= 1, `redrew ${S.render - before} times`)
})

test('every Settings row that has its own screen opens it', async () => {
  const React = require('react')
  const TR = require('react-test-renderer')
  const Settings = require('../../src/SettingsScreen.js').default
  const opened = []
  let r
  await app.act(async () => { r = TR.create(React.createElement(Settings, { visible: true, onClose() {}, openUrl() {}, onOpenTool: (n) => opened.push(n) })) })
  const labels = ['notes', 'packages', 'authenticator', 'import', 'backup', 'security', 'reading', 'watchers', 'aliases', 'sharing']
  const rows = r.root.findAll((n) => n.type?.displayName === 'Pressable' && n.props.accessibilityRole === 'button')
  // One fresh screen per row, since a row may lead to a page inside Settings.
  for (let i = 0; i < rows.length; i++) {
    let one
    await app.act(async () => { one = TR.create(React.createElement(Settings, { visible: true, onClose() {}, openUrl() {}, onOpenTool: (n) => opened.push(n) })) })
    const row = one.root.findAll((n) => n.type?.displayName === 'Pressable' && n.props.accessibilityRole === 'button')[i]
    if (row) await app.act(async () => row.props.onPress())
    await app.act(async () => one.unmount())
  }
  for (const l of labels) assert.ok(opened.includes(l), `${l} did not open`)
})
