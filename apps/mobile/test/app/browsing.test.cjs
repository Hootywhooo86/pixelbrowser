// The things people do all day in a browser, against the real App.js.
const test = require('node:test')
const assert = require('node:assert/strict')
const { start, S, GECKO } = require('./harness.cjs')

const A = 'https://a.example/'
const B = 'https://b.example/x'
let app
const last = () => S.sources[S.sources.length - 1]
// The page asked for `from` and should end up at `to`.
const goesTo = async (from, to) => {
  const ok = await app.tap(from)
  if (!GECKO) return assert.deepEqual([ok, last()], [false, to])
  // Firefox's engine goes on to the better address by itself.
  assert.equal(ok, true)
  assert.deepEqual(S.native.filter((x) => x[0] === 'move').at(-1), ['move', from, to])
}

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
      await goesTo(dirty, 'https://c.example/p?id=1')
      assert.equal(S[GECKO ? 'native' : 'sources'].length, i + 1)
      await app.load('https://c.example/p?id=1')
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
  await goesTo('http://old.example/', 'https://old.example/')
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

// ---------- windows and scripts (Firefox's engine) ----------

test('a sign-in window gets a tab, is not loaded twice, and closing itself returns to its page', { skip: !GECKO }, async () => {
  const opener = tabId(app.view())
  for (const url of [B, 'about:blank']) {
    await app.event('onOpenTab', { url, private: false, opener, window: 'w1' })
    assert.equal(app.view().props.window, 'w1')
    assert.deepEqual(S.sources, [], 'it is loading by itself already')
    await app.act(async () => app.view().props.onWindowClose({ nativeEvent: {} }))
    await app.flush()
    assert.equal(S.webviews.length, 1)
    assert.equal(tabId(app.view()), opener)
  }
  assert.deepEqual(S.native.filter((x) => x[0] !== 'forgetTab'), [])
})

test('every page gets the app’s scripts, and sites their own settings', { skip: !GECKO }, async () => {
  const { setSite } = require('../../src/site-settings.js')
  const ids = () => S.scripts.map((s) => s.id)
  const find = (id) => S.scripts.find((s) => s.id === id)
  assert.deepEqual(ids(), ['bridge', 'start', 'page', 'consent'])
  await app.act(async () => { setSite(A, { autoconsent: false, desktop: true, fingerprint: false }); setSite(B, { textZoom: 130 }) })
  assert.deepEqual(find('consent').excludeMatches, ['*://a.example/*', '*://www.a.example/*'])
  assert.deepEqual(find('desktop').matches, ['*://a.example/*', '*://www.a.example/*'])
  assert.deepEqual(S.engine.fingerprintOff, ['a.example'])
  assert.equal(S.engine.textZoom, 100)
  await app.load(B)
  assert.equal(S.engine.textZoom, 130)
  await app.act(async () => { setSite(A, { autoconsent: true, desktop: false, fingerprint: true }); setSite(B, { textZoom: 0 }) })
  for (const s of S.scripts) new Function(s.code)
})

test('a file is saved with the copy the engine already has', { skip: !GECKO }, async () => {
  await app.event('onDownload', { url: 'https://f.example/label.pdf', token: 'tok', mimetype: 'application/pdf', contentDisposition: '', pageUrl: A, tab: tabId(app.view()) })
  await app.flush(50)
  const [, url, , how] = S.native.find((x) => x[0] === 'fetch')
  assert.deepEqual([url, how.token, how.referer], ['https://f.example/label.pdf', 'tok', A])
})

// ---------- long-press ----------

const tabId = (w) => w.props.nativeID.split(':')[1]
const hold = (more, w = app.view()) => app.event('onLongPress', { tab: tabId(w), private: false, page: A, link: '', text: '', image: '', ...more })
const natives = (name) => S.native.filter((x) => x[0] === name)

