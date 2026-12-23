import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { randomBytes, randomUUID } from 'node:crypto'
import { createSyncServer } from '../../sync-server/src/server.js'
import { SyncClient, createSyncCode, syncOnce, COLLECTIONS } from '../src/index.js'
import {
  LINK, linkState, linkRound, linkDevices, linkInbox, sendTab, sendFile, cancelSent, answerItem, fetchFile, unlink,
  linkUrl, safeFileName, isRunnable, checkFile, pickUpTabs, savable, restoreScrollJS,
} from '../src/device-link.js'

async function withServer(fn) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bitlink-'))
  const server = createSyncServer({ dataDir })
  await new Promise((r) => server.listen(0, r))
  try {
    await fn(`http://127.0.0.1:${server.address().port}`, dataDir)
  } finally {
    server.close()
    server.closeAllConnections()
    fs.rmSync(dataDir, { recursive: true, force: true })
  }
}

function device(server, code, id, name, opts = {}) {
  const d = {
    me: { id, name, platform: 'test' },
    client: new SyncClient({ server, code, deviceId: id, ...opts }),
    state: linkState(),
    files: new Map(),
    async round(now = Date.now()) {
      const r = await linkRound({ client: d.client, state: d.state, me: d.me, blobs: { get: async (x) => d.files.get(x) }, now })
      const fresh = r.commit(d.state)
      for (const f of r.done) d.files.delete(f)
      d.state = linkState(JSON.parse(JSON.stringify(d.state))) // it must survive being saved
      return fresh
    },
    tab: (to, url, more = {}) => sendTab(d.state, { me: d.me, to, id: randomUUID(), url, ...more }),
    file(to, name, bytes, more = {}) {
      const fid = randomUUID()
      d.files.set(fid, bytes.toString('base64'))
      return sendFile(d.state, { me: d.me, to, id: fid, name, size: bytes.length, ...more })
    },
  }
  return d
}

/** Phone and PC that already know each other. */
async function pair(server, opts) {
  const code = createSyncCode()
  const phone = device(server, code, 'phone', 'Phone', opts)
  const pc = device(server, code, 'pc', 'Windows PC', opts)
  await phone.round()
  await pc.round()
  await phone.round()
  return { code, phone, pc }
}
const stored = (dir, d) => JSON.parse(fs.readFileSync(path.join(dir, `${d.client.chainId}.json`), 'utf8'))
const sentState = (d) => d.state.sent.map((x) => x.state)

test('a tab goes to the chosen device, is marked delivered and opened, and is cleaned up', () =>
  withServer(async (server, dir) => {
    const { code, phone, pc } = await pair(server)
    const other = device(server, code, 'tablet', 'Tablet')
    await other.round()
    await phone.round()
    assert.deepEqual(linkDevices(phone.state, { me: 'phone' }).map((d) => d.name).sort(), ['Tablet', 'Windows PC'])

    phone.tab('pc', 'https://joe:pw@shop.test/lamp?x=1#a', { title: 'Lamp\u202e\n!', scroll: 0.4 })
    assert.deepEqual(sentState(phone), ['queued'])
    await phone.round()
    assert.deepEqual(sentState(phone), ['sent'])
    assert.ok(!fs.readFileSync(path.join(dir, `${phone.client.chainId}.json`), 'utf8').includes('shop.test'), 'the server only has ciphertext')

    const fresh = await pc.round()
    assert.equal(fresh.length, 1)
    const { url, title, scroll, fromName, kind } = fresh[0]
    assert.deepEqual({ url, title, scroll, fromName, kind }, { url: 'https://shop.test/lamp?x=1#a', title: 'Lamp !', scroll: 0.4, fromName: 'Phone', kind: 'tab' })
    assert.equal((await pc.round()).length, 0, 'announced once')
    await other.round()
    assert.equal(other.state.inbox.length, 0, 'only the chosen device gets it')
    await phone.round()
    assert.deepEqual(sentState(phone), ['delivered'])

    answerItem(pc.state, fresh[0].id, 'opened')
    assert.equal(linkInbox(pc.state).length, 0)
    await pc.round()
    await phone.round()
    assert.deepEqual(sentState(phone), ['opened'])
    assert.equal(answerItem(pc.state, fresh[0].id, 'opened'), null)

    // Emptied on the server, and the slot is used again.
    const before = stored(dir, phone).records.length
    phone.tab('pc', 'https://b.test/')
    await phone.round()
    assert.equal(stored(dir, phone).records.length, before)
    assert.equal((await pc.round())[0].url, 'https://b.test/')
  }))

