import test from 'node:test'
import assert from 'node:assert/strict'
import { resetPhone, start, native } from './helpers/app.mjs'

const boot = async (...names) => {
  resetPhone()
  const forgot = []
  native.modules.BitShields = { forgetSite: (hosts, site) => (forgot.push({ hosts, site }), hosts.length) }
  const app = await start('store', ...names)
  await app.store.loadStore()
  return { ...app, forgot }
}

test('a site ends where someone else could begin', async () => {
  const { siteTools } = await boot('site-tools')
  const cases = {
    'example.com': 'example.com', 'www.example.com': 'example.com', 'a.b.example.com': 'example.com',
    'shop.example.co.uk': 'example.co.uk', 'x.y.com.au': 'y.com.au', 'a.b.or.jp': 'b.or.jp', 'x.shop.shibuya.tokyo.jp': 'shop.shibuya.tokyo.jp',
    'me.github.io': 'me.github.io', 'app-1.vercel.app': 'app-1.vercel.app', 'preview.app-1.vercel.app': 'app-1.vercel.app',
    'b.s3.amazonaws.com': 'b.s3.amazonaws.com', 'store.myshopify.com': 'store.myshopify.com', 'blog.blogspot.com': 'blog.blogspot.com',
    'www.web.de': 'web.de', 'mail.web.de': 'web.de', 'api.id.me': 'id.me', 'app.slack.com': 'slack.com',
    'github.io': 'github.io', localhost: 'localhost', '192.168.1.10': '192.168.1.10', 'a.co.uk.': 'a.co.uk',
  }
  for (const [host, site] of Object.entries(cases)) assert.equal(siteTools.ownSite(host), site, host)
})

test('forgetScope says who gets signed out, and forgetting touches nobody else', async () => {
  const { store, siteTools, forgot } = await boot('site-tools')
  store.update((s) => (s.forgetVisited = { 'example.com': ['shop.example.com'], 'github.io': ['me.github.io', 'you.github.io'] })) // the old way of filing
  assert.deepEqual(siteTools.forgetScope('https://pay.example.com/x'), ['example.com', 'pay.example.com', 'shop.example.com'])
  assert.deepEqual(siteTools.forgetScope('https://me.github.io/x'), ['me.github.io'])
  assert.deepEqual(siteTools.forgetScope('about:blank'), [])
  assert.deepEqual(siteTools.forgetScope(''), [])
  assert.equal(siteTools.forgetSiteNow('https://me.github.io/x'), 1)
  assert.deepEqual(forgot.pop(), { hosts: ['me.github.io'], site: 'me.github.io' })
  assert.deepEqual(store.getState().forgetVisited['github.io'], ['you.github.io'])
  assert.deepEqual(siteTools.forgetClosedSites(['https://you.github.io/']), ['example.com'])
  assert.equal(siteTools.forgetSiteNow('about:blank'), -1)
})

test('https upgrade: an error right after "finished" still falls back', async (t) => {
  const { store, httpsUpgrade: up } = await boot('https-upgrade')
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() })
  assert.equal(up.upgradeUrl('http://old.example/a'), 'https://old.example/a')
  up.noteUpgrade('t', 'http://old.example/a', 'https://old.example/a')
  up.clearUpgrade('t')
  t.mock.timers.tick(100)
  assert.equal(up.fallbackFor('t', 'https://old.example/a', 'net::ERR_CONNECTION_REFUSED', -6), 'http://old.example/a')
  assert.equal(up.fallbackFor('t', 'https://old.example/a', 'net::ERR_CONNECTION_REFUSED', -6), null)
  assert.equal(up.upgradeUrl('http://old.example/b'), null)
  // Long after it loaded, an error is a different problem.
  up.noteUpgrade('t', 'http://fine.example/', 'https://fine.example/')
  up.clearUpgrade('t')
  t.mock.timers.tick(2000)
  assert.equal(up.fallbackFor('t', 'https://fine.example/', 'net::ERR_CONNECTION_REFUSED', -6), null)
  assert.deepEqual(store.getState().httpOnlyHosts, ['old.example'])
})

test('https upgrade: a site that sends us back to http is let through', async (t) => {
  const { httpsUpgrade: up } = await boot('https-upgrade')
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() })
  const go = (url) => {
    const https = up.upgradeUrl(url)
    if (https) up.noteUpgrade('t', url, https)
    t.mock.timers.tick(200)
    return https
  }
  assert.ok(go('http://loop.example'))
  assert.equal(go('http://loop.example/'), null)
  assert.equal(up.upgradeUrl('http://loop.example/other'), null)
  // An ordinary old link on an upgraded site is still upgraded.
  assert.ok(go('http://fine.example/'))
  assert.ok(go('http://fine.example/page'))
  assert.ok(up.upgradeUrl('http://other.example/'))
  // The same address again later is not a loop.
  t.mock.timers.tick(11000)
  assert.ok(go('http://fine.example/'))
  // A new address every time is.
  let n = 0
  while (go(`http://turn.example/?n=${n}`)) assert.ok(++n < 6)
  up.resetHttpOnly()
  assert.ok(up.upgradeUrl('http://loop.example/'))
})
