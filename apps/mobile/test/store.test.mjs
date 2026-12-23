import test from 'node:test'
import assert from 'node:assert/strict'
import { resetPhone, start, native } from './helpers/app.mjs'

const OLD = 'pixel-state-v1'
const boot = async () => {
  const { store } = await start('store')
  await store.loadStore()
  return store
}
const partKeys = (phone, part) => [...phone.rows.keys()].filter((k) => k.startsWith(`pixel2/p/${part}/`))
const on = (phone, match, err = new Error('disk I/O error')) => (phone.fail = (op, key) => (match(op, key) ? err : null))

test('what you save comes back after a restart', async () => {
  resetPhone()
  const a = await boot()
  assert.equal(a.storeProblem(), null)
  a.update((s) => (s.homepage = 'https://home.example'))
  a.putRecord('notes', 'n1', { text: 'hello 😀' })
  assert.equal(await a.flushStore(), true)
  const b = await boot()
  assert.equal(b.getState().homepage, 'https://home.example')
  assert.equal(b.getState().records.notes.n1.data.text, 'hello 😀')
  assert.equal(b.getState().deviceId, a.getState().deviceId)
  assert.equal(b.storeProblem(), null)
})

test('moves the old single row over, keeps it for now, and takes the secrets out', async () => {
  const phone = resetPhone()
  const old = {
    deviceId: 'dev', homepage: 'https://h', savedTabs: [{ url: 'https://t' }],
    records: {
      history: { ab: { id: 'ab', updatedAt: 1, deviceId: 'dev', data: { url: 'https://x' } } },
      passwords: { p: { id: 'p', updatedAt: 1, deviceId: 'other', data: { password: 'PLAINTEXT-PW' } } },
      totp: { t: { id: 't', updatedAt: 1, deviceId: 'dev', data: { secret: 'PLAINTEXT-2FA' } } },
      settings: { 'ai-keys': { id: 'ai-keys', updatedAt: 1, deviceId: 'dev', data: { anthropic: 'PLAINTEXT-AI' } } },
    },
    shareRecords: { s: { r: { id: 'r', data: { password: 'PLAINTEXT-SHARE' } } } },
  }
  phone.rows.set(OLD, JSON.stringify(old))
  const a = await boot()
  assert.equal(a.getState().records.passwords.p.data.password, 'PLAINTEXT-PW')
  assert.equal(await a.flushStore(), true)
  assert.ok(phone.rows.has(OLD))
  assert.ok(!/PLAINTEXT/.test([...phone.rows.values()].join('\n')), 'no secret in the open anywhere')
  const b = await boot()
  assert.equal(b.getState().deviceId, 'dev')
  assert.equal(b.getState().savedTabs[0].url, 'https://t')
  assert.equal(b.getState().records.totp.t.data.secret, 'PLAINTEXT-2FA')
  assert.equal(b.getState().shareRecords.s.r.data.password, 'PLAINTEXT-SHARE')
  // One way: later edits of the old row don't come back.
  phone.rows.set(OLD, '{"deviceId":"stale"}')
  assert.equal((await boot()).getState().deviceId, 'dev')
})

test('a crash at any point of the move or a save loses nothing', async () => {
  for (let n = 1; n < 12; n++) {
    const phone = resetPhone()
    phone.rows.set(OLD, JSON.stringify({ deviceId: 'dev', homepage: 'one', records: { passwords: { p: { id: 'p', updatedAt: 1, deviceId: 'x', data: { password: 'pw' } } } } }))
    let left = n
    on(phone, (op) => op === 'set' && --left < 0)
    const a = await boot()
    await a.flushStore()
    phone.fail = null
    const b = await boot()
    assert.equal(b.getState().deviceId, 'dev', `step ${n}`)
    assert.equal(b.getState().homepage, 'one')
    assert.equal(b.getState().records.passwords.p.data.password, 'pw')
    assert.notEqual(b.storeProblem()?.kind, 'unreadable')
    await b.flushStore()
  }
})

test('a read that fails for a moment is retried', async () => {
  const phone = resetPhone()
  const a = await boot()
  a.update((s) => (s.homepage = 'x'))
  await a.flushStore()
  const seen = {}
  on(phone, (op, k) => op === 'get' && (seen[k] = (seen[k] || 0) + 1) < 2)
  const b = await boot()
  assert.equal(b.getState().homepage, 'x')
  assert.equal(b.storeProblem(), null)
})