for (const oldServer of [false, true]) {
  test(`a file only downloads after a yes, arrives whole, and leaves the server${oldServer ? ' (server without the collection filter)' : ''}`, () =>
    withServer(async (server, dir) => {
      let bytes = 0
      const fetchImpl = async (url, init) => {
        const res = await fetch(oldServer ? url.replace(/&collections=[^&]*/, '') : url, init)
        const text = await res.text()
        bytes += text.length
        return new Response(text, { status: res.status })
      }
      const { phone, pc } = await pair(server, { fetch: fetchImpl })
      const label = randomBytes(700_001)
      phone.file('pc', '../../Label:July.pdf', label)
      await phone.round()
      assert.equal(phone.files.size, 0, 'our copy is dropped once sent')
      bytes = 0
      const [item] = await pc.round()
      if (!oldServer) assert.ok(bytes < 5000, 'checking for items does not download the file')
      assert.equal(item.name, 'Label_July.pdf')
      assert.equal(item.size, label.length)
      assert.ok(!JSON.stringify(pc.state).includes(label.toString('base64').slice(0, 40)))
      const got = Buffer.from(await fetchFile({ client: pc.client, item }), 'base64')
      assert.ok(got.equals(label))
      answerItem(pc.state, item.id, 'saved')
      await pc.round()
      await phone.round()
      assert.deepEqual(sentState(phone), ['saved'])
      assert.ok(fs.statSync(path.join(dir, `${phone.client.chainId}.json`)).size < 10_000, 'contents are gone from the server')
      await assert.rejects(fetchFile({ client: pc.client, item }), /no longer available/)
    }))
}

test('the biggest file fits through the server', () =>
  withServer(async (server) => {
    const { phone, pc } = await pair(server)
    const big = randomBytes(LINK.FILE_BYTES)
    phone.file('pc', 'big.pdf', big)
    await phone.round()
    const [item] = await pc.round()
    assert.ok(Buffer.from(await fetchFile({ client: pc.client, item }), 'base64').equals(big))
    assert.throws(() => phone.file('pc', 'x.pdf', Buffer.alloc(LINK.FILE_BYTES + 1)), /limit is 2 MB/)
  }))

test('limits: slots, waiting files, own device, unknown device', () =>
  withServer(async (server) => {
    const { phone } = await pair(server)
    for (let i = 0; i < LINK.FILES_WAITING; i++) phone.file('pc', `a${i}.pdf`, Buffer.from('x'))
    assert.throws(() => phone.file('pc', 'more.pdf', Buffer.from('x')), /Only 3 files/)
    for (let i = LINK.FILES_WAITING; i < LINK.SLOTS; i++) phone.tab('pc', `https://a.test/${i}`)
    assert.throws(() => phone.tab('pc', 'https://a.test/x'), /Too many/)
    assert.throws(() => phone.tab('phone', 'https://a.test/x'), /other devices/)
    assert.throws(() => phone.tab('nobody', 'https://a.test/x'), /other devices/)
  }))

test('dismiss, cancel and expiry', () =>
  withServer(async (server, dir) => {
    const { phone, pc } = await pair(server)
    phone.tab('pc', 'https://a.test/')
    const second = phone.tab('pc', 'https://b.test/')
    await phone.round()
    const [a] = await pc.round()
    answerItem(pc.state, a.id, 'dismissed')
    cancelSent(phone.state, second.id)
    await phone.round()
    await pc.round()
    await phone.round()
    assert.equal(pc.state.inbox.length, 0, 'cancelled items disappear')
    assert.deepEqual(sentState(phone), ['dismissed', 'cancelled'])

    phone.file('pc', 'old.pdf', randomBytes(300_000))
    await phone.round()
    await pc.round()
    assert.equal(linkInbox(pc.state).length, 1)
    const later = Date.now() + LINK.FILE_TTL + 1000
    assert.equal(linkInbox(pc.state, { now: later }).length, 0)
    await pc.round(later)
    assert.ok(fs.statSync(path.join(dir, `${pc.client.chainId}.json`)).size < 10_000, 'the receiver empties it even if the sender is gone')
    await phone.round(later)
    assert.equal(sentState(phone).at(-1), 'expired')
    // A device that only looks after it expired never sees it.
    const late = device(server, createSyncCode(), 'late', 'Late')
    late.client = pc.client
    await late.round(later)
    assert.equal(late.state.inbox.length, 0)
  }))

