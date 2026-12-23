// Whole sync rounds against an in-memory server: joining, leaving and
// rejoining, and secrets that live outside the records.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { SyncClient, createSyncCode, syncOnce, decryptRecord } from '../src/index.js'

function server() {
  const chains = new Map()
  let seq = 0
  return {
    chains,
    fetch: async (url, opts = {}) => {
      const id = /chains\/([0-9a-f]+)/.exec(url)[1]
      if (opts.method === 'DELETE') return chains.delete(id), { ok: true, json: async () => ({}) }
      if (!chains.has(id)) chains.set(id, new Map())
      const chain = chains.get(id)
      if (opts.method === 'POST') {
        for (const r of JSON.parse(opts.body).records) chain.set(`${r.collection}/${r.id}`, { ...r, seq: ++seq })
        return { ok: true, json: async () => ({ seq }) }
      }
      const since = Number(new URL(url).searchParams.get('since') || 0)
      return { ok: true, json: async () => ({ seq, more: false, records: [...chain.values()].filter((r) => r.seq > since).sort((a, b) => a.seq - b.seq) }) }
    },
  }
}

// A device that keeps passwords in a vault and only { stripped: true } in its records, like the real apps.
function device(id, srv) {
  const d = { id, data: {}, vault: {}, cursor: 0, lastPushedAt: 0, force: () => false }
  d.put = (collection, rid, data, updatedAt = Date.now()) => {
    d.data[collection] = { ...d.data[collection], [rid]: { id: rid, updatedAt, deviceId: id, deleted: !data, data } }
  }
  d.savePassword = (rid, password, updatedAt) => {
    d.vault[rid] = { password }
    d.put('passwords', rid, { stripped: true }, updatedAt)
  }
  d.join = (code) => Object.assign(d, { code, cursor: 0, lastPushedAt: 0 })
  d.sync = async () => {
    const client = new SyncClient({ server: 'https://s', code: d.code, deviceId: id, fetch: srv.fetch })
    const res = await syncOnce({ client, data: d.data, deviceId: id, cursor: d.cursor, lastPushedAt: d.lastPushedAt, expand: async (c, r) => d.vault[r.id] || null, force: d.force })
    Object.assign(d, { cursor: res.cursor, lastPushedAt: res.lastPushedAt })
    for (const r of Object.values(d.data.passwords || {})) {
      if (r.deleted || r.data.stripped) continue
      d.vault[r.id] = r.data
      d.data.passwords = { ...d.data.passwords, [r.id]: { ...r, data: { stripped: true } } }
    }
    return res
  }
  return d
}

test('leave and rejoin: a fresh device still gets the real passwords', async () => {
  const srv = server()
  const code = createSyncCode()
  const a = device('a', srv).join(code)
  a.savePassword('p1', 'hunter2')
  await a.sync()
  a.join(code) // left and joined again
  await a.sync()
  const c = device('c', srv).join(code)
  await c.sync()
  assert.equal(c.vault.p1.password, 'hunter2')
})

test('no stripped record ever reaches the server', async () => {
  const srv = server()
  const code = createSyncCode()
  const a = device('a', srv).join(code)
  a.savePassword('p1', 'x')
  delete a.vault.p1 // unreadable secret
  const res = await a.sync()
  assert.deepEqual(res.failed, ['passwords/p1'])
  assert.equal([...srv.chains.values()].flatMap((m) => [...m.values()]).length, 0)
  a.vault.p1 = { password: 'x' }
  a.force = (c, r) => res.failed.includes(`${c}/${r.id}`)
  a.lastPushedAt = Date.now() + 5
  await a.sync()
  const c = device('c', srv).join(code)
  await c.sync()
  assert.equal(c.vault.p1.password, 'x')
})

test('rejoining with an old copy does not undo a newer edit from another device', async () => {
  const srv = server()
  const code = createSyncCode()
  const a = device('a', srv).join(code)
  a.savePassword('p1', 'old', 100)
  await a.sync()
  const b = device('b', srv).join(code)
  await b.sync()
  b.savePassword('p1', 'new', b.lastPushedAt + 1000)
  b.lastPushedAt = 1
  await b.sync()
  a.join(code)
  await a.sync()
  assert.equal(a.vault.p1.password, 'new')
  const c = device('c', srv).join(code)
  await c.sync()
  assert.equal(c.vault.p1.password, 'new')
})

test('a new chain gets everything, including what came from other devices', async () => {
  const srv = server()
  const one = createSyncCode()
  const b = device('b', srv).join(one)
  b.savePassword('p2', 'from-b')
  b.put('bookmarks', 'k', { url: 'https://x' })
  b.put('tabs', 'b', { tabs: [] })
  await b.sync()
  const a = device('a', srv).join(one)
  await a.sync()
  const two = createSyncCode()
  a.join(two)
  await a.sync()
  const c = device('c', srv).join(two)
  await c.sync()
  assert.equal(c.vault.p2.password, 'from-b')
  assert.equal(c.data.bookmarks.k.data.url, 'https://x')
  assert.equal(c.data.tabs, undefined)
})

test('stripped records left by older apps are ignored and repaired', async () => {
  const srv = server()
  const code = createSyncCode()
  const a = device('a', srv).join(code)
  a.savePassword('p1', 'real', 50)
  a.join(code)
  const client = new SyncClient({ server: 'https://s', code, deviceId: 'a', fetch: srv.fetch })
  await client.push([{ collection: 'passwords', id: 'p1', updatedAt: 50, data: { stripped: true } }])
  a.lastPushedAt = 1000 // the old app thinks it is done
  const c = device('c', srv).join(code)
  await c.sync()
  assert.deepEqual(Object.keys(c.data.passwords || {}), [])
  await a.sync()
  const blob = [...srv.chains.get(client.chainId).values()][0]
  assert.equal(decryptRecord(client.encKey, 'passwords', 'p1', blob.blob).data.password, 'real')
  await c.sync()
  assert.equal(c.vault.p1.password, 'real')
})

test('a device that lost its own records gets them back', async () => {
  const srv = server()
  const code = createSyncCode()
  const a = device('a', srv).join(code)
  a.put('notes', 'n', { text: 'hi' })
  await a.sync()
  a.data = {}
  a.cursor = 0
  await a.sync()
  assert.equal(a.data.notes.n.data.text, 'hi')
})

test('a device that once received an empty record takes the repaired one', async () => {
  const srv = server()
  const code = createSyncCode()
  const a = device('a', srv).join(code)
  a.savePassword('p1', 'real', 50)
  const c = device('c', srv).join(code)
  c.data.passwords = { p1: { id: 'p1', updatedAt: 50, deviceId: 'a', deleted: false, data: { stripped: true } } }
  c.lastPushedAt = 60
  await a.sync()
  await c.sync()
  assert.equal(c.vault.p1.password, 'real')
})
