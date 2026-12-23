import test from 'node:test'
import assert from 'node:assert/strict'
import {
  addressKey, searchTermIn, buildIndex, rankPages, rankTerms, suggestionRows, hasLive, liveOn, liveUrl, looksPrivate, mayAskLive, parseLive, createLiveLookup,
} from '../src/suggest-core.js'

const NOW = Date.UTC(2026, 11, 23, 12)
const DAY = 86400000
let n = 0
const hist = (url, title = '', days = 1, more = {}) => ({ id: `h${n++}`, updatedAt: NOW - days * DAY, deleted: false, data: { url, title, visitedAt: NOW - days * DAY, ...more } })
const mark = (url, title = '') => ({ id: `b${n++}`, updatedAt: NOW - 90 * DAY, deleted: false, data: { url, title, folder: 'Bookmarks', createdAt: NOW - 90 * DAY } })
const urls = (rows) => rows.map((r) => r.url)

test('addressKey ignores scheme, www, slash, hash and tracking tags, but keeps real parameters', () => {
  const k = addressKey('https://example.com/a')
  for (const u of ['http://www.example.com/a/', 'https://Example.com/a#top', 'https://example.com/a?utm_source=x&fbclid=1']) assert.equal(addressKey(u), k)
  assert.notEqual(addressKey('https://example.com/a?id=2'), k)
  assert.equal(addressKey('about:blank'), '')
  assert.equal(addressKey(undefined), '')
})

test('a site whose name you are typing beats titles and popular pages', () => {
  const index = buildIndex({
    history: [
      hist('https://shipping-news.com/', 'Unrelated', 60),
      ...Array.from({ length: 40 }, (_, i) => hist(`https://news.com/ship/${i}`, 'Ship ship ship', 0)),
    ],
    bookmarks: [mark('https://other.com/', 'Ship it')],
  })
  assert.equal(rankPages(index, 'ship', { now: NOW })[0].url, 'https://shipping-news.com/')
  assert.equal(rankPages(index, 'https://www.ship', { now: NOW })[0].url, 'https://shipping-news.com/')
})

test('visits and recency order pages that match equally well', () => {
  const often = buildIndex({ history: [hist('https://a.com/1', 'Lamp one', 5), hist('https://a.com/2', 'Lamp two', 5, { visits: 12 })] })
  assert.equal(rankPages(often, 'lamp', { now: NOW })[0].url, 'https://a.com/2')
  const lately = buildIndex({ history: [hist('https://a.com/1', 'Lamp one', 90), hist('https://a.com/2', 'Lamp two', 0)] })
  assert.equal(rankPages(lately, 'lamp', { now: NOW })[0].url, 'https://a.com/2')
})

test('the same page is listed once: tab over bookmark over history', () => {
  const history = [hist('https://www.shop.com/lamp?utm_source=mail', 'Shop lamp', 2), hist('http://shop.com/lamp/', 'Shop lamp', 1)]
  let index = buildIndex({ history })
  assert.equal(index.pages.length, 1)
  assert.equal(index.pages[0].visits, 2)
  index = buildIndex({ history, bookmarks: [mark('https://shop.com/lamp', 'My lamp')] })
  let rows = rankPages(index, 'lamp', { now: NOW })
  assert.equal(rows.length, 1)
  assert.equal(rows[0].kind, 'bookmark')
  assert.equal(rows[0].title, 'My lamp')
  rows = rankPages(index, 'lamp', { now: NOW, tabs: [{ id: 7, url: 'https://shop.com/lamp#x', title: 'Lamp' }] })
  assert.deepEqual(rows.map((r) => [r.type, r.id]), [['tab', 7]])
})

test('private tabs are only offered inside a private tab; the open tab never is', () => {
  const tabs = [{ id: 1, url: 'https://secret.com/', title: 'Secret', private: true }, { id: 2, url: 'https://secrets.org/', title: 'Open' }, { id: 3, url: 'about:blank', title: 'secret' }]
  assert.deepEqual(rankPages(null, 'secret', { tabs }).map((r) => r.id), [2])
  assert.deepEqual(rankPages(null, 'secret', { tabs, isPrivate: true }).map((r) => r.id).sort(), [1, 2])
  assert.deepEqual(rankPages(null, 'secret', { tabs, activeId: 2 }), [])
})

test('several words must all match; accents and odd records are fine', () => {
  const index = buildIndex({
    history: [hist('https://a.com/x', 'Café du Monde menu'), hist('https://b.com/%E0%A4%A', 'Broken'), { id: 'x' }, { id: 'y', data: null }, { id: 'z', deleted: true, data: { url: 'https://gone.com' } }, { id: 'w', data: { url: 5 } }],
  })
  assert.deepEqual(urls(rankPages(index, 'cafe menu')), ['https://a.com/x'])
  assert.deepEqual(rankPages(index, 'cafe pizza'), [])
  assert.deepEqual(rankPages(index, 'gone'), [])
  for (const q of ['', ' ', '(', '\\', '%', '[a-z', 'https://', '😀']) assert.ok(Array.isArray(suggestionRows(index, q)))
})

