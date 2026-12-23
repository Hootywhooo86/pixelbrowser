// Passwords, 2FA codes, AI keys and shares: where they're kept and what sync sends.
import test from 'node:test'
import assert from 'node:assert/strict'
import { SyncClient, syncOnce, encryptRecord } from '@pixelbrowser/sync-core'
import { resetPhone, start } from './helpers/app.mjs'

const chains = new Map()
let seq = 0
globalThis.fetch = async (url, opts = {}) => {
  const id = /chains\/([0-9a-f]+)/.exec(url)[1]
  const chain = chains.get(id) || chains.set(id, new Map()).get(id)
  if (opts.method === 'POST') for (const r of JSON.parse(opts.body).records) chain.set(`${r.collection}/${r.id}`, { ...r, seq: ++seq })
  const since = Number(new URL(url).searchParams.get('since') || 0)
  return { ok: true, json: async () => ({ seq, more: false, records: [...chain.values()].filter((r) => r.seq > since) }) }
}
const SERVER = 'https://sync.example'

const boot = async () => {
  const app = await start('store', 'passwords', 'totp', 'ai', 'sharing', 'sync')
  await app.store.loadStore()
  app.passwords.startPasswordSync()
  return app
}
const client = (code, deviceId) => new SyncClient({ server: SERVER, code, deviceId })
/** What a brand-new device would get from this chain. */
async function freshDevice(code) {
  const data = {}
  await syncOnce({ client: client(code, 'fresh'), data, deviceId: 'fresh' })
  return data
}
const onDisk = async (phone, app) => {
  await app.store.flushStore()
  return [...phone.rows.values()].join('\n')
}

test('passwords, 2FA keys and AI keys never touch the plain store, in memory or on disk', async () => {
  const phone = resetPhone()
  const app = await boot()
  app.store.update((s) => Object.assign(s, { syncPasswords: true, syncCards: true }))
  await app.passwords.saveLogin({ url: 'https://a.example/x', username: 'u', password: 'SECRET-PW' })
  await app.passwords.saveCard({ number: '4111 1111 1111 1111' })
  await app.passwords.saveAddress({ name: 'n', street: 'SECRET-STREET 1' })
  await app.totp.addTotp({ secret: 'JBSWY3DPEHPK3PXP', issuer: 'I' })
  await app.ai.saveAISettings({ provider: 'anthropic', apiKey: 'SECRET-KEY' })
  const secret = /SECRET-(PW|KEY)|4111111111111111|JBSWY3DP/
  assert.doesNotMatch(JSON.stringify(app.store.getState()), secret)
  assert.doesNotMatch(await onDisk(phone, app), secret)
  assert.equal((await app.passwords.findLogins('https://a.example/'))[0].password, 'SECRET-PW')
})

test('leave and rejoin, then a fresh device still gets everything', async () => {
  resetPhone()
  const app = await boot()
  await app.passwords.saveLogin({ url: 'https://a.example/', username: 'u', password: 'hunter2' })
  await app.totp.addTotp({ secret: 'JBSWY3DPEHPK3PXP', issuer: 'I' })
  app.store.update((s) => (s.syncPasswords = true))
  await app.passwords.pushAllForSync()
  const code = await app.sync.createChain(SERVER)
  assert.equal(app.store.getState().sync.error, '')
  await app.sync.leaveChain()
  chains.clear()
  await app.sync.joinChain(SERVER, code)
  const got = await freshDevice(code)
  const [login] = Object.values(got.passwords)
  assert.equal(login.data.password, 'hunter2')
  assert.equal(login.data.origin, 'https://a.example')
  assert.equal(Object.values(got.totp)[0].data.secret, 'JBSWY3DPEHPK3PXP')
  // And a second phone fills them in.
  resetPhone()
  const two = await boot()
  await two.sync.joinChain(SERVER, code)
  assert.equal((await two.passwords.findLogins('https://a.example/'))[0].password, 'hunter2')
  assert.equal((await two.totp.listTotp())[0].secret, 'JBSWY3DPEHPK3PXP')
  assert.ok(!JSON.stringify(two.store.getState().records).includes('hunter2'))
})

test('nothing secret leaves while its switch is off; cards have their own', async () => {
  resetPhone()
  const app = await boot()
  await app.passwords.saveLogin({ url: 'https://a.example/', username: 'u', password: 'p' })
  await app.passwords.saveCard({ number: '4111111111111111' })
  await app.ai.saveAISettings({ provider: 'anthropic', apiKey: 'k1' })
  const code = await app.sync.createChain(SERVER)
  let got = await freshDevice(code)
  assert.equal(got.passwords, undefined)
  assert.equal(got.cards, undefined)
  assert.equal(got.settings['ai-keys'], undefined)
  app.store.update((s) => (s.syncPasswords = true))
  app.store.update((s) => (s.sync.syncKeys = true))
  await app.passwords.pushAllForSync()
  await app.sync.syncNow()
  got = await freshDevice(code)
  assert.equal(Object.values(got.passwords)[0].data.password, 'p')
  assert.equal(got.settings['ai-keys'].data.anthropic, 'k1')
  assert.equal(got.cards, undefined)
})

