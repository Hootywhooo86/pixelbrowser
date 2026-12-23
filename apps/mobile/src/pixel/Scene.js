// The living scene behind the new tab page and the "something went wrong"
// pages. Only the pictures for the current time of day are used. At most four
// loops run, all on the native driver and all moving in whole art pixels.
import { memo, useEffect, useRef, useState } from 'react'
import { Animated, AppState, Easing, StyleSheet, View } from 'react-native'
import PixelImage, { artUnit } from './PixelImage'
import { SCENE_SIZE, SPRITES } from './sprites'
import { useCanAnimate } from './motion'
import Mascot from '../Mascot'
import { RAMPS } from '../themes'

/** dawn 5-8, day 8-17, dusk 17-20, night otherwise. */
export const timeOfDay = (hour = new Date().getHours()) => (hour >= 5 && hour < 8 ? 'dawn' : hour >= 8 && hour < 17 ? 'day' : hour >= 17 && hour < 20 ? 'dusk' : 'night')

/** The current time of day, rechecked every few minutes and when the app comes back. */
export function useTimeOfDay() {
  const [time, setTime] = useState(timeOfDay)
  useEffect(() => {
    const check = () => setTime(timeOfDay())
    const timer = setInterval(check, 5 * 60000)
    const sub = AppState.addEventListener('change', check)
    return () => {
      clearInterval(timer)
      sub?.remove?.()
    }
  }, [])
  return time
}

// Hold each value, then jump: [a, b, c] over 0..1, so nothing lands between pixels.
function steps(value, list) {
  const n = list.length
  const inputRange = []
  const outputRange = []
  list.forEach((v, i) => {
    inputRange.push(i / n + (i ? 0.0001 : 0), (i + 1) / n)
    outputRange.push(v, v)
  })
  return value.interpolate({ inputRange, outputRange })
}

function useLoop(on, duration) {
  const value = useRef(new Animated.Value(0)).current
  useEffect(() => {
    if (!on) return
    const loop = Animated.loop(Animated.timing(value, { toValue: 1, duration, easing: Easing.linear, useNativeDriver: true, isInteraction: false }))
    loop.start()
    return () => {
      loop.stop()
      value.setValue(0)
    }
  }, [on, duration])
  return value
}

const Part = ({ name, unit, u, x, y }) => {
  const sprite = SPRITES[name]
  if (!sprite) return null
  return <PixelImage name={name} unit={unit} style={{ position: 'absolute', left: (x ?? sprite[2]) * u, top: (y ?? sprite[3]) * u }} />
}

/**
 * <Scene time="dusk" width={412} height={372} globe bitter="idle" />
 * Wider than the picture? It repeats, mirrored, so the edges always meet.
 * cut: art rows hidden at the top (for short screens). bitter: a Mascot state,
 * or null. animate: false stops every loop.
 */
export default memo(function Scene({ time = 'night', width, height, globe = true, bitter = 'idle', bigBitter = false, cut = 0, animate = true, unit = 2, style }) {
  const moving = useCanAnimate(animate)
  const u = artUnit(`scene/${time}-back`, unit)
  const w = SCENE_SIZE.w * u
  const left = Math.round(((width - w) / 2) / u) * u
  const copies = Math.max(0, Math.ceil(left / w))
  const bob = useLoop(moving && globe, 5200)
  const drift = useLoop(moving, 48000)
  const twinkle = useLoop(moving && time !== 'day', 2800)
  const shimmer = useLoop(moving, 2000)
  const cloud = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1].map((n) => n * u)
  const row = (content) => {
    const out = [<View key="0" style={[StyleSheet.absoluteFill, { left: 0 }]}>{content}</View>]
    for (let i = 1; i <= copies; i++) {
      for (const side of [-1, 1]) out.push(<View key={side * i} style={{ position: 'absolute', top: 0, left: side * i * w, width: w, height: SCENE_SIZE.h * u, transform: i % 2 ? [{ scaleX: -1 }] : [] }}>{content}</View>)
    }
    return out
  }
  return (
    <View style={[{ width, height, overflow: 'hidden' }, style]} pointerEvents="none" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      <View style={{ position: 'absolute', left, top: -cut * u, width: w, height: SCENE_SIZE.h * u }}>
        {row(<Part name={`scene/${time}-back`} unit={unit} u={u} />)}
        <Animated.View style={[st.layer, { opacity: steps(twinkle, [1, 0.35, 1, 0.7]) }]}>{row(<Part name={`scene/${time}-twinkle`} unit={unit} u={u} />)}</Animated.View>
        {globe ? (
          <Animated.View style={[st.layer, { transform: [{ translateY: steps(bob, [0, u, 2 * u, u]) }] }]}>
            <Part name="scene/globe" unit={unit} u={u} x={SCENE_SIZE.globeX} y={SCENE_SIZE.globeY} />
          </Animated.View>
        ) : null}
        <Animated.View style={[st.layer, { transform: [{ translateX: steps(drift, cloud) }] }]}>
          <Part name={`scene/${time}-drift`} unit={unit} u={u} />
        </Animated.View>
        {row(<Part name={`scene/${time}-front`} unit={unit} u={u} />)}
        <Animated.View style={[st.layer, { opacity: steps(shimmer, [1, 0.3]) }]}>{row(<Part name={`scene/${time}-shimmer`} unit={unit} u={u} />)}</Animated.View>
        {bitter && !bigBitter ? <PixelBitter state={bitter} u={u} animate={animate} unit={unit} /> : null}
      </View>
      {bitter && bigBitter ? <Mascot state={bitter} size={128} style={{ position: 'absolute', left: Math.round((width - 64 * u) / 2 / u) * u, top: (186 - 64 - 17 - cut) * u - 26 * u }} /> : null}
    </View>
  )
})

// Bitter by the lake, at the scene's own pixel size.
const PixelBitter = memo(function PixelBitter({ state, u, unit, animate }) {
  const [blink, setBlink] = useState(false)
  const moving = useCanAnimate(animate && state === 'idle')
  useEffect(() => {
    setBlink(false)
    if (!moving) return
    let t
    const tick = (closed) => {
      t = setTimeout(() => {
        setBlink(!closed)
        tick(!closed)
      }, closed ? 160 : 3400)
    }
    tick(false)
    return () => clearTimeout(t)
  }, [moving])
  return <PixelImage name={`b32/${blink ? 'blink' : state}`} unit={unit} style={{ position: 'absolute', left: SCENE_SIZE.bitterX * u, top: SCENE_SIZE.bitterY * u }} />
})

/** The sky colour at the very top, for the status bar area. */
export const SKY = { dawn: RAMPS.night[4], day: RAMPS.sky[2], dusk: RAMPS.night[2], night: RAMPS.night[0] }

const st = StyleSheet.create({ layer: { position: 'absolute', left: 0, top: 0, right: 0, bottom: 0 } })