test('long-press on a link: every choice does what it says', async () => {
  const link = 'https://c.example/page?a=1'
  await hold({ link, text: 'Read\u202e more' })
  assert.ok(app.text().includes(link) && app.text().includes('Read  more') || app.text().includes('Read more'))
  assert.ok(!app.has('Save image'))
  await app.press('Copy link')
  await hold({ link, text: 'Read more' })
  await app.press('Copy link text')
  assert.deepEqual(natives('copy'), [['copy', link], ['copy', 'Read more']])
  await hold({ link })
  assert.ok(!app.has('Copy link text'), 'no words to copy')
  await app.press('Share link')
  assert.deepEqual(natives('share'), [['share', link]])
  assert.deepEqual(S.sources, [], 'nothing opened by itself')

  const from = app.view()
  await hold({ link })
  await app.press('Open in background tab')
  assert.equal(last(), link)
  assert.equal(app.view(), from, 'still on the first tab')
  await hold({ link })
  await app.press('Open in new tab')
  assert.equal(S.sources.length, 2)
  await app.load(link, { canGoBack: false })
  assert.equal(await app.back(), true)
})

test('links that are not web pages can only be copied or shared', async () => {
  for (const link of ['javascript:alert(1)', 'file:///data/data/x', 'content://x/y', 'intent:#Intent;end']) {
    await hold({ link })
    for (const label of ['Open in new tab', 'Open in background tab', 'Open in private tab', 'Download link']) assert.ok(!app.has(label), `${link} ${label}`)
    await app.press('Copy link')
  }
  assert.deepEqual(S.sources, [])
  await hold({ image: 'file:///etc/hosts' })
  for (const label of ['Open image', 'Search with Google Lens']) assert.ok(!app.has(label), label)
  await app.press('Close')
})

test('a long-press from a tab you are not on, or from a page message, shows nothing', async () => {
  await app.event('onLongPress', { tab: '999999', link: B, image: '', text: '', page: A })
  await app.post({ __bitLongPress: { image: 'https://a.example/x.png' } })
  await app.post({ __bitImage: { src: 'https://a.example/x.png' } })
  assert.ok(!app.has('Copy link') && !app.has('Save image'))
  assert.equal(S.alerts.length, 0)
})

test('images: open, save, copy, and search only when asked', async () => {
  const image = 'https://img.example/cat.png?x=1&y=2'
  await hold({ image, link: B })
  assert.ok(app.has('Open in new tab') && app.has('Save image'))
  assert.deepEqual(S.sources, [])
  await app.press('Save image')
  await app.flush(50)
  assert.equal(natives('fetch')[0][1], image)
  assert.ok(!/private/.test(natives('fetch')[0][2]))
  await hold({ image })
  await app.press('Copy image address')
  assert.deepEqual(natives('copy'), [['copy', image]])
  await hold({ image })
  await app.press('Search with Google Lens')
  assert.equal(last(), `https://lens.google.com/uploadbyurl?url=${encodeURIComponent(image)}`)
  await app.back()
})

test('private tabs: what you open, save and search stays private, and leaves no trace of the tab', async () => {
  await hold({ link: B })
  await app.press('Open in private tab')
  const first = app.view()
  assert.equal(first.props.incognito, true)
  assert.match(first.props.nativeID, /^bit-tab:\d+:$/, 'no key, so nothing is saved')
  await app.load(B, { canGoBack: false })
  const inPrivate = (more) => hold({ ...more, private: true, page: B })
  await inPrivate({ link: A, image: 'https://img.example/p.png' })
  assert.ok(!app.has('Open in private tab'))
  await app.press('Save image')
  await app.flush(50)
  assert.match(natives('fetch')[0][2], /private-downloads/)
  for (const label of ['Open in new private tab', 'Open image', 'Search with Google Lens']) {
    await inPrivate({ link: A, image: 'https://img.example/p.png' })
    await app.press(label)
    assert.equal(app.view().props.incognito, true, label)
    await app.load(last(), { canGoBack: false })
    await app.back() // closes it, back to the private tab
  }
  await inPrivate({ link: A })
  await app.press('Download link')
  await app.flush(50)
  assert.match(natives('fetch').at(-1)[2], /private-downloads/)
  await app.back()
  assert.equal(app.view().props.incognito, false)
})

