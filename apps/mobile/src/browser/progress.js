// How far each tab's page has loaded. Kept outside React state so a page
// loading redraws only the thin bar, not the whole browser.
import { useSyncExternalStore } from 'react'

const progress = new Map()
const listeners = new Set()

export function setProgress(tabId, value) {
  const v = value == null ? undefined : Math.round(value * 20) / 20
  if (progress.get(tabId) === v) return
  if (v === undefined) progress.delete(tabId)
  else progress.set(tabId, v)
  for (const l of listeners) l()
}

export const useProgress = (tabId) =>
  useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => progress.get(tabId) || 0
  )
