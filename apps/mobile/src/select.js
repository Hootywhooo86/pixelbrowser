// Store hooks for screens that show whole lists or groups of settings.
// The store changes objects in place, so "did this object change?" can't be
// answered by comparing references. These compare the contents instead, and
// re-render only when what they return really changed.
import { useStore, getState, liveRecords } from './store'

const recordsKey = (s, collection) => {
  let n = 0
  let sum = 0
  for (const r of Object.values(s?.records?.[collection] || {})) {
    n += r.deleted ? 0 : 1
    sum += r.updatedAt || 0
  }
  return `${n}:${sum}`
}

/** Live records of a synced collection ('bookmarks', 'tabs', 'history'…). */
export function useRecords(collection) {
  useStore((s) => recordsKey(s, collection))
  return liveRecords(collection)
}

/** One part of the state that holds an object or a list, e.g. useSlice('shields'). */
export function useSlice(key) {
  useStore((s) => JSON.stringify(s?.[key]) || '')
  return getState()?.[key]
}

/** Every setting (not the synced records), for the Settings pages. */
export function useSettings() {
  useStore((s) => JSON.stringify(s, (k, v) => (k === 'records' ? undefined : v)))
  return getState()
}
