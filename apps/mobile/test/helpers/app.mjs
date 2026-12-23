// Run the phone app's own files under Node with stand-ins for the phone.
import { register } from 'node:module'

register('./app-loader.mjs', import.meta.url)

// The app's long timers (sync every 2 minutes, retry in 15 seconds) shouldn't keep the tests running.
for (const name of ['setTimeout', 'setInterval']) {
  const real = globalThis[name]
  globalThis[name] = (fn, ms, ...rest) => {
    const t = real(fn, ms, ...rest)
    return ms >= 10000 ? t.unref() : t
  }
}

export const native = (globalThis.native = { modules: {}, files: new Map(), starts: 0 })

/** Fresh phone: empty storage. fail(op, key) may return an Error to throw. */
export function resetPhone() {
  const rows = new Map()
  const secrets = new Map()
  const phone = { rows, secrets, fail: null, failSecure: null, writes: [] }
  const check = (op, key) => {
    const e = phone.fail?.(op, key)
    if (e) throw e
  }
  native.storage = {
    async getItem(k) {
      check('get', k)
      const v = rows.get(k)
      // Android: a row over 2 MB can't be read.
      if (v && Buffer.byteLength(v) > 2 * 1024 * 1024) throw new Error('Row too big to fit into CursorWindow')
      return v ?? null
    },
    async setItem(k, v) {
      check('set', k)
      phone.writes.push(k)
      rows.set(k, v)
    },
    async multiSet(list) {
      for (const [k] of list) check('set', k)
      for (const [k, v] of list) phone.writes.push(k), rows.set(k, v)
    },
    async removeItem(k) {
      rows.delete(k)
    },
    async multiRemove(list) {
      for (const k of list) check('remove', k)
      for (const k of list) rows.delete(k)
    },
    async getAllKeys() {
      check('keys', '')
      return [...rows.keys()]
    },
  }
  const secureCheck = (op, k) => {
    const e = phone.failSecure?.(op, k)
    if (e) throw e
  }
  native.secure = {
    get: async (k) => (secureCheck('get', k), secrets.get(k) ?? null),
    set: async (k, v) => (secureCheck('set', k), void secrets.set(k, v)),
    del: async (k) => void secrets.delete(k),
  }
  native.files = new Map()
  native.modules = {}
  native.fetch = async () => ({ status: 200, headers: { get: () => null } })
  native.react = miniReact()
  return phone
}

/** "Start the app": load src files as if for the first time. start('store', 'sync') -> { store, sync } */
export async function start(...names) {
  const fresh = `fresh=${++native.starts}`
  const out = {}
  for (const name of names) out[name.replace(/-(\w)/g, (_, c) => c.toUpperCase())] = await import(`../../src/${name}.js?${fresh}`)
  return out
}

/** Just enough React for one hook-using function at a time, following useSyncExternalStore's rules. */
export function miniReact() {
  const api = {
    /** Mount fn as a component. -> { value, renders, unmount } */
    mount(fn) {
      const cells = []
      const c = { value: undefined, renders: 0 }
      const unsubs = []
      const render = () => {
        if (++c.renders > 200) throw new Error('Too many re-renders')
        let i = 0
        api.current = { cell: (init) => (cells[i] ? cells[i++] : (cells[i++] = init())), rerender: render }
        c.value = fn()
        for (const s of cells) {
          if (!s.subscribe) continue
          if (!s.on) {
            s.on = true
            unsubs.push(s.subscribe(() => !Object.is(s.get(), s.snap) && render()))
          }
          // React checks once more after committing.
          if (!Object.is(s.get(), s.snap)) return render()
        }
      }
      render()
      c.unmount = () => unsubs.forEach((u) => u())
      return c
    },
    useRef: (v) => api.current.cell(() => ({ current: v })),
    useState: (v) => {
      const s = api.current.cell(() => ({ v: typeof v === 'function' ? v() : v }))
      return [s.v, (x) => (s.v = x)]
    },
    useEffect() {},
    useSyncExternalStore(subscribe, get) {
      const s = api.current.cell(() => ({ subscribe }))
      const snap = get()
      // The same check as React's "getSnapshot should be cached" warning.
      if (!Object.is(snap, get())) throw new Error('getSnapshot must be cached')
      Object.assign(s, { get, snap })
      return snap
    },
  }
  return api
}
