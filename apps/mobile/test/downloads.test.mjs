import test from 'node:test'
import assert from 'node:assert/strict'
import { resetPhone, start, native } from './helpers/app.mjs'

const KEY = 'pixel-downloads-v1'
async function boot(phone = resetPhone()) {
  native.sent = []
  native.jar = {}
  native.modules.BitShields = { cookieFor: (url, priv) => native.jar[`${priv ? 'private ' : ''}${new URL(url).host}`] || '' }
  native.hops = {} // url -> { status, location }
  native.asked = []
  native.fetch = async (url, o) => {
    native.asked.push([o.method, url, o.headers.Cookie, o.redirect])
    const h = native.hops[`${o.method} ${url}`] || native.hops[url] || { status: 200 }
    return { status: h.status, headers: { get: () => h.location ?? null } }
  }
  native.download = async (url, path, { headers }) => {
    native.sent.push({ url, headers, path })
    native.files.set(path, 'JVBERi0=')
    return { uri: path, status: 200, headers: { 'Content-Type': 'application/pdf' } }
  }
  const { downloads } = await start('downloads')
  await new Promise((r) => setTimeout(r, 5))
  return { phone, downloads, list: () => native.react.mount(() => downloads.useDownloads()).value }
}
const chunk = (id, index, total, text = 'QUJD', more = {}) => ({ __bitFile: { id, name: 'a.pdf', mime: 'application/pdf', size: 3, index, total, chunk: text, ...more } })
const saved = (phone) => JSON.parse(phone.rows.get(KEY) || '[]')

test('sends only the cookies of the file\'s own address, from the right side', async () => {
  const { downloads } = await boot()
  native.jar = { 'files.example': 'a=1', 'private files.example': 'p=1', 'page.example': 'secret=1' }
  await downloads.startDownload({ url: 'https://files.example/l.pdf', referer: 'https://page.example/' })
  await downloads.startDownload({ url: 'https://files.example/l.pdf', private: true })
  await downloads.startDownload({ url: 'https://other.example/l.pdf' })
  assert.deepEqual(native.sent.map((x) => x.headers.Cookie), ['a=1', 'p=1', undefined])
  native.modules = {} // an older native part, or iPhone
  assert.equal((await downloads.startDownload({ url: 'https://files.example/l.pdf' })).status, 'done')
  assert.equal(native.sent.at(-1).headers.Cookie, undefined)
})

test('a redirect to another server doesn\'t take the cookies along', async () => {
  const { downloads } = await boot()
  native.jar = { 'app.example': 'session=1' }
  native.hops = {
    'https://app.example/label': { status: 302, location: '/label2' },
    'HEAD https://app.example/label2': { status: 405 },
    'GET https://app.example/label2': { status: 303, location: 'https://bucket.example/l.pdf?X-Amz-Signature=1' },
  }
  await downloads.startDownload({ url: 'https://app.example/label' })
  assert.equal(native.sent[0].url, 'https://bucket.example/l.pdf?X-Amz-Signature=1')
  assert.equal(native.sent[0].headers.Cookie, undefined)
  assert.ok(native.asked.every((a) => a[3] === 'manual' && new URL(a[1]).host === 'app.example'))
  // If asking first fails, the download still goes ahead.
  native.fetch = async () => {
    throw new Error('offline')
  }
  assert.equal((await downloads.startDownload({ url: 'https://app.example/label' })).status, 'done')
  assert.equal(native.sent[1].headers.Cookie, 'session=1')
})

test('private downloads are listed now but never saved, and their files go', async () => {
  const { phone, downloads, list } = await boot()
  await downloads.startDownload({ url: 'https://a.example/open.pdf' })
  const p = await downloads.startDownload({ url: 'https://a.example/hidden.pdf', private: true })
  await downloads.receiveChunk(chunk('x1', 0, 1, 'QUJD', { name: 'hidden2.pdf' }), { private: true })
  assert.equal(list().length, 3)
  assert.match(p.path, /private-downloads/)
  assert.doesNotMatch(JSON.stringify([...phone.rows]), /hidden/)
  assert.equal(saved(phone).length, 1)
  assert.equal((await boot(phone)).list().length, 1)
})

test('chunks make a file, in any order', async () => {
  const { downloads } = await boot()
  assert.equal(await downloads.receiveChunk(chunk('id1', 1, 2, 'REVG')), null)
  assert.equal(await downloads.receiveChunk(chunk('id1', 1, 2, 'REVG')), null) // twice
  const item = await downloads.receiveChunk(chunk('id1', 0, 2, 'QUJD'))
  assert.equal(item.status, 'done')
  assert.equal(native.files.get(item.path), 'QUJDREVG')
  // Two files with the same name at once get their own place.
  const [a, b] = await Promise.all([downloads.receiveChunk(chunk('s1', 0, 1)), downloads.receiveChunk(chunk('s2', 0, 1))])
  assert.notEqual(a.path, b.path)
})

