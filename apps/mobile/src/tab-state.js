// Tabs keep their place: Android saves each normal tab's Back/Forward history
// and scroll in a small file (BitTabs in modules/bit-shields), and puts it back
// when the tab wakes up, after a crash, or when the app starts again. The file
// is found by the tab's key. Private tabs have no key, so nothing is kept.

import { Platform } from 'react-native'
import * as Crypto from 'expo-crypto'
import { requireOptionalNativeModule } from 'expo'

const native = Platform.OS === 'android' ? requireOptionalNativeModule('BitShields') : null

export const newTabKey = () => Crypto.randomUUID().replace(/-/g, '')
export const isTabKey = (k) => typeof k === 'string' && /^[a-z0-9]{8,40}$/.test(k)

/** The web view's nativeID: tells Android which tab it is. */
export const tabName = (t) => `bit-tab:${t.id}:${t.private ? '' : t.key || ''}`

const quietly = (fn) => {
  try {
    return fn()
  } catch {}
}

/** This tab is gone for good. */
export const forgetTabState = (key) => key && quietly(() => native?.forgetTab?.(key))

/** App start: delete what belongs to tabs that aren't open any more. */
export const keepTabStates = (keys) => quietly(() => native?.keepTabs?.(keys.filter(isTabKey)))

const listeners = new Set()

/** fn() runs when history was cleared: open tabs can't go Back any more. */
export function onTabStatesCleared(fn) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

/** History was cleared, all or part: saved tab histories go too. */
export async function clearTabStates() {
  for (const fn of listeners) fn()
  try {
    return (await native?.clearTabs?.()) !== false
  } catch {
    return false
  }
}