test('a private tab leaves no address behind on the sender', () =>
  withServer(async (server) => {
    const { phone, pc } = await pair(server)
    phone.tab('pc', 'https://secret.test/', { title: 'Secret', fromPrivate: true })
    assert.ok(!JSON.stringify(savable(phone.state)).includes('secret.test'), 'not written down while waiting either')
    await phone.round()
    assert.ok(!JSON.stringify(phone.state).includes('secret.test') && !JSON.stringify(phone.state).includes('Secret'))
    const [item] = await pc.round()
    assert.equal(item.private, true)
  }))

test('an answer given while a round is running is kept, and a lost round is safe to repeat', () =>
  withServer(async (server) => {
    const { phone, pc } = await pair(server)
    phone.tab('pc', 'https://a.test/')
    // Uploaded, but the app died before saving that.
    await linkRound({ client: phone.client, state: phone.state, me: phone.me })
    await phone.round()
    const [item] = await pc.round()
    assert.equal(pc.state.inbox.length, 1)
    const slow = await linkRound({ client: pc.client, state: pc.state, me: pc.me })
    answerItem(pc.state, item.id, 'opened')
    assert.equal(slow.commit(pc.state).length, 0)
    assert.equal(pc.state.inbox.length, 0)
    await pc.round()
    await phone.round()
    assert.deepEqual(sentState(phone), ['opened'])
  }))

test('bad items from a misbehaving app are refused', () =>
  withServer(async (server) => {
    const { phone, pc } = await pair(server)
    const now = Date.now()
    const base = { v: 1, to: 'pc', fromName: 'Phone', createdAt: now, expiresAt: now + 1e12 }
    const put = (slot, data, id = `phone.${slot}`) => phone.client.push([{ collection: 'link-items', id, updatedAt: now, data: { ...base, ...data } }])
    await put(0, { id: 'a', kind: 'tab', url: 'javascript:alert(1)' })
    await put(1, { id: 'b', kind: 'tab', url: 'file:///etc/passwd' })
    await put(2, { id: 'c', kind: 'file', name: 'label.pdf.exe', size: 10, parts: 1, since: 0 })
    await put(3, { id: 'd', kind: 'file', name: 'a.pdf', size: 1e9, parts: 9000, since: 0 })
    await put(4, { id: 'e', kind: 'later-version-thing' })
    await put(5, { id: 'f', kind: 'tab', url: 'https://x.test/' }, 'tablet.0') // pretending to be another device
    await put(6, { id: 'g', kind: 'tab', url: 'intent://x#Intent;end' })
    await put(7, { id: 'h', kind: 'tab', url: 'https://ok.test/', title: 5, scroll: 'x', private: 'yes' })
    const fresh = await pc.round()
    assert.deepEqual(fresh.map((i) => i.id), ['h'])
    assert.deepEqual([fresh[0].title, fresh[0].scroll, fresh[0].private], ['https://ok.test/', 0, false])
    assert.ok(fresh[0].expiresAt <= now + LINK.TAB_TTL, 'expiry is capped')
  }))

test('an older app ignores these records and syncs as before', () =>
  withServer(async (server) => {
    const { code, phone } = await pair(server)
    phone.file('pc', 'a.pdf', randomBytes(200_000))
    phone.tab('pc', 'https://a.test/')
    await phone.round()
    // What an older app runs: syncOnce with the collections it knows.
    const data = Object.fromEntries(COLLECTIONS.map((c) => [c, {}]))
    data.memory.m1 = { id: 'm1', updatedAt: 5, deviceId: 'old', data: 'tea' }
    const old = new SyncClient({ server, code, deviceId: 'old' })
    const r = await syncOnce({ client: old, data, deviceId: 'old' })
    assert.deepEqual(r.changed, [])
    assert.deepEqual(Object.keys(data).sort(), [...COLLECTIONS].sort())
    assert.ok(!JSON.stringify(data).includes('a.test'))
    const pulled = await new SyncClient({ server, code, deviceId: 'new' }).pull(0)
    assert.ok(pulled.records.some((x) => x.collection === 'memory' && x.data === 'tea'))
    // And it's never offered as a place to send to.
    await phone.round()
    assert.deepEqual(linkDevices(phone.state, { me: 'phone' }).map((d) => d.id), ['pc'])
  }))