test('search result pages in history become past searches', () => {
  assert.equal(searchTermIn('https://duckduckgo.com/?q=blue+lamp&ia=web'), 'blue lamp')
  assert.equal(searchTermIn('https://www.google.com/search?udm=14&q=blue%20lamp'), 'blue lamp')
  assert.equal(searchTermIn('https://www.google.com/maps?q=x'), '')
  const index = buildIndex({ history: [hist('https://duckduckgo.com/?q=blue+lamp'), hist('https://www.google.com/search?q=Blue+Lamp'), hist('https://duckduckgo.com/?q=red+lamp')] })
  assert.equal(index.pages.length, 0)
  assert.equal(index.terms.length, 2)
  assert.deepEqual(rankTerms(index, 'blue', { now: NOW }), ['blue lamp'])
  assert.deepEqual(rankTerms(index, 'lamp', { now: NOW })[0], 'blue lamp')
})

test('rows: sites first, then what Go does, then the rest, live words last', () => {
  const index = buildIndex({ history: [hist('https://lamps.com/', 'Lamps'), hist('https://x.com/a', 'Best lamps'), hist('https://duckduckgo.com/?q=lamps+blue')] })
  const rows = suggestionRows(index, 'lamps', { live: ['lamps', 'Lamps blue', 'lamps green'], now: NOW })
  assert.deepEqual(rows.map((r) => r.source || r.kind), ['history', 'typed', 'history', 'past', 'live'])
  assert.equal(rows.at(-1).text, 'lamps green')
  assert.equal(new Set(rows.map((r) => r.key)).size, rows.length)
  const go = suggestionRows(index, 'example.com', { now: NOW })[0]
  assert.deepEqual([go.kind, go.url], ['go', 'https://example.com'])
  assert.equal(suggestionRows(index, 'lamps.com', { now: NOW }).filter((r) => r.type === 'open').length, 1)
  assert.deepEqual(suggestionRows(index, '>lamps'), [])
  assert.deepEqual(suggestionRows(index, '?why'), [])
  assert.ok(!suggestionRows(index, 'lamps', { live: ['lamps green'], isPrivate: true }).some((r) => r.source === 'live'))
})

test('1,800 history items: each keystroke stays under 8ms', () => {
  const words = ['shipping', 'lamp', 'weather', 'recipe', 'github', 'bank', 'news', 'photo']
  const history = Array.from({ length: 1800 }, (_, i) => hist(`https://${words[i % 8]}${i % 97}.example${i % 13}.com/${words[(i * 3) % 8]}/item-${i}?id=${i}&utm_source=mail&ref=home`, `${words[(i * 5) % 8]} ${words[(i * 7) % 8]} page number ${i} with a fairly long title`, i % 200))
  const t0 = performance.now()
  const index = buildIndex({ history, bookmarks: Array.from({ length: 200 }, (_, i) => mark(`https://${words[i % 8]}${i}.com/`, words[(i * 3) % 8])) })
  const built = performance.now() - t0
  const t1 = performance.now()
  buildIndex({ history: [...history, hist('https://new.com/')] })
  const rebuilt = performance.now() - t1
  const tabs = Array.from({ length: 40 }, (_, i) => ({ id: i, url: `https://tab${i}.com/lamp?utm_source=a`, title: `Lamp ${i}` }))
  for (let i = 0; i < 30; i++) suggestionRows(index, 'warm up', { tabs })
  // Each keystroke's own cost is its best of 3: other programs on the machine can pause any single run.
  const times = []
  for (const q of ['shipping page number 17', 'weather12.example', 'zzzzzzzzzz', 'a e i o u'])
    for (let i = 1; i <= q.length; i++) {
      const runs = [1, 2, 3].map(() => {
        const t = performance.now()
        suggestionRows(index, q.slice(0, i), { tabs })
        return performance.now() - t
      })
      times.push(Math.min(...runs))
    }
  times.sort((a, b) => a - b)
  console.log(`index ${built.toFixed(1)}ms, rebuild ${rebuilt.toFixed(1)}ms, keystroke p50 ${times[times.length >> 1].toFixed(2)}ms slowest ${times.at(-1).toFixed(2)}ms`)
  assert.ok(times.at(-1) < 8, `${times.at(-1)}ms`)
})