test('nothing readable: shows defaults, saves nothing, touches nothing', async () => {
  for (const make of [
    async (phone) => phone.rows.set(OLD, JSON.stringify({ deviceId: 'dev' })),
    async () => {
      const a = await boot()
      a.update((s) => (s.homepage = 'mine'))
      await a.flushStore()
    },
  ]) {
    const phone = resetPhone()
    await make(phone)
    const before = JSON.stringify([...phone.rows])
    on(phone, (op) => op === 'get')
    const b = await boot()
    assert.equal(b.storeProblem().kind, 'unreadable')
    assert.ok(b.storeProblem().message)
    assert.equal(b.storeReadOnly(), true)
    b.update((s) => (s.homepage = 'new'))
    assert.equal(b.getState().homepage, 'new') // the app still works
    phone.fail = null
    assert.equal(await b.flushStore(), false)
    assert.equal(JSON.stringify([...phone.rows]), before)
  }
})

test('an old row too big to read stays put; the user can choose to start fresh', async () => {
  const phone = resetPhone()
  const big = JSON.stringify({ deviceId: 'dev', homepage: 'y'.repeat(2.2 * 1024 * 1024) })
  phone.rows.set(OLD, big)
  const a = await boot()
  assert.equal(a.storeProblem().kind, 'unreadable')
  a.startFreshStore()
  assert.equal(a.storeProblem(), null)
  a.update((s) => (s.homepage = 'fresh'))
  assert.equal(await a.flushStore(), true)
  assert.equal(phone.rows.get(OLD), big)
  assert.equal((await boot()).getState().homepage, 'fresh')
})

test('a damaged old row is kept and the app starts over next to it', async () => {
  const phone = resetPhone()
  phone.rows.set(OLD, '{"deviceId":"dev","reco')
  const a = await boot()
  assert.equal(a.storeProblem().kind, 'unreadable')
  await a.flushStore()
  assert.equal(phone.rows.get(OLD), '{"deviceId":"dev","reco')
  assert.equal((await boot()).storeProblem(), null)
  assert.equal(phone.rows.get(OLD), '{"deviceId":"dev","reco')
})

test('a damaged manifest falls back to the last good one', async () => {
  const phone = resetPhone()
  const a = await boot()
  a.update((s) => (s.homepage = 'good'))
  await a.flushStore()
  const b = await boot() // reads everything back: this is the last-good list
  b.update((s) => (s.homepage = 'newer'))
  await b.flushStore()
  phone.rows.set('pixel2/manifest', '{"v":2,"par')
  const c = await boot()
  assert.equal(c.getState().homepage, 'good')
  assert.equal(c.storeProblem().kind, 'recovered')
  assert.ok([...phone.rows].some(([k, v]) => k.startsWith('pixel2/kept/') && v === '{"v":2,"par'))
  c.update((s) => (s.homepage = 'again'))
  assert.equal(await c.flushStore(), true)
  assert.equal((await boot()).getState().homepage, 'again')
})

test('one damaged part falls back on its own and is not deleted', async () => {
  const phone = resetPhone()
  const a = await boot()
  a.putRecord('notes', 'n1', { text: 'one' })
  a.putRecord('bookmarks', 'b1', { url: 'https://b' })
  await a.flushStore()
  const b = await boot()
  b.putRecord('notes', 'n2', { text: 'two' })
  await b.flushStore()
  const newest = JSON.parse(phone.rows.get('pixel2/manifest')).parts['r/notes/0'].k
  phone.rows.set(`${newest}/0`, 'garbage')
  const c = await boot()
  assert.deepEqual(Object.keys(c.getState().records.notes), ['n1'])
  assert.ok(c.getState().records.bookmarks.b1)
  assert.equal(c.storeProblem().kind, 'recovered')
  await c.flushStore()
  assert.equal(phone.rows.get(`${newest}/0`), 'garbage')
  const d = await boot()
  assert.ok(d.getState().records.notes.n1)
  assert.equal(d.storeProblem(), null)
})

test('a full history stays far under the row limit, and one visit rewrites little', async () => {
  const phone = resetPhone()
  const a = await boot()
  const id = (i) => ((i * 2654435761) % 2 ** 32).toString(16).padStart(8, '0')
  a.putRecords('history', Array.from({ length: 1500 }, (_, i) => ({ id: id(i), data: { url: `https://example.com/${'é'.repeat(900)}${i}`, title: 'T', visitedAt: i } })))
  a.putRecord('bookmarks', 'b', { url: 'https://b' })
  await a.flushStore()
  assert.ok(Math.max(...[...phone.rows.values()].map((v) => Buffer.byteLength(v))) < 1024 * 1024)
  phone.writes.length = 0
  a.putRecord('history', id(3), { url: 'https://again', title: 'A', visitedAt: 5 })
  await a.flushStore()
  assert.ok(phone.writes.every((k) => k === 'pixel2/manifest' || k.startsWith('pixel2/p/r/history/')), phone.writes.join())
  assert.ok(phone.writes.length <= 3)
  const b = await boot()
  assert.equal(Object.keys(b.getState().records.history).length, 1500)
  assert.equal(b.getState().records.history[id(3)].data.url, 'https://again')
})

