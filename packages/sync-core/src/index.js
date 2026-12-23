// End-to-end encrypted sync, shared by desktop and mobile.
//
// - A sync chain is created on one device as a 24-word sync code.
// - Other devices join by typing or scanning that code.
// - Every record is encrypted on the device with XChaCha20-Poly1305. The
//   server only stores { collection, id, blob } and can't read any of it.
// - The server address and chain id are derived from the code, so the server
//   never learns the key itself.

import { xchacha20poly1305 } from '@noble/ciphers/chacha.js'
import { hkdf } from '@noble/hashes/hkdf.js'
import { sha256 } from '@noble/hashes/sha2.js'
import { randomBytes, bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js'
import { base64 } from '@scure/base'
import { generateMnemonic, mnemonicToEntropy, validateMnemonic } from '@scure/bip39'
import { wordlist } from '@scure/bip39/wordlists/english.js'

// Older apps only ask for the collections they know, so adding one is safe.
// passwords/addresses/cards only ever hold records when the user turns on
// their sync (see apps/mobile/src/passwords.js).
export const COLLECTIONS = ['memory', 'history', 'tabs', 'settings', 'bookmarks', 'passwords', 'addresses', 'cards', 'notes', 'packages', 'readlater', 'totp', 'watchers']

// ---------- sync codes ----------

export function createSyncCode() {
  return generateMnemonic(wordlist, 256)
}

export function normalizeSyncCode(code) {
  return String(code || '').trim().toLowerCase().replace(/\s+/g, ' ')
}

export function isValidSyncCode(code) {
  return validateMnemonic(normalizeSyncCode(code), wordlist)
}

/** Derive the encryption key, server auth token and chain id from a code. */
export function deriveKeys(code) {
  const words = normalizeSyncCode(code)
  if (!validateMnemonic(words, wordlist)) throw new Error('That sync code is not valid. Check the 24 words.')
  const seed = mnemonicToEntropy(words, wordlist)
  const salt = utf8ToBytes('pixelbrowser-sync-v1')
  const derive = (info, len) => hkdf(sha256, seed, salt, utf8ToBytes(info), len)
  return {
    encKey: derive('enc', 32),
    authToken: bytesToHex(derive('auth', 32)),
    chainId: bytesToHex(derive('chain', 16)),
  }
}

// ---------- records ----------

function aad(collection, id) {
  return utf8ToBytes(`${collection}/${id}`)
}

/** Encrypt a record. The collection and id are bound in, so blobs can't be swapped. */
export function encryptRecord(encKey, collection, id, record) {
  const nonce = randomBytes(24)
  const plain = utf8ToBytes(JSON.stringify(record))
  const sealed = xchacha20poly1305(encKey, nonce, aad(collection, id)).encrypt(plain)
  const out = new Uint8Array(nonce.length + sealed.length)
  out.set(nonce)
  out.set(sealed, nonce.length)
  return base64.encode(out)
}

export function decryptRecord(encKey, collection, id, blob) {
  const bytes = base64.decode(blob)
  const nonce = bytes.subarray(0, 24)
  const plain = xchacha20poly1305(encKey, nonce, aad(collection, id)).decrypt(bytes.subarray(24))
  return JSON.parse(new TextDecoder().decode(plain))
}

// ---------- merge ----------

/**
 * Last-writer-wins merge of one collection.
 * Records look like { id, updatedAt, deviceId, deleted?, data }.
 * Returns { merged, changed } where changed lists ids that came from remote.
 */
export function mergeRecords(local = {}, remote = []) {
  const merged = { ...local }
  const changed = []
  for (const r of remote) {
    const mine = merged[r.id]
    if (!mine || newer(r, mine)) {
      merged[r.id] = r
      changed.push(r.id)
    }
  }
  return { merged, changed }
}

function newer(a, b) {
  if (a.updatedAt !== b.updatedAt) return a.updatedAt > b.updatedAt
  return String(a.deviceId) > String(b.deviceId)
}

export function liveRecords(map = {}) {
  return Object.values(map).filter((r) => !r.deleted)
}

// ---------- client ----------

export class SyncClient {
  /**
   * @param {object} opts
   * @param {string} opts.server  e.g. https://sync.example.com
   * @param {string} opts.code    24-word sync code
   * @param {string} opts.deviceId
   * @param {typeof fetch} [opts.fetch]
   */
  constructor({ server, code, deviceId, fetch: fetchImpl }) {
    if (!server) throw new Error('Set a sync server address first.')
    this.server = server.replace(/\/+$/, '')
    this.deviceId = deviceId
    this.fetch = fetchImpl || globalThis.fetch.bind(globalThis)
    Object.assign(this, deriveKeys(code))
  }

  url(path) {
    return `${this.server}/v1/chains/${this.chainId}${path}`
  }

  headers() {
    return { Authorization: `Bearer ${this.authToken}`, 'Content-Type': 'application/json' }
  }

  /** Upload records: [{ collection, id, updatedAt, deleted?, data }] */
  async push(records) {
    if (!records.length) return { seq: null }
    const body = {
      records: records.map((r) => ({
        collection: r.collection,
        id: r.id,
        blob: encryptRecord(this.encKey, r.collection, r.id, {
          id: r.id,
          updatedAt: r.updatedAt,
          deviceId: r.deviceId || this.deviceId,
          deleted: !!r.deleted,
          data: r.deleted ? null : r.data,
        }),
      })),
    }
    const res = await this.fetch(this.url('/records'), { method: 'POST', headers: this.headers(), body: JSON.stringify(body) })
    if (!res.ok) throw new Error(`Sync upload failed (${res.status}): ${await res.text()}`)
    return res.json()
  }

  /** Download everything newer than `since`. Returns { seq, records: [{ collection, ...record }] } */
  async pull(since = 0) {
    let cursor = since
    const out = []
    for (;;) {
      const res = await this.fetch(this.url(`/records?since=${encodeURIComponent(cursor)}`), { headers: this.headers() })
      if (!res.ok) throw new Error(`Sync download failed (${res.status}): ${await res.text()}`)
      const page = await res.json()
      for (const r of page.records) {
        try {
          out.push({ collection: r.collection, ...decryptRecord(this.encKey, r.collection, r.id, r.blob) })
        } catch {
          // A record we can't decrypt was not written with this code; skip it.
        }
      }
      cursor = page.seq
      if (!page.more) break
    }
    return { seq: cursor, records: out }
  }

  /** Remove every record of this chain from the server. */
  async wipe() {
    const res = await this.fetch(this.url(''), { method: 'DELETE', headers: this.headers() })
    if (!res.ok) throw new Error(`Could not delete sync data (${res.status}).`)
  }
}

/** Text to put in a QR code so a phone can join by scanning. */
export function syncQrPayload(code, server) {
  return `pixelsync:${encodeURIComponent(server || '')}#${normalizeSyncCode(code).replace(/ /g, '-')}`
}

export function parseSyncQr(text) {
  const m = String(text).match(/^pixelsync:([^#]*)#(.+)$/)
  if (!m) return null
  return { server: decodeURIComponent(m[1]), code: m[2].replace(/-/g, ' ') }
}

// ---------- one full sync round (shared by desktop and mobile) ----------

/** A secret kept elsewhere (Keychain, vault): the record only says it exists. */
export const isStripped = (r) => !!r && !r.deleted && !!r.data && r.data.stripped === true

/**
 * Download and merge everyone else's changes, then upload this device's.
 *
 * Downloading first means an old copy here never replaces a newer one on the
 * server. On the first round of a chain (cursor and lastPushedAt both 0) every
 * record the chain doesn't have yet is uploaded, whoever wrote it.
 *
 * Records whose secret lives elsewhere have data { stripped: true }. They are
 * never uploaded like that: `expand` supplies the real data, or the record
 * stays home and is listed in `failed`. Stripped records an older app put on
 * the server are ignored, and replaced with the real one if we have it.
 *
 * @param {object} opts
 * @param {SyncClient} opts.client
 * @param {object} opts.data         { [collection]: { [id]: record } }; updated in place, so writes made meanwhile are kept; the records themselves are never edited
 * @param {string} opts.deviceId
 * @param {number} opts.cursor       server seq we have seen
 * @param {number} opts.lastPushedAt local time of the last upload
 * @param {(collection: string, record: object) => boolean} [opts.skip] records never to upload
 * @param {(collection: string, record: object) => (object|null|Promise<object|null>)} [opts.expand] real data for a stripped record
 * @param {(collection: string, record: object) => boolean} [opts.force] records to upload again even if they aren't new
 * @returns {Promise<{ cursor: number, lastPushedAt: number, changed: string[], failed: string[] }>} failed: 'collection/id' that couldn't be read
 */
export async function syncOnce({ client, data, deviceId, cursor = 0, lastPushedAt = 0, skip = () => false, expand = async () => null, force = () => false }) {
  const startedAt = Date.now()
  const first = !cursor && !lastPushedAt
  const { seq, records } = await client.pull(cursor)

  const changed = []
  const onServer = new Map() // 'collection/id' -> pulled record
  const repair = new Set()
  for (const collection of COLLECTIONS) {
    const incoming = []
    for (const { collection: c, ...r } of records) {
      if (c !== collection) continue
      const mine = data[collection]?.[r.id]
      if (isStripped(r)) {
        if (mine && !mine.deleted && mine.updatedAt >= r.updatedAt) repair.add(`${c}/${r.id}`)
        continue
      }
      onServer.set(`${c}/${r.id}`, r)
      // Our own writes come back too; they only matter if this device lost them.
      if (r.deviceId !== deviceId || !mine) incoming.push(r)
    }
    if (!incoming.length) continue
    const { merged, changed: ids } = mergeRecords(data[collection], incoming)
    // The repaired version of a record that once arrived empty has the same time.
    for (const r of incoming) {
      if (!r.deleted && isStripped(merged[r.id]) && merged[r.id].updatedAt === r.updatedAt) {
        merged[r.id] = r
        ids.push(r.id)
      }
    }
    if (!ids.length) continue
    data[collection] = data[collection] || {}
    for (const id of ids) data[collection][id] = merged[id]
    changed.push(collection)
  }

  const wanted = (collection, r) => {
    const key = `${collection}/${r.id}`
    if (repair.has(key) || force(collection, r)) return true
    if (r.deviceId === deviceId && r.updatedAt > lastPushedAt) return true
    if (!first || collection === 'tabs') return false
    const theirs = onServer.get(key)
    return !theirs || newer(r, theirs)
  }
  const outgoing = []
  const failed = []
  for (const collection of COLLECTIONS) {
    for (const r of Object.values(data[collection] || {})) {
      if (!wanted(collection, r) || skip(collection, r)) continue
      if (!isStripped(r)) {
        outgoing.push({ collection, ...r })
        continue
      }
      let real = null
      try {
        real = await expand(collection, r)
      } catch {}
      if (real && !real.stripped) outgoing.push({ collection, ...r, data: real })
      else failed.push(`${collection}/${r.id}`)
    }
  }
  for (let i = 0; i < outgoing.length; i += 500) await client.push(outgoing.slice(i, i + 500))
  return { cursor: seq, lastPushedAt: startedAt, changed, failed }
}
export { createShareCode, deriveShareKeys, sharePayload, parseSharePayload, ShareClient, syncShare, shareCollection, SHARE_KINDS } from './sharing.js'