test('a wiped server, a new chain and leaving', () =>
  withServer(async (server) => {
    const { phone, pc } = await pair(server)
    phone.tab('pc', 'https://a.test/')
    await phone.round()
    await pc.round()
    await pc.client.wipe()
    await pc.round()
    await phone.round()
    await pc.round()
    phone.tab('pc', 'https://b.test/')
    await phone.round()
    assert.deepEqual((await pc.round()).map((i) => i.url), ['https://b.test/'], 'works again after the data was deleted')
    await unlink({ client: pc.client, me: pc.me })
    await phone.round()
    assert.deepEqual(linkDevices(phone.state, { me: 'phone' }), [])
    // Joining another chain starts clean.
    phone.client = new SyncClient({ server, code: createSyncCode(), deviceId: 'phone' })
    await phone.round()
    assert.deepEqual([phone.state.sent, phone.state.inbox, phone.state.devices], [[], [], {}])
  }))

test('another chain cannot read or plant items', () =>
  withServer(async (server) => {
    const { phone, pc } = await pair(server)
    const evil = new SyncClient({ server, code: createSyncCode(), deviceId: 'phone' })
    Object.assign(evil, { chainId: phone.client.chainId, authToken: phone.client.authToken }) // a bad server could write blobs like this
    await evil.push([{ collection: 'link-items', id: 'phone.0', updatedAt: Date.now(), data: { v: 1, id: 'x', to: 'pc', kind: 'tab', url: 'https://evil.test/', createdAt: Date.now(), expiresAt: Date.now() + 1e6 } }])
    assert.equal((await pc.round()).length, 0)
  }))

test('addresses and file names', () => {
  assert.equal(linkUrl('https://a:b@x.test/p'), 'https://x.test/p')
  for (const bad of ['javascript:1', 'data:text/html,x', 'file:///x', 'about:blank', 'nope', null, `https://x.test/${'a'.repeat(9000)}`]) assert.equal(linkUrl(bad), '')
  assert.equal(safeFileName('..\\..\\Windows\\evil.pdf'), 'evil.pdf')
  assert.equal(safeFileName('/etc/passwd'), 'passwd')
  assert.equal(safeFileName('..'), 'file')
  assert.equal(safeFileName('CON.pdf'), '_CON.pdf')
  assert.equal(safeFileName('.bashrc'), 'bashrc')
  assert.equal(safeFileName('a\u202efdp.exe'), 'afdp.exe')
  assert.equal(safeFileName(`${'x'.repeat(300)}.pdf`).length, 84)
  assert.equal(safeFileName('Étiquette 4x6.pdf'), 'Étiquette 4x6.pdf')
  for (const n of ['a.exe', 'a.pdf.EXE', 'a.exe. ', 'a.apk', 'a.sh', 'a.lnk', 'a.html', 'a.svg', 'a.docm']) assert.ok(isRunnable(n), n)
  for (const n of ['a.pdf', 'exe', 'a.zip', 'a.jpg', 'a.csv', 'a.docx']) assert.ok(!isRunnable(n), n)
  assert.throws(() => checkFile({ name: 'a.apk', size: 5 }), /Programs/)
  assert.throws(() => checkFile({ name: 'a.pdf', size: 0 }), /empty/)
  assert.match(restoreScrollJS('1);alert(1'), /const f = 0;/)
})

test('pick up where you left off', () => {
  const now = 1e12
  const rec = (id, tabs, more) => ({ id, updatedAt: now - 1000, deviceId: id, data: { deviceName: id.toUpperCase(), tabs }, ...more })
  const out = pickUpTabs(
    {
      me: rec('me', [{ url: 'https://mine.test/' }]),
      pc: rec('pc', [{ url: 'https://a.test/', title: 'A', at: 5 }, { url: 'https://b.test/', title: 'B', at: 9 }, { url: 'https://b.test/', at: 1 }, { url: 'chrome://x' }, { url: 'https://p.test/', private: true, at: 99 }, null]),
      old: rec('old', [{ url: 'https://1.test/' }, { url: 'https://2.test/' }], { updatedAt: now - 5 }),
      stale: rec('stale', [{ url: 'https://s.test/' }], { updatedAt: now - 30 * 24 * 3600e3 }),
      gone: rec('gone', [], { deleted: true, data: null }),
    },
    { me: 'me', now, perDevice: 5 }
  )
  assert.deepEqual(out.map((d) => [d.deviceName, d.tabs.map((t) => t.url)]), [['OLD', ['https://2.test/', 'https://1.test/']], ['PC', ['https://b.test/', 'https://a.test/']]])
})