test('one huge collection is split into pieces without breaking emoji', async () => {
  const phone = resetPhone()
  const a = await boot()
  const text = 'a' + '😀'.repeat(400000)
  a.putRecord('notes', 'big', { text })
  await a.flushStore()
  assert.ok(partKeys(phone, 'r/notes').length > 2)
  for (const k of partKeys(phone, 'r/notes')) assert.ok(phone.rows.get(k).isWellFormed())
  assert.equal((await boot()).getState().records.notes.big.data.text, text)
})

test('old versions of parts are cleaned up', async () => {
  const phone = resetPhone()
  const a = await boot()
  for (let i = 0; i < 5; i++) {
    a.putRecord('notes', 'n', { text: String(i) })
    await a.flushStore()
  }
  assert.equal(partKeys(phone, 'r/notes').length, 1)
})

test('a failed save says so, keeps trying, and recovers', async () => {
  const phone = resetPhone()
  const a = await boot()
  await a.flushStore()
  let told = 0
  a.onStoreChange(() => told++)
  a.update((s) => (s.homepage = 'x'))
  on(phone, (op) => op === 'set')
  assert.equal(await a.flushStore(), false)
  assert.equal(a.storeProblem().kind, 'writeFailed')
  assert.ok(told >= 2)
  phone.fail = null
  assert.equal(await a.flushStore(), true)
  assert.equal(a.storeProblem(), null)
  assert.equal((await boot()).getState().homepage, 'x')
})

test('storage full: safety copies make room', async () => {
  const phone = resetPhone()
  phone.rows.set(OLD, JSON.stringify({ deviceId: 'dev', homepage: 'a' }))
  await (await boot()).flushStore()
  const a = await boot()
  a.update((s) => (s.homepage = 'b'))
  await a.flushStore()
  a.update((s) => (s.homepage = 'c'))
  on(phone, (op) => op === 'set' && phone.rows.has(OLD), new Error('database or disk is full (code 13 SQLITE_FULL)'))
  assert.equal(await a.flushStore(), true)
  phone.fail = null
  assert.equal((await boot()).getState().homepage, 'c')
})

test('no key to encrypt with: secrets are not written, everything else is', async () => {
  const phone = resetPhone()
  phone.failSecure = () => new Error('keystore busy')
  const a = await boot()
  a.putRecord('passwords', 'p', { password: 'PLAINTEXT' })
  a.putRecord('notes', 'n', { text: 'ok' })
  await a.flushStore()
  assert.ok(!/PLAINTEXT/.test([...phone.rows.values()].join()))
  assert.ok(partKeys(phone, 'r/notes').length)
  phone.failSecure = null
  a.putRecord('notes', 'n2', { text: 'ok' })
  await a.flushStore()
  assert.equal((await boot()).getState().records.passwords.p.data.password, 'PLAINTEXT')
  // The key can't be read at one start: the encrypted part is left alone.
  phone.failSecure = () => new Error('keystore busy')
  const c = await boot()
  c.putRecord('passwords', 'q', { password: 'other' })
  await c.flushStore()
  phone.failSecure = null
  assert.equal((await boot()).getState().records.passwords.p.data.password, 'PLAINTEXT')
})

test('very long addresses are kept out of history and saved tabs', async () => {
  resetPhone()
  const a = await boot()
  await a.addHistory(`https://x.example/?q=${'a'.repeat(9000)}`, 't')
  await a.addHistory('https://x.example/', 'T'.repeat(5000))
  const [h] = a.liveRecords('history')
  assert.equal(a.liveRecords('history').length, 1)
  assert.equal(h.data.title.length, 300)
  a.update((s) => (s.savedTabs = [{ url: `https://x.example/a?q=${'a'.repeat(9000)}`, title: 'x' }, { url: 'https://y', title: 'y' }]))
  await a.flushStore()
  assert.deepEqual((await boot()).getState().savedTabs.map((t) => t.url), ['https://x.example', 'https://y'])
})

// ---------- update() and useStore() ----------

test('update() gives everything it touched a new identity, and nothing else', async () => {
  resetPhone()
  const a = await boot()
  const s = a.getState()
  const { family, records, spaces, sync } = s
  a.update((d) => {
    d.sync.server = 'x'
    d.spaces[0].name = 'Me'
    d.records.notes.n = { id: 'n', data: 1 }
  })
  assert.equal(a.getState(), s)
  assert.equal(s.family, family)
  assert.notEqual(s.sync, sync)
  assert.equal(sync.server, '')
  assert.notEqual(s.spaces, spaces)
  assert.equal(s.spaces[1], spaces[1])
  assert.equal(spaces[0].name, 'Personal')
  assert.notEqual(s.records.notes, records.notes)
  assert.equal(s.records.history, records.history)
})

