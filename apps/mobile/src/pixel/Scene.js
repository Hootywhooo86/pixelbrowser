// The living scene behind the new tab page and the "something went wrong"
// pages. Only the pictures for the current time of day are used. At most five
// loops run (one of them the weather), all on the native driver and all moving
// in whole art pixels.
import { memo, useEffect, useState } from 'react'
import { Animated, StyleSheet, View } from 'react-native'
import PixelImage, { artUnit } from './PixelImage'
import { SCENE_SIZE, SPRITES } from './sprites'
import { DUNGEON_SPRITES } from './dungeon-sprites'
import { isDungeon } from '../theme'
import { useCanAnimate } from './motion'
import { steps, useLoop } from './loops'
import { Aurora, Things, VEIL, Weather, WorldImage, isGrey } from './WorldParts'
import { timeOfDay } from '../world-core'
import Mascot from '../Mascot'
import { RAMPS } from '../themes'

export { timeOfDay }

const PLAIN = {}

const Part = ({ name, unit, u, x, y }) => {
  const sprite = SPRITES[name] || DUNGEON_SPRITES[name]
  if (!sprite) return null
  return <PixelImage name={name} unit={unit} style={{ position: 'absolute', left: (x ?? sprite[2]) * u, top: (y ?? sprite[3]) * u }} />
}

/**
 * <Scene time="dusk" width={412} height={372} globe bitter="idle" />
 * Wider than the picture? It repeats, mirrored, so the edges always meet.
 * cut: art rows hidden at the top (for short screens). bitter: a Mascot state,
 * or null. animate: false stops every loop.
 * world: { season, weather, items } from world-core's worldFor(); without it
 * this is the plain summer lake.
 */
export default function Scene(props) {
  return isDungeon() ? <Hall {...props} /> : <Lake {...props} />
}

const Lake = memo(function Lake({ time = 'night', width, height, globe = true, bitter = 'idle', bigBitter = false, cut = 0, animate = true, unit = 2, world, style }) {
  const moving = useCanAnimate(animate)
  const u = artUnit(`scene/${time}-back`, unit)
  const w = SCENE_SIZE.w * u
  const left = Math.round(((width - w) / 2) / u) * u
  const copies = Math.max(0, Math.ceil(left / w))
  const { season = 'summer', weather = 'clear', items } = world || PLAIN
  const grey = isGrey(weather)
  const bob = useLoop(moving && (globe || !!items?.length), 5200)
  const drift = useLoop(moving && !grey, 48000)
  const twinkle = useLoop(moving && time !== 'day' && !grey, 2800)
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
        {grey ? (
          <View style={{ position: 'absolute', left: -left, top: 0, width, height: 130 * u, backgroundColor: VEIL[time][0], opacity: VEIL[time][1] }} />
        ) : (
          <Animated.View style={[st.layer, { opacity: steps(twinkle, [1, 0.35, 1, 0.7]) }]}>{row(<Part name={`scene/${time}-twinkle`} unit={unit} u={u} />)}</Animated.View>
        )}
        {weather === 'aurora' ? <Aurora unit={unit} u={u} row={row} moving={moving} /> : null}
        {globe ? (
          <Animated.View style={[st.layer, { transform: [{ translateY: steps(bob, [0, u, 2 * u, u]) }] }]}>
            <Part name="scene/globe" unit={unit} u={u} x={SCENE_SIZE.globeX} y={SCENE_SIZE.globeY} />
          </Animated.View>
        ) : null}
        <Animated.View style={[st.layer, { transform: [{ translateX: steps(drift, cloud) }] }]}>
          <Part name={`scene/${time}-drift`} unit={unit} u={u} />
        </Animated.View>
        {row(<Part name={`scene/${time}-front`} unit={unit} u={u} />)}
        {season !== 'summer' ? row(<WorldImage name={`world/${time}-${season}`} unit={unit} u={u} />) : null}
        {items?.length ? <Things items={items} time={time} season={season} unit={unit} u={u} beat={bob} /> : null}
        <Animated.View style={[st.layer, { opacity: steps(shimmer, [1, 0.3]) }]}>{row(<Part name={`scene/${time}-shimmer`} unit={unit} u={u} />)}</Animated.View>
        {weather !== 'clear' && weather !== 'aurora' ? <Weather kind={weather} season={season} time={time} unit={unit} u={u} x={-Math.max(0, Math.round(left / u))} w={Math.ceil(Math.max(w, width) / u)} h={SCENE_SIZE.h} moving={moving} /> : null}
        {bitter && !bigBitter ? <PixelBitter state={bitter} u={u} animate={animate} unit={unit} /> : null}
      </View>
      {bitter && bigBitter ? <Mascot state={bitter} size={128} style={{ position: 'absolute', left: Math.round((width - 64 * u) / 2 / u) * u, top: (186 - 64 - 17 - cut) * u - 26 * u }} /> : null}
    </View>
  )
})