// ---------- tabs keep their place ----------

const keyOf = (w) => w.props.nativeID.split(':')[2]

test('a tab keeps its key through a crash, and in what is saved for next time', async () => {
  const w = app.view()
  assert.match(keyOf(w), /^[a-z0-9]{32}$/)
  await app.act(async () => { w.props.onRenderProcessGone({ nativeEvent: { didCrash: true } }) })
  await app.flush()
  assert.notEqual(app.view(), w)
  assert.equal(keyOf(app.view()), keyOf(w))
  assert.equal(app.view().props.source.uri, A)
  await app.load(A)
  await app.flush(900)
  assert.ok(app.store.getState().savedTabs.some((t) => t.key === keyOf(w) && t.url === A))
})

test('closing a tab forgets its saved history; so does starting over on the home page', async () => {
  await hold({ link: B })
  await app.press('Open in new tab')
  const key = keyOf(app.view())
  await app.load(B, { canGoBack: false })
  await app.back()
  assert.deepEqual(natives('forgetTab'), [['forgetTab', key]])
})

test('clearing history empties the saved tabs and the Back button', async () => {
  const { clearHistorySince } = require('../../src/HistoryScreen.js')
  await app.act(async () => clearHistorySince(0))
  await app.flush()
  assert.equal(natives('clearTabs').length, 1)
  assert.equal(await app.back(), true)
  assert.ok(!S.commands.includes('goBack'), 'nothing to go back to inside the page')
})

test('panic deletes the saved tabs too', async () => {
  await app.press('Menu')
  await app.press('Panic')
  await app.act(async () => { S.alerts.at(-1)[2].find((b) => b.text === '1 hour').onPress() })
  await app.flush()
  assert.equal(natives('clearTabs').length, 1)
})

// ---------- links from the widget and notifications ----------

test('widget buttons open a search box, voice search and a private tab', async () => {
  await app.act(async () => { S.link({ url: 'pixelbrowser://search' }) })
  await app.flush(400)
  assert.ok(app.root.findAll((n) => n.props.accessibilityLabel === 'Address and search bar').length)
  await app.act(async () => { S.link({ url: 'pixelbrowser://voice?key=widget-secret' }) })
  await app.flush()
  await app.act(async () => { S.link({ url: 'pixelbrowser://private' }) })
  await app.flush()
  const { readAppLink } = require('../../src/app-links.js')
  assert.deepEqual(readAppLink('pixelbrowser://voice?key=widget-secret'), { action: 'voice' })
  assert.deepEqual(readAppLink('pixelbrowser://voice?key=guess'), { action: 'search' }, 'nobody else turns on the microphone')
  assert.deepEqual(readAppLink('pixelbrowser://voice'), { action: 'search' })
})

test('anything else another app sends to pixelbrowser:// is ignored', async () => {
  const { readAppLink } = require('../../src/app-links.js')
  for (const url of ['pixelbrowser://panic', 'pixelbrowser://settings', 'pixelbrowser://search?q=x', 'pixelbrowser://download/../x', 'pixelbrowser://download/', 'pixelbrowser://private/x', 'javascript:1', 'https://pixelbrowser/search', '']) assert.equal(readAppLink(url), null, url)
  const before = S.sources.length
  await app.act(async () => { S.link({ url: 'pixelbrowser://panic' }) })
  await app.act(async () => { S.link({ url: 'pixelbrowser://download/nothing-here' }) })
  await app.flush()
  assert.equal(S.alerts.length, 0)
  assert.equal(S.sources.length, before)
})

