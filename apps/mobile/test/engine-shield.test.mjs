// Android's built-in extensions (modules/bit-shields/android/src/main/assets).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { built, target } from '../../../scripts/build-engine-shield.mjs'

const file = (name) => fs.readFileSync(new URL(name, target), 'utf8')
const make = () => new Function(`${file('matcher.js')}\n${file('shield.js')}\nreturn createShield()`)()
const rules = { block: 'ads.example\ntracker.example', block3p: 'widget.example', allow: 'good.ads.example', pageAllow: '', paths: '{}' }
const page = (url) => ({ documentUrl: url, frameAncestors: [] })

test("the matcher is shields-core's own", () => assert.equal(fs.readFileSync(target, 'utf8'), built()))

test('ads and trackers are stopped, pages and exceptions are not', () => {
  const s = make()
  const at = page('https://news.example/')
  assert.deepEqual(s.request({ type: 'script', url: 'https://ads.example/a.js', ...at }), {}, 'no rules yet')
  s.rules(rules)
  assert.deepEqual(s.request({ type: 'script', url: 'https://x.ads.example/a.js', ...at }), { cancel: true, page: 'https://news.example/' })
  assert.deepEqual(s.request({ type: 'script', url: 'https://good.ads.example/a.js', ...at }), {})
  assert.deepEqual(s.request({ type: 'main_frame', url: 'https://ads.example/' }), {}, 'opening a page is up to the app')
  assert.ok(s.request({ type: 'script', url: 'https://widget.example/w.js', ...at }).cancel)
  assert.deepEqual(s.request({ type: 'script', url: 'https://widget.example/w.js', ...page('https://widget.example/') }), {}, 'on its own site')
})

test('a frame counts as the page it is in; Shields can be off for a site or everywhere', () => {
  const s = make()
  s.rules(rules)
  const d = { type: 'image', url: 'https://ads.example/i.gif', documentUrl: 'https://frame.example/', frameAncestors: [{ url: 'https://inner.example/' }, { url: 'https://news.example/' }] }
  assert.equal(s.request(d).page, 'https://news.example/')
  s.state({ on: true, siteOff: ['news.example'] })
  assert.deepEqual(s.request(d), {})
  s.state({ on: true, siteOff: ['inner.example'] })
  assert.ok(s.request(d).cancel)
  s.state({ on: false, siteOff: [] })
  assert.deepEqual(s.request(d), {})
})

test('a better address is used once, and never for a form being sent', () => {
  const s = make()
  const [from, to] = ['http://a.example/', 'https://a.example/']
  s.move({ from, to })
  assert.deepEqual(s.request({ type: 'main_frame', method: 'GET', url: from }), { redirectUrl: to })
  assert.deepEqual(s.request({ type: 'main_frame', method: 'GET', url: from }), {})
  s.move({ from, to })
  assert.deepEqual(s.request({ type: 'main_frame', method: 'POST', url: from }), {})
})

test('Tor: everything goes through it, names included, with no direct way out', () => {
  const s = make()
  assert.deepEqual(s.route(), { type: 'direct' })
  const list = [{ type: 'socks', host: '127.0.0.1', port: 9050, proxyDNS: true }]
  s.proxy({ list })
  assert.deepEqual(s.route(), list)
  s.proxy({ list: [] })
  assert.deepEqual(s.route(), { type: 'direct' })
})