test('live suggestions: on by default only for private engines that have their own', () => {
  for (const e of ['duckduckgo', 'brave', 'qwant', 'kagi']) assert.ok(liveOn({ searchEngine: e }), e)
  for (const e of ['google', 'bing', 'ecosia']) {
    assert.ok(!liveOn({ searchEngine: e }), e)
    assert.ok(liveOn({ searchEngine: e, searchSuggestions: true }), e)
  }
  for (const e of ['startpage', 'mojeek', 'custom', 'constructor']) {
    assert.equal(hasLive(e), false)
    assert.equal(liveOn({ searchEngine: e, searchSuggestions: true }), false)
    assert.equal(liveUrl(e, 'lamp'), '')
  }
  assert.equal(liveOn({ searchEngine: 'google', searchSuggestions: false }), false)
  assert.equal(liveOn({ searchEngine: 'google', kids: { on: true } }), false)
  assert.equal(liveUrl('duckduckgo', 'a&b $& c'), 'https://duckduckgo.com/ac/?type=list&q=a%26b%20%24%26%20c')
})

test('things that must never be sent while typing', () => {
  for (const s of [
    'https://x.com', 'example.com', 'example.co', 'go to example.com now', 'http:', 'http:/x', 'localhost:3000', '192.168.1.1', 'x.com/path', 'mailto:me',
    'me@example.com', 'me@', 'mail sam@x', '4111', '4111 1111', '4111-1111-1111-1111', 'card 4111 1111', '403 555 0100', '(403) 555-0100', '123-45-6789',
    'Hunter2x', 'hunter22', 'hunter2!', 'P@ssw0rd', 'correct_horse', 'aBcDeFgH', 'x7f9k2m4q8', 'my password is fluffy', 'pin 1234', 'password: cat', 'cvv 123',
    'sk-ant-api03-abcdefghijklmnop', 'abcdefghijklmnopqrstuvwxyz', '9400111899223344556677', '1Z999AA10123456784', '>tabs', '?why is the sky blue', 'x'.repeat(81), '4111\u00a01111',
  ])
    assert.ok(looksPrivate(s), s)
  for (const s of ['blue lamp', 'weather 90210', 'iphone 15 case', 'eBay', 'McDonalds near me', 'best pizza in calgary', 'password manager', "what's on tv", 'c++ tutorial', 'and/or', 'café', 'ps5', 'world cup 2026'])
    assert.ok(!looksPrivate(s), s)
  const state = { searchEngine: 'brave' }
  assert.ok(mayAskLive('blue lamp', state, false))
  assert.ok(!mayAskLive('blue lamp', state, true))
  assert.ok(!mayAskLive('b', state, false))
})

test('parseLive reads both answer shapes and shrugs off junk', () => {
  assert.deepEqual(parseLive('["a",["a b"," c\u202e d ",5,null,""],[],{}]'), ['a b', 'c d'])
  assert.deepEqual(parseLive('{"status":"success","data":{"items":[{"value":"x"},{}]}}'), ['x'])
  for (const j of ['', '<html>', 'null', '[]', '{}', '["a"]']) assert.deepEqual(parseLive(j), [])
})

const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const answer = (list) => ({ ok: true, status: 200, text: async () => JSON.stringify(['q', list]) })
const S = { searchEngine: 'brave' }

test('live lookup: one request after a pause, none for private text or tabs', async () => {
  const asked = []
  const got = []
  const l = createLiveLookup({ delay: 15, onResult: (r) => got.push(r), fetchImpl: async (u, o) => (asked.push([u, o]), answer(['blue lamp shade'])) })
  for (const t of ['bl', 'blu', 'blue']) l.ask(t, S, false)
  await wait(40)
  assert.equal(asked.length, 1)
  assert.match(asked[0][0], /q=blue$/)
  assert.equal(asked[0][1].credentials, 'omit')
  assert.deepEqual(got, [{ query: 'blue', list: ['blue lamp shade'] }])
  l.ask('blue', S, false) // remembered
  assert.equal(got.length, 2)
  l.ask('green', S, true)
  l.ask('me@example.com', S, false)
  l.ask('green', { ...S, searchSuggestions: false }, false)
  // Typing something harmless and then something private drops the first too.
  l.ask('green', S, false)
  l.ask('green@', S, false)
  await wait(40)
  assert.equal(asked.length, 1)
})

test('live lookup: late, failed and cancelled answers are dropped', async () => {
  const got = []
  const signals = []
  const l = createLiveLookup({
    delay: 1,
    timeout: 60,
    onResult: (r) => got.push(r.query),
    fetchImpl: async (u, { signal }) => {
      signals.push(signal)
      if (u.includes('slow')) await wait(30)
      if (u.includes('fail')) throw new Error('offline')
      if (u.includes('stuck')) await new Promise((_, no) => signal.addEventListener('abort', () => no(new Error('aborted'))))
      return answer(['x'])
    },
  })
  l.ask('slow', S, false)
  await wait(10)
  l.ask('fast', S, false)
  await wait(50)
  assert.deepEqual(got, ['fast'])
  assert.ok(signals[0].aborted)
  l.ask('fail', S, false)
  await wait(10)
  l.ask('stuck', S, false)
  await wait(90)
  assert.ok(signals.at(-1).aborted)
  l.ask('gone', S, false)
  l.cancel()
  await wait(10)
  assert.deepEqual(got, ['fast'])
})