// The Dungeon look: a torch-lit hall with the globe as its portal. It's
// underground, so there's no time of day or weather.
const Hall = memo(function Hall({ width, height, globe = true, bitter = 'idle', bigBitter = false, cut = 0, animate = true, unit = 2, world, style }) {
  const moving = useCanAnimate(animate)
  const u = artUnit('dungeon/back', unit)
  const w = SCENE_SIZE.w * u
  const left = Math.round(((width - w) / 2) / u) * u
  const copies = Math.max(0, Math.ceil(left / w))
  const bob = useLoop(moving, 5200)
  const flicker = useLoop(moving, 420)
  const pulse = useLoop(moving, 3600)
  const part = (name) => <Part name={`dungeon/${name}`} unit={unit} u={u} />
  const row = (content) =>
    Array.from({ length: copies * 2 + 1 }, (_, i) => i - copies).map((n) => (
      <View key={n} style={{ position: 'absolute', top: 0, left: n * w, width: w, height: SCENE_SIZE.h * u, transform: n % 2 ? [{ scaleX: -1 }] : [] }}>{content}</View>
    ))
  return (
    <View style={[{ width, height, overflow: 'hidden' }, style]} pointerEvents="none" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      <View style={{ position: 'absolute', left, top: -cut * u, width: w, height: SCENE_SIZE.h * u }}>
        {row(part('back'))}
        <Animated.View style={[st.layer, { opacity: steps(pulse, [1, 0.75, 0.5, 0.75]) }]}>{row(part('neon'))}</Animated.View>
        <Animated.View style={[st.layer, { opacity: steps(flicker, [1, 0]) }]}>{row(part('flame1'))}</Animated.View>
        <Animated.View style={[st.layer, { opacity: steps(flicker, [0, 1]) }]}>{row(part('flame2'))}</Animated.View>
        {globe ? (
          <Animated.View style={[st.layer, { transform: [{ translateY: steps(bob, [0, u, 2 * u, u]) }] }]}>
            <Part name="scene/globe" unit={unit} u={u} x={SCENE_SIZE.globeX} y={SCENE_SIZE.globeY} />
          </Animated.View>
        ) : null}
        <Animated.View style={[st.layer, { transform: [{ translateY: steps(bob, [2 * u, u, 0, u]) }] }]}>{part('drone')}</Animated.View>
        {(world?.dungeon || []).map((i) => <Part key={i.id} name={`dungeon/${i.id}`} unit={unit} u={u} />)}
        <Animated.View style={[st.layer, { opacity: steps(pulse, [0.4, 1, 0.7, 0.2]) }]}>{part('motes')}</Animated.View>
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
  return <PixelImage name={`${isDungeon() ? 'dungeon/b32-' : 'b32/'}${blink ? 'blink' : state}`} unit={unit} style={{ position: 'absolute', left: SCENE_SIZE.bitterX * u, top: SCENE_SIZE.bitterY * u }} />
})

/** The sky colour at the very top, for the status bar area. */
export const SKY = { dawn: RAMPS.night[4], day: RAMPS.sky[2], dusk: RAMPS.night[2], night: RAMPS.night[0] }

const st = StyleSheet.create({ layer: { position: 'absolute', left: 0, top: 0, right: 0, bottom: 0 } })
