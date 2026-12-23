// The desktop app's saved files and its side of sync, with a stand-in for Electron.
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const Module = require('node:module')

let folder
const electron = {
  app: { getPath: () => folder },
  safeStorage: { isEncryptionAvailable: () => true, encryptString: (s) => Buffer.from(`enc:${Buffer.from(s).toString('hex')}`), decryptString: (b) => Buffer.from(b.toString().slice(4), 'hex').toString() },
}
const load = Module._load
Module._load = function (name, ...rest) {
  return name === 'electron' ? electron : load.call(this, name, ...rest)
}
/** Start the app's storage as if for the first time, in `dir`. */
function start(dir) {
  folder = dir
  for (const k of Object.keys(require.cache)) if (k.startsWith(path.join(__dirname, '..', 'src'))) delete require.cache[k]
  return { store: require('../src/store'), vault: require('../src/vault'), sync: require('../src/sync-host') }
}
const temps = []
const temp = () => (temps.push(fs.mkdtempSync(path.join(os.tmpdir(), 'bit-desktop-'))), temps.at(-1))
test.after(async () => {
  await new Promise((r) => setTimeout(r, 400)) // delayed saves
  for (const d of temps) fs.rmSync(d, { recursive: true, force: true })
})

test('a settings file that is not JSON is kept as .bak', () => {
  const dir = temp()
  const file = path.join(dir, 'pixel-settings.json')
  fs.writeFileSync(file, '{"deviceId":"mine","sea')
  let { store } = start(dir)
  assert.equal(fs.readFileSync(`${file}.bak`, 'utf8'), '{"deviceId":"mine","sea')
  assert.equal(store.problems[0].backup, `${file}.bak`)
  store.settings.flush()
  assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).searchEngine, 'duckduckgo')
  fs.writeFileSync(file, 'null')
  ;({ store } = start(dir))
  assert.equal(fs.readFileSync(`${file}.2.bak`, 'utf8'), 'null')
  assert.equal(fs.readFileSync(`${file}.bak`, 'utf8'), '{"deviceId":"mine","sea')
})

test('a file that can be neither read nor moved is left alone', () => {
  const dir = temp()
  const { store } = start(dir)
  const file = path.join(dir, 'x.json')
  fs.writeFileSync(file, 'broken')
  const rename = fs.renameSync
  fs.renameSync = () => {
    throw Object.assign(new Error('busy'), { code: 'EBUSY' })
  }
  try {
    const f = new store.JsonFile('x.json', { a: 1 })
    f.flush()
    assert.equal(fs.readFileSync(file, 'utf8'), 'broken')
    fs.renameSync = rename
    f.flush()
    assert.equal(fs.readFileSync(file, 'utf8'), '{"a":1}')
    assert.equal(fs.readFileSync(`${file}.bak`, 'utf8'), 'broken')
  } finally {
    fs.renameSync = rename
  }
})

test('good files load, and saves reach the disk before the rename', () => {
  const dir = temp()
  const { store } = start(dir)
  const f = new store.JsonFile('y.json', { a: 1 })
  f.data.b = 2
  const order = []
  const { fsyncSync, renameSync } = fs
  fs.fsyncSync = (fd) => (order.push('fsync'), fsyncSync(fd))
  fs.renameSync = (...a) => (order.push('rename'), renameSync(...a))
  f.flush()
  Object.assign(fs, { fsyncSync, renameSync })
  assert.deepEqual(order, ['fsync', 'rename'])
  assert.deepEqual(new store.JsonFile('y.json', { a: 0, c: 3 }).data, { a: 1, b: 2, c: 3 })
  assert.equal(store.problems.length, 0)
})

test('leave and rejoin on the computer: a fresh device still gets the real secrets', async () => {
  const { SyncClient, syncOnce } = await import('@pixelbrowser/sync-core')
  const blobs = new Map()
  let seq = 0
  const realFetch = globalThis.fetch
  globalThis.fetch = async (url, opts = {}) => {
    if (opts.method === 'POST') for (const r of JSON.parse(opts.body).records) blobs.set(`${r.collection}/${r.id}`, { ...r, seq: ++seq })
    const since = Number(new URL(url).searchParams.get('since') || 0)
    return { ok: true, json: async () => ({ seq, more: false, records: [...blobs.values()].filter((r) => r.seq > since) }) }
  }
  try {
    const { store, vault, sync } = start(temp())
    sync.onChange(() => vault.applyRemote())
    const pull = async (code) => {
      const data = {}
      await syncOnce({ client: new SyncClient({ server: 'https://s', code, deviceId: 'new' }), data, deviceId: 'new' })
      return data
    }
    vault.saveLogin({ url: 'https://a.example/login', username: 'u', password: 'hunter2' }) // before sync was on
    store.settings.data.vault.syncPasswords = true
    vault.saveTotp({ issuer: 'I', account: 'a', secret: 'JBSWY3DPEHPK3PXP' })
    const cardId = vault.saveCard({ number: '4111111111111111' }) // cards stay off
    const { code } = await sync.create('https://s')
    assert.equal(sync.status().error, '')
    assert.ok(!JSON.stringify(store.records.data).includes('hunter2'))
    await sync.leave()
    blobs.clear()
    await sync.join('https://s', code)
    const got = await pull(code)
    assert.equal(Object.values(got.passwords)[0].data.password, 'hunter2')
    assert.equal(Object.values(got.totp)[0].data.secret, 'JBSWY3DPEHPK3PXP')
    assert.ok(!got.cards?.[cardId])
  } finally {
    globalThis.fetch = realFetch
  }
})
