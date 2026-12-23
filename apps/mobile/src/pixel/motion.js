// Should things move? No when the phone asks for less motion, when the app's
// own reduceMotion setting is on, or while the app is in the background.
import { useEffect, useState } from 'react'
import { AccessibilityInfo, AppState, Keyboard } from 'react-native'
import { useStore } from '../store'

let system = false
let started = false
const listeners = new Set()
function start() {
  if (started) return
  started = true
  const set = (v) => {
    system = !!v
    for (const l of listeners) l(system)
  }
  AccessibilityInfo.isReduceMotionEnabled?.().then(set).catch(() => {})
  AccessibilityInfo.addEventListener?.('reduceMotionChanged', set)
}

/** True when the user wants less motion. */
export function useReducedMotion() {
  const own = useStore((s) => !!s?.reduceMotion)
  const [sys, setSys] = useState(system)
  useEffect(() => {
    start()
    listeners.add(setSys)
    setSys(system)
    return () => listeners.delete(setSys)
  }, [])
  return own || sys
}

/** True when decorative loops may run: motion allowed, app in front, keyboard closed. */
export function useCanAnimate(on = true) {
  const reduced = useReducedMotion()
  const [front, setFront] = useState(AppState.currentState !== 'background')
  const [keyboard, setKeyboard] = useState(false)
  useEffect(() => {
    const subs = [
      AppState.addEventListener('change', (s) => setFront(s === 'active')),
      Keyboard.addListener('keyboardDidShow', () => setKeyboard(true)),
      Keyboard.addListener('keyboardDidHide', () => setKeyboard(false)),
    ]
    return () => subs.forEach((s) => s?.remove?.())
  }, [])
  return on && !reduced && front && !keyboard
}