test('an update repairs empty records an older version left on the server, but not with stale data', async () => {
  resetPhone()
  const app = await boot()
  app.store.update((s) => (s.syncPasswords = true))
  const good = await app.passwords.saveLogin({ url: 'https://a.example/', username: 'u', password: 'real' })
  const stale = await app.passwords.saveLogin({ url: 'https://b.example/', username: 'u', password: 'old' })
  const code = await app.sync.createChain(SERVER)
  const c = client(code, 'x')
  const now = Date.now()
  await c.push([{ collection: 'passwords', id: good, updatedAt: 5, deviceId: 'x', data: { stripped: true } }])
  app.store.update((s) => {
    s.sync.healed = false
    s.records.passwords[stale] = { id: stale, updatedAt: now + 99999, deviceId: 'other', deleted: false, data: { stripped: true } }
  })
  await c.push([{ collection: 'passwords', id: stale, updatedAt: now + 99999, deviceId: 'other', data: { stripped: true } }])
  app.sync.startSync()
  await app.sync.syncNow()
  const got = await freshDevice(code)
  assert.equal(got.passwords[good].data.password, 'real')
  assert.equal(got.passwords[stale], undefined)
  await app.store.flushStore()
  const again = await boot() // stops the first app's timers from mattering
  assert.equal(again.store.getState().sync.healed, true)
})

test('deleting and editing travel both ways, and the newer edit wins', async () => {
  resetPhone()
  const app = await boot()
  app.store.update((s) => (s.syncPasswords = true))
  const id = await app.passwords.saveLogin({ url: 'https://a.example/', username: 'u', password: 'one' })
  const code = await app.sync.createChain(SERVER)
  await client(code, 'pc').push([{ collection: 'passwords', id, updatedAt: Date.now() + 1000, deviceId: 'pc', deleted: false, data: { origin: 'https://a.example', username: 'u', password: 'two' } }])
  await app.sync.leaveChain()
  await app.sync.joinChain(SERVER, code)
  assert.equal((await app.passwords.findLogins('https://a.example/'))[0].password, 'two')
  assert.equal((await freshDevice(code)).passwords[id].data.password, 'two')
  await client(code, 'pc').push([{ collection: 'passwords', id, updatedAt: Date.now() + 2000, deviceId: 'pc', deleted: true, data: null }])
  await app.sync.syncNow()
  assert.equal((await app.passwords.findLogins('https://a.example/')).length, 0)
})

test('syncNow also syncs family shares, and they are encrypted on disk', async (t) => {
  // The clock stands still: two changes in the same millisecond must both arrive.
  const at = Date.now()
  t.mock.method(Date, 'now', () => at)
  const phone = resetPhone()
  const app = await boot()
  app.store.update((s) => (s.sync.server = SERVER))
  const id = await app.passwords.saveLogin({ url: 'https://tv.example/', username: 'fam', password: 'SHARED-PW' })
  const share = await app.sharing.createShare('passwords', { items: [id] })
  await app.passwords.updateLogin(id, { password: 'SHARED-PW2' })
  await app.sync.syncNow()
  assert.doesNotMatch(await onDisk(phone, app), /SHARED-PW/)
  resetPhone()
  const mum = await boot()
  await mum.sharing.joinShare(share.qr)
  assert.equal((await mum.passwords.findLogins('https://tv.example/'))[0].password, 'SHARED-PW2')
})

test('old plaintext records move into SecureStore', async () => {
  const phone = resetPhone()
  const rec = (id, data) => ({ [id]: { id, updatedAt: 5, deviceId: 'dev', deleted: false, data } })
  phone.rows.set('pixel-state-v1', JSON.stringify({ deviceId: 'dev', syncPasswords: true, records: { passwords: rec('p', { origin: 'https://a.example', username: 'u', password: 'OLD-PW' }), settings: rec('ai-keys', { anthropic: 'OLD-KEY' }) } }))
  const app = await boot()
  await app.passwords.applyRemotePasswords()
  app.sync.startSync()
  await new Promise((r) => setTimeout(r, 20))
  assert.doesNotMatch(JSON.stringify(app.store.getState()), /OLD-/)
  assert.doesNotMatch(await onDisk(phone, app), /OLD-/)
  assert.equal((await app.passwords.findLogins('https://a.example/'))[0].password, 'OLD-PW')
})

test('logins match on the exact site', async () => {
  resetPhone()
  const { store, passwords } = await boot()
  await store.loadStore()
  await passwords.saveLogin({ url: 'https://good.example:443/login', username: 'u', password: 'p' })
  assert.equal((await passwords.findLogins('https://GOOD.example/a?b#c'))[0].origin, 'https://good.example')
  for (const bad of ['http://good.example/', 'https://good.example.evil.com/', 'https://evil.com/good.example', 'https://x.good.example/', 'https://good.example:8443/', 'https://good.example@evil.com/', 'https://evil.com\\@good.example/', 'https://evilgood.example/', 'javascript:https://good.example/', 'data:text/html,https://good.example/', '', null]) {
    assert.deepEqual(await passwords.findLogins(bad), [], String(bad))
  }
})
