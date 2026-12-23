import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cleanUrl, deAmp, unwrapRedirect } from '../src/index.js'

test('removes tracking tags, keeps real parameters', () => {
  assert.equal(cleanUrl('https://shop.example.com/p?id=7&utm_source=x&utm_medium=y&fbclid=abc'), 'https://shop.example.com/p?id=7')
  assert.equal(cleanUrl('https://example.com/?gclid=1'), 'https://example.com/')
  assert.equal(cleanUrl('https://example.com/a?gclid=1#top'), 'https://example.com/a#top')
  assert.equal(cleanUrl('https://example.com/a?q=shoes'), 'https://example.com/a?q=shoes')
  assert.equal(cleanUrl('https://youtu.be/abc?si=XYZ&t=30'), 'https://youtu.be/abc?t=30')
  assert.equal(cleanUrl('https://example.com/a?si=keep'), 'https://example.com/a?si=keep')
})

test('leaves sign-in and payment pages alone', () => {
  const u = 'https://accounts.google.com/o/oauth2/auth?utm_source=x&state=1'
  assert.equal(cleanUrl(u), u)
})

test('leaves non-web addresses alone', () => {
  assert.equal(cleanUrl('about:blank'), 'about:blank')
  assert.equal(cleanUrl('blob:https://x/1'), 'blob:https://x/1')
})

test('skips redirect trackers', () => {
  assert.equal(unwrapRedirect('https://www.google.com/url?q=https://example.com/x&sa=D'), 'https://example.com/x')
  assert.equal(cleanUrl('https://l.facebook.com/l.php?u=https%3A%2F%2Fnews.example.com%2Fa%3Futm_source%3Dfb&h=AT0'), 'https://news.example.com/a')
  assert.equal(unwrapRedirect('https://www.google.com/search?q=cats'), null)
  assert.equal(unwrapRedirect('https://www.google.com/url?q=javascript:alert(1)'), null)
})

test('De-AMP', () => {
  assert.equal(deAmp('https://www.google.com/amp/s/www.example.com/story.amp'), 'https://www.example.com/story.amp')
  assert.equal(deAmp('https://www-example-com.cdn.ampproject.org/c/s/www.example.com/story'), 'https://www.example.com/story')
  assert.equal(deAmp('https://example.com/amp/x'), null)
})

test('everything but the tracking tags stays byte for byte', () => {
  const same = 'https://example.com/a%2fb/%7Ex?q=a+b%20c&list=1,2|3&empty=&flag&&x=%E0%A4%A&u=ü'
  assert.equal(cleanUrl(`${same}&utm_source=mail#frag?utm_source=keep&x`), `${same}#frag?utm_source=keep&x`)
  assert.equal(cleanUrl('https://EXAMPLE.com?gclid=1'), 'https://EXAMPLE.com')
  assert.equal(cleanUrl('https://example.com/a?UTM_Source=1&utm%5Fmedium=2&b=1'), 'https://example.com/a?b=1')
  assert.equal(cleanUrl('https://example.com/a?b=1#utm_source=x'), 'https://example.com/a?b=1#utm_source=x')
})

test('leaves signed links alone', () => {
  for (const q of ['sig=abc', 'signature=abc', 'X-Amz-Signature=a&X-Amz-Date=1', 'X-Goog-Signature=a', 'Expires=1&Signature=b&Key-Pair-Id=c', 'token=abc', 'access_token=abc', 'reset-token=1', 'data=eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOjF9.x', 'hmac=1', 'hdnts=1', 'X-Oss-Signature=1']) {
    const u = `https://files.example.com/label.pdf?${q}&utm_source=mail`
    assert.equal(cleanUrl(u), u)
  }
  // A tracking tag that happens to be called a signature isn't one.
  assert.equal(cleanUrl('https://example.com/a?guce_referrer_sig=1&b=2'), 'https://example.com/a?b=2')
})

test('leaves unsubscribe and email preference pages alone', () => {
  for (const u of ['https://example.com/unsubscribe?mc_eid=123&utm_source=x', 'https://news.example.com/email-preferences?_hsenc=1', 'https://example.com/u?action=1&unsubscribe_id=4&mc_eid=5', 'https://example.com/opt-out?vero_id=1', 'https://example.com/manage-subscriptions?ml_subscriber=9', 'https://example.com/preference-center?mkt_tok=1']) assert.equal(cleanUrl(u), u)
})

test('never throws, whatever the address', () => {
  for (const u of ['https://www.deviantart.com/users/outgoing?%E0%A4%A', 'https://www.deviantart.com/users/outgoing?%', 'https://example.com/?%=1&utm_source=%', 'https://www.bing.com/ck/a?u=a1%%%', 'https://', 'http://[', 'https://www.google.com/amp/s/%', 'https://www.google.com/url?q=%', null, undefined, 5, {}]) {
    assert.equal(typeof cleanUrl(u), 'string')
    unwrapRedirect(u)
    deAmp(u)
  }
  assert.equal(cleanUrl('https://example.com/?%=1&utm_source=%'), 'https://example.com/?%=1')
  assert.equal(unwrapRedirect('https://www.deviantart.com/users/outgoing?https://example.com/a%20b'), 'https://example.com/a b')
})