test('nonsense is ignored without throwing or filling the list', async () => {
  const { downloads, list } = await boot()
  const good = chunk('ok', 0, 2).__bitFile
  for (const bad of [null, undefined, 5, 'x', {}, [], { __bitFile: null }, { __bitFile: 'x' }]) assert.equal(await downloads.receiveChunk(bad), null)
  for (const patch of [{ id: '../../x' }, { id: 5 }, { id: 'a'.repeat(99) }, { total: 0 }, { total: -1 }, { total: 1e9 }, { total: 1.5 }, { total: '2' }, { index: 2 }, { index: -1 }, { index: '0' }, { index: undefined }, { chunk: 5 }, { chunk: '<html>' }, { chunk: 'A'.repeat(500000) }]) {
    assert.equal(await downloads.receiveChunk({ __bitFile: { ...good, ...patch } }), null, JSON.stringify(patch).slice(0, 60))
  }
  assert.equal(list().length, 0)
  const item = await downloads.receiveChunk({ __bitFile: { ...good, total: 1, name: { a: 1 }, mime: 7, size: 'big' } })
  assert.equal(item.status, 'done')
  assert.equal(await downloads.receiveChunk(chunk('other', 0, 3)), null)
  assert.equal(await downloads.receiveChunk(chunk('other', 1, 1)), null) // changed its mind about the total
})

test('a page that stops half-way: the download fails and late chunks are dropped', async (t) => {
  const { downloads, list } = await boot()
  t.mock.timers.enable({ apis: ['setTimeout'] })
  await downloads.receiveChunk(chunk('slow', 0, 2))
  t.mock.timers.tick(61000)
  assert.equal(list()[0].status, 'failed')
  assert.equal(await downloads.receiveChunk(chunk('slow', 1, 2)), null)
  assert.equal(list().length, 1)
  assert.equal(list()[0].status, 'failed')
})

test('a damaged or unreadable list isn\'t lost', async () => {
  let phone = resetPhone()
  phone.rows.set(KEY, '[{"id":"1"')
  let app = await boot(phone)
  await app.downloads.startDownload({ url: 'https://a.example/x.pdf' })
  assert.equal(phone.rows.get(`${KEY}-damaged`), '[{"id":"1"')
  phone = resetPhone()
  phone.rows.set(KEY, '[]')
  phone.fail = (op) => (op === 'get' ? new Error('busy') : null)
  app = await boot(phone)
  await app.downloads.startDownload({ url: 'https://a.example/x.pdf' })
  assert.equal(phone.rows.get(KEY), '[]')
})

// ---------- the phone's Downloads folder and notifications ----------

async function withPhone(more = {}) {
  const b = await boot()
  const calls = []
  Object.assign(native.modules.BitShields, {
    publishDownload: async (...a) => (calls.push(['publish', ...a]), `content://media/${calls.length}`),
    unpublishDownload: async (u) => (calls.push(['unpublish', u]), true),
    downloadNotesAllowed: () => true,
    downloadNote: (...a) => (calls.push(['note', ...a]), true),
    clearDownloadNote: (id) => calls.push(['clear', id]),
    ...more,
  })
  const wait = () => new Promise((r) => setTimeout(r, 10))
  return { ...b, calls, wait, of: (n) => calls.filter((c) => c[0] === n) }
}

test('a finished download is copied to the phone and announced', async () => {
  const { downloads, of, wait, list, phone } = await withPhone()
  const item = await downloads.startDownload({ url: 'https://files.example/label.pdf' })
  await wait()
  assert.deepEqual(of('publish'), [['publish', item.path, 'label.pdf', 'application/pdf']])
  assert.deepEqual(of('note'), [['note', item.id, 'label.pdf', 'done', -1]])
  assert.match(list()[0].shared, /^content:/)
  assert.match(saved(phone)[0].shared, /^content:/, 'remembered after a restart')
  // Deleting it from the list leaves the phone's copy unless you say so.
  await downloads.deleteDownload(item.id)
  assert.equal(of('unpublish').length, 0)
  const two = await downloads.startDownload({ url: 'https://files.example/two.pdf' })
  await wait()
  await downloads.deleteDownload(two.id, { everywhere: true })
  assert.equal(of('unpublish').length, 1)
  assert.deepEqual(of('clear').at(-1), ['clear', two.id])
})

test('private downloads never reach the phone or its notifications, unless you save one', async () => {
  const { downloads, calls, wait, of } = await withPhone()
  const item = await downloads.startDownload({ url: 'https://files.example/p.pdf', private: true })
  const page = await downloads.receiveChunk(chunk('priv', 0, 1), { private: true })
  await wait()
  assert.equal(item.status, 'done')
  assert.equal(page.status, 'done')
  assert.deepEqual(calls, [])
  native.modules.BitShields.publishDownload = undefined
  await wait()
  assert.deepEqual(of('note'), [])
})

test('when the phone refuses the copy or the notification, the download still works', async () => {
  const no = () => {
    throw new Error('no')
  }
  const { downloads, wait } = await withPhone({ publishDownload: async () => no(), downloadNote: no, downloadNotesAllowed: no, clearDownloadNote: no })
  const item = await downloads.startDownload({ url: 'https://files.example/a.pdf' })
  await wait()
  assert.equal(item.status, 'done')
  assert.equal(item.shared, undefined)
  await downloads.deleteDownload(item.id)
})

test('a failed download says so and is not copied', async () => {
  const { downloads, of, wait } = await withPhone()
  native.download = async (url, path) => ({ uri: path, status: 500, headers: {} })
  const item = await downloads.startDownload({ url: 'https://files.example/a.pdf' })
  await wait()
  assert.equal(item.status, 'failed')
  assert.equal(of('publish').length, 0)
  assert.equal(of('note').at(-1)[3], 'failed')
})
