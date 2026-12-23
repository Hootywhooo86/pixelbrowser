import test from 'node:test'
import assert from 'node:assert/strict'
import { sameAddress, originOf, hostOf, typedAddress } from '../src/browser/address.js'
import { classifyError } from '../src/browser/load-errors.js'
import { decide } from '../src/browser/navigation-policy.js'
import { checkMessage } from '../src/browser/messages.js'

const deps = (over = {}) => ({
  kidsCheck: () => ({ allow: true }),
  upgradeUrl: () => null,
  isDangerous: () => null,
  cleanLink: (u) => u.replace(/[?&]utm_[^&#]*/g, ''),
  isBlocked: () => false,
  looksLikeDownload: () => false,
  nativeDownloads: true,
  now: 100000,
  pageUrl: 'https://site.example/',
  ...over,
})

test('addresses compare the way browsers do', () => {
  assert.ok(sameAddress('https://Example.com', 'https://example.com/'))
  assert.ok(sameAddress('https://example.com:443/a?b', 'https://example.com/a?b'))
  assert.ok(!sameAddress('https://example.com/a', 'https://example.com/b'))
  assert.ok(!sameAddress('http://example.com/', 'https://example.com/'))
  assert.equal(originOf('https://bank.com@evil.com/x'), 'https://evil.com')
  assert.equal(hostOf('about:blank'), '')
})

test('typed text: address or search', () => {
  assert.deepEqual(typedAddress('example.com'), { url: 'https://example.com', guessed: true })
  assert.deepEqual(typedAddress('192.168.1.1'), { url: 'http://192.168.1.1', guessed: false })
  assert.deepEqual(typedAddress('localhost:3000/x'), { url: 'http://localhost:3000/x', guessed: false })
  assert.equal(typedAddress('8.8.8.8').url, 'https://8.8.8.8')
  for (const q of ['cats', 'how tall is everest', '3.5', 'someone@example.com', '']) assert.equal(typedAddress(q), null, q)
})

test('app links reach the app, frames cannot throw you out', () => {
  for (const url of ['tel:+17805550100', 'mailto:a@b.c', 'sms:123', 'intent://x#Intent;scheme=tel;end', 'market://details?id=x']) {
    assert.equal(decide({ url }, deps()).action, 'external', url)
    assert.equal(decide({ url, isTopFrame: false, hasGesture: false }, deps()).action, 'ignore', url)
  }
  assert.equal(decide({ url: 'tel:1', isTopFrame: true, hasGesture: false }, deps()).asked, false)
})

test('blob: and data: frames load; top-level ones are fetched', () => {
  assert.equal(decide({ url: 'blob:https://x/1', isTopFrame: false }, deps()).action, 'allow')
  assert.equal(decide({ url: 'blob:https://x/1', isTopFrame: true }, deps()).action, 'fetch')
})

test('a cleaned link loads, and a site that insists is let through', () => {
  const url = 'https://shop.example/p?utm_source=x'
  assert.deepEqual(decide({ url }, deps()), { action: 'load', url: 'https://shop.example/p' })
  const last = { url: 'https://shop.example/p', at: 99000 }
  assert.equal(decide({ url }, deps({ last })).action, 'allow')
  assert.equal(decide({ url }, deps({ last: { ...last, at: 1 } })).action, 'load')
})

test('https upgrade does not loop when the site sends you back to http', () => {
  const upgradeUrl = (u) => (u.startsWith('http:') ? u.replace('http:', 'https:') : null)
  const url = 'http://old.example/'
  assert.equal(decide({ url }, deps({ upgradeUrl })).action, 'upgrade')
  assert.equal(decide({ url }, deps({ upgradeUrl, last: { url: 'https://old.example/', at: 99999 } })).action, 'allow')
})

test('load errors get a reason', () => {
  const kind = (code, description, o) => classifyError({ code, description }, o).kind
  assert.equal(kind(-2, 'net::ERR_INTERNET_DISCONNECTED'), 'offline')
  assert.equal(kind(-2, 'net::ERR_NAME_NOT_RESOLVED'), 'notfound')
  assert.equal(kind(-8, 'net::ERR_CONNECTION_TIMED_OUT'), 'timeout')
  assert.equal(kind(3, 'SSL error: The certificate authority is not trusted'), 'certificate')
  assert.equal(kind(-1, 'net::ERR_PROXY_CONNECTION_FAILED', { tor: true }), 'tor')
  assert.ok(classifyError({ code: -1, description: 'net::ERR_ABORTED' }).ignore)
})

test('pages cannot ask for another site’s password or forge a permission name', () => {
  const at = { pageUrl: 'https://evil.example/x', isMainFrame: true }
  assert.equal(checkMessage({ __bitNeedFill: { url: 'https://bank.example/' } }, at), null)
  assert.equal(checkMessage({ __bitLogin: { url: 'https://bank.example/', password: 'x' } }, at), null)
  assert.equal(checkMessage({ __bitNeedFill: { url: 'https://evil.example/y' } }, at).__bitNeedFill.url, at.pageUrl)
  assert.equal(checkMessage({ __bitPermission: { id: 'p', kinds: ['camera'], host: 'bank.example' } }, at).__bitPermission.host, 'evil.example')
})

test('broken and framed messages are dropped, not thrown', () => {
  const at = { pageUrl: 'https://a.example/', isMainFrame: true }
  for (const bad of ['{', 'null', '[]', '3', '{"__bitPrintHtml":{}}', '{"__bitPermission":{}}', '{"__bitFile":1}', '{"__bitExternal":"https://x"}', '{"__bitExternal":"file:///x"}']) assert.equal(checkMessage(bad, at), null, bad)
  const frame = { ...at, isMainFrame: false }
  assert.equal(checkMessage({ __bitExternal: 'tel:1' }, frame), null)
  assert.equal(checkMessage({ __pixel: 'id', ok: true }, frame), null)
  assert.ok(checkMessage({ __bitBlocked: 2 }, frame))
})