test('the ways the app writes state all work on a draft', async () => {
  const { isProxy } = await import('node:util/types')
  resetPhone()
  const a = await boot()
  const clean = (v, path = 's') => {
    if (!v || typeof v !== 'object') return
    assert.ok(!isProxy(v), `${path} is still a draft`)
    for (const k of Object.keys(v)) clean(v[k], `${path}.${k}`)
  }
  a.update((s) => (s.closedTabs = [...(s.closedTabs || []), { url: '1' }].slice(-25)))
  a.update((s) => s.closedTabs.push({ url: '2' }, { url: '0' }))
  a.update((s) => s.closedTabs.sort((x, y) => x.url.localeCompare(y.url)))
  assert.deepEqual(a.getState().closedTabs.map((t) => t.url), ['0', '1', '2'])
  a.update((s) => s.closedTabs.splice(0, 1))
  assert.deepEqual(a.getState().closedTabs.map((t) => t.url), ['1', '2'])
  a.update((s) => {
    const last = s.closedTabs.pop()
    s.nested = { list: [last, s.spaces[0]], family: { ...s.family, x: s.sync } }
  })
  a.update((s) => Object.assign(s.sync, { enabled: true, cursor: 4 }))
  a.update((s) => {
    const cur = s.records.notes
    cur.a = { id: 'a', data: { t: 1 } }
    s.records.notes = Object.fromEntries(Object.entries(cur))
    delete s.nested.list
    delete s.linksCleaned
  })
  a.update((s) => {
    const r = s.records.notes.a
    r.data = { t: 2 }
  })
  assert.equal(a.getState().sync.cursor, 4)
  assert.equal(a.getState().nested.family.x.enabled, false)
  assert.ok(!('linksCleaned' in a.getState()))
  assert.equal(a.getState().records.notes.a.data.t, 2)
  clean(a.getState())
  // One update() inside another keeps both.
  a.update((s) => {
    a.update((x) => (x.homepage = 'inner'))
    s.textZoom = 120
  })
  assert.equal(a.getState().homepage, 'inner')
  assert.equal(a.getState().textZoom, 120)
  assert.throws(() => a.update((s) => ((s.homepage = 'half'), s.nope.nope)))
  assert.equal(a.getState().homepage, 'inner')
})

test('useStore re-renders only for what it selected, and never loops', async () => {
  resetPhone()
  const a = await boot()
  const { mount } = native.react
  const zoom = mount(() => a.useStore((s) => s.textZoom))
  const notes = mount(() => a.useStore((s) => s.records.notes))
  const missing = mount(() => a.useStore((s) => s.nothingHere || {}))
  const list = mount(() => a.useStore((s) => s.spaces.filter((x) => x.id !== 'work')))
  const fresh = mount(() => a.useStore((s) => ({ deep: [s.textZoom] })))
  const all = mount(() => a.useStore())
  const root = mount(() => a.useStore((s) => s))
  a.putRecord('notes', 'n', { text: 'x' })
  assert.equal(notes.renders, 2)
  assert.ok(notes.value.n)
  a.putRecord('notes', 'n', null, { deleted: true })
  assert.equal(notes.renders, 3)
  assert.equal(zoom.renders, 1)
  assert.equal(missing.renders, 1)
  assert.equal(list.renders, 1)
  assert.ok(all.renders >= 3 && root.renders >= 3 && fresh.renders < 10)
  assert.equal(all.value, a.getState())
  a.update((s) => (s.textZoom = 150))
  assert.equal(zoom.value, 150)
  assert.equal(notes.renders, 3)
  a.update((s) => (s.spaces[0].name = 'New'))
  assert.equal(list.value[0].name, 'New')
  // A selector that depends on props follows them.
  let id = 'a'
  a.putRecords('notes', [{ id: 'a', data: 1 }, { id: 'b', data: 2 }])
  const prop = mount(() => a.useStore((s) => s.records.notes[id]))
  id = 'b'
  a.putRecord('notes', 'a', 3)
  assert.equal(prop.value.data, 2)
})

test('putRecords: one change, one re-render', async () => {
  resetPhone()
  const a = await boot()
  let changes = 0
  let local = 0
  a.onStoreChange(() => changes++)
  a.onLocalChange(() => local++)
  a.putRecords('history', [{ id: '1', data: { url: 'https://a' } }, { id: '2', deleted: true, data: { url: 'x' } }, { id: '3', data: {}, updatedAt: 7 }])
  assert.equal(changes, 1)
  assert.equal(local, 1)
  assert.equal(a.getState().records.history['2'].data, null)
  assert.equal(a.getState().records.history['2'].deleted, true)
  assert.equal(a.getState().records.history['3'].updatedAt, 7)
  a.putRecords('history', [])
  assert.equal(changes, 1)
})
