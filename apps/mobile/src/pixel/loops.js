// Endless loops for the scene, all on the native driver.
import { useEffect, useRef } from 'react'
import { Animated, Easing } from 'react-native'

/** Hold each value, then jump: [a, b, c] over 0..1, so nothing lands between pixels. */
export function steps(value, list) {
  const n = list.length
  const inputRange = []
  const outputRange = []
  list.forEach((v, i) => {
    inputRange.push(i / n + (i ? 0.0001 : 0), (i + 1) / n)
    outputRange.push(v, v)
  })
  return value.interpolate({ inputRange, outputRange })
}

/** A value that goes from 0 to 1 over and over while `on`. whole: jump through that many even steps instead of gliding. */
export function useLoop(on, duration, whole = 1) {
  const value = useRef(new Animated.Value(0)).current
  useEffect(() => {
    if (!on) return
    const easing = whole > 1 ? (t) => (t >= 1 ? 1 : Math.floor(t * whole) / whole) : Easing.linear
    const loop = Animated.loop(Animated.timing(value, { toValue: 1, duration, easing, useNativeDriver: true, isInteraction: false }))
    loop.start()
    return () => {
      loop.stop()
      value.setValue(0)
    }
  }, [on, duration, whole])
  return value
}