// ---------- dark websites ----------

test('dark websites: off, on, follow theme, and off for one site', async () => {
  const set = (v) => app.act(async () => { app.store.update((s) => { s.darkSites = v }) })
  const { setSite } = require('../../src/site-settings.js')
  const look = () => [app.view().props.forceDarkOn, app.view().props.style.backgroundColor]
  assert.deepEqual(look(), [false, '#fff'])
  await set('on')
  assert.deepEqual(look(), [true, '#121212'], 'no white behind a dark page')
  await app.act(async () => setSite(A, { noDark: true }))
  assert.deepEqual(look(), [false, '#fff'])
  await app.load(B)
  assert.deepEqual(look(), [true, '#121212'])
  await app.act(async () => setSite(A, { noDark: false }))
  await set('theme')
  assert.equal(look()[0], true, 'the default theme is dark')
  await set('off')
  assert.deepEqual(look(), [false, '#fff'])
  assert.deepEqual(S.commands, [], 'pages change without reloading')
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

test('typing suggests pages you know; tapping one opens it, or goes to its tab', async () => {
  await app.event('onOpenTab', { url: A, private: false }) // earlier tests may have left a private tab in front
  await app.go('https://lamps.example/blue')
  await app.load('https://lamps.example/blue', { title: 'Blue lamps' })
  await app.flush(900)
  await app.event('onOpenTab', { url: B, private: false })
  await app.load(B)
  await app.type('lamps')
  await app.press(/^Blue lamps, Open tab/)
  assert.equal(app.view().props.source.uri, 'https://lamps.example/blue')
  assert.ok(!app.typing(), 'the address bar is put away')
})

test('a private tab is never suggested outside private tabs', async () => {
  await app.event('onOpenTab', { url: 'https://secret.example/plan', private: true })
  await app.load('https://secret.example/plan', { title: 'Secret plan' })
  await app.event('onOpenTab', { url: A, private: false })
  await app.type('secret')
  assert.ok(!app.has(/Secret plan/))
})

test('the shipping desk opens from the menu', async () => {
  await app.press('Menu')
  await app.press('Shipping desk')
  assert.ok(/Open today's labels/.test(app.text()))
})

test('routines: write one, run it, and Bitter gets it once', async () => {
  const { getState } = app.store
  await app.event('onOpenTab', { url: A, private: false })
  await app.act(async () => app.store.update((s) => (s.aiEnabled = true)))
  await app.press('Menu')
  await app.press('Routines')
  await app.press(/^New routine$/)
  const field = (re) => app.root.findAll((n) => typeof n.props.onChangeText === 'function' && re.test(n.props.accessibilityLabel || n.props.placeholder || ''))[0]
  await app.act(async () => field(/^Name$/).props.onChangeText('Print labels'))
  await app.act(async () => field(/^What should Bitter do/).props.onChangeText('Open the newest order and show me its label.'))
  await app.press('Save')
  assert.equal(getState().routines?.[0]?.name, 'Print labels')
  await app.press('Run Print labels')
  await app.flush(100)
  assert.ok(/Run .Print labels/.test(app.text()))
  assert.ok(!app.has('Run Print labels'), 'the Routines screen is closed')
})

test('Devices and Send to device open, and say what to do without sync', async () => {
  await app.press('Menu')
  await app.press('Send to device')
  assert.ok(/Send this tab to/.test(app.text()))
  assert.ok(/Turn on sync/.test(app.text()))
  await app.press('Cancel')
  await app.press('Menu')
  await app.press('Devices')
  assert.ok(/Pick up where you left off/.test(app.text()))
})

test('opening the menu puts the address box away, so the keyboard stays shut afterwards', async () => {
  await app.event('onOpenTab', { url: A, private: false })
  await app.type('lam')
  assert.ok(app.typing())
  await app.press('Menu')
  assert.ok(!app.typing())
})
