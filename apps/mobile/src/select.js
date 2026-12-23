// Store hooks for screens that show whole lists or groups of settings.
// The store replaces whatever changed, so comparing references is enough.
import { useMemo } from 'react'
import { useStore, liveRecords } from './store'

/** Live records of a synced collection ('bookmarks', 'tabs', 'history'…). */
export function useRecords(collection) {
  const all = useStore((s) => s?.records?.[collection])
  return useMemo(() => liveRecords(collection), [all, collection])
}

/** One part of the state that holds an object or a list, e.g. useSlice('shields'). */
export const useSlice = (key) => useStore((s) => s?.[key])

/** Every setting, for the Settings pages. */
export const useSettings = () => useStore()
