// The parts of Bitter's world that are laid over the scene: the season, the
// things you've unlocked, and the weather. All pictures share the scene's
// pixel size `u` and are made of plain images; nothing here re-renders while
// it moves, and one loop at most drives the weather.
import { memo } from 'react'
import { Animated, Image, StyleSheet, View } from 'react-native'
import { artScale } from './PixelImage'
import { WORLD_SPRITES } from './world-sprites'
import { CELLS } from './world-cells'
import { steps, useLoop } from './loops'

const fill = StyleSheet.absoluteFill

/** One world picture at its own place, or at x, y. Pass tint for the one-colour weather. */
export function WorldImage({ name, unit, u, x, y, tint, style }) {
  const sprite = WORLD_SPRITES[name]
  if (!sprite) return null
  const [w, h, sx, sy, files] = sprite
  return <Image source={files[artScale(files, unit)]} fadeDuration={0} resizeMode="stretch" accessibilityIgnoresInvertColors style={[{ position: 'absolute', left: (x ?? sx) * u, top: (y ?? sy) * u, width: w * u, height: h * u }, tint && { tintColor: tint }, style]} />
}

/** One thing cut out of the shared picture. rows: show only that many rows from the top. */
export function Cell({ time = 'day', cell, unit, u, x = 0, y = 0, rows, tint, style }) {
  const at = CELLS[cell]
  if (!at) return null
  const [cx, cy, w, h] = at
  return (
    <View style={[{ position: 'absolute', left: x * u, top: y * u, width: w * u, height: Math.min(h, rows ?? h) * u, overflow: 'hidden' }, style]}>
      <WorldImage name={`world/items-${time}`} unit={unit} u={u} x={-cx} y={-cy} tint={tint} />
    </View>
  )
}

/** The picture of a thing in this season. */
export const cellFor = (cell, season) => (CELLS[`${cell}~${season}`] ? `${cell}~${season}` : cell)

/** Top left corner of a cell standing at [middle, foot]. */
export function placeOf(cell, [mx, foot]) {
  const [, , w, h] = CELLS[cell]
  return [Math.round(mx - w / 2), foot - h]
}

const Thing = ({ item, time, season, unit, u }) =>
  item.at.map((at, i) => {
    const cell = cellFor(item.cell, season)
    const [x, y] = placeOf(cell, at)
    return (
      <View key={i} style={fill}>
        <Cell time={time} cell={cell} unit={unit} u={u} x={x} y={y} />
        {season === 'winter' ? <Cell time={time} cell={`${item.cell}~snow`} unit={unit} u={u} x={x} y={y} /> : null}
        {item.badges ? <Cell time={time} cell="flags" unit={unit} u={u} x={x - 4} y={y + 3} rows={item.badges * 3} /> : null}
      </View>
    )
  })

const SAILS = [1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0]

/** Everything unlocked. `beat` is the scene's slow loop (0 to 1), shared with the globe. */
export const Things = memo(function Things({ items, time, season, unit, u, beat }) {
  const up = (list) => ({ transform: [{ translateY: steps(beat, list.map((n) => n * u)) }] })
  return items.map((item) => {
    const thing = <Thing key={item.id} item={item} time={time} season={season} unit={unit} u={u} />
    if (item.move === 'float') return <Animated.View key={item.id} style={[fill, up([0, -1, -2, -2, -1, 0])]}>{thing}</Animated.View>
    if (item.move === 'bob') return <Animated.View key={item.id} style={[fill, up([0, 1, 0, 1])]}>{thing}</Animated.View>
    if (item.move === 'spin') {
      const [x, y] = placeOf(item.cell, item.at[0])
      const sails = { x: x + Math.floor(CELLS[item.cell][2] / 2) - 17, y: y + 6 - 16 }
      return (
        <View key={item.id} style={fill}>
          {thing}
          <Animated.View style={[fill, { opacity: steps(beat, SAILS) }]}><Cell time={time} cell="blades1" unit={unit} u={u} {...sails} /></Animated.View>
          <Animated.View style={[fill, { opacity: steps(beat, SAILS.map((n) => 1 - n)) }]}><Cell time={time} cell="blades2" unit={unit} u={u} {...sails} /></Animated.View>
        </View>
      )
    }
    return thing
  })
})

// ---------- weather ----------

const RAIN = { dawn: '#d9b8e0', day: '#e6f5ff', dusk: '#b89ae0', night: '#6f86c8' }
const FLAKE = { dawn: '#ffe9e2', day: '#ffffff', dusk: '#f3d3de', night: '#c3d3f2' }
const MIST = { dawn: '#e6b0c0', day: '#eaf6ff', dusk: '#a5749f', night: '#40447f' }
/** Grey light over the sky while it rains, snows or is foggy: [colour, strength]. */
export const VEIL = { dawn: ['#6a5a8c', 0.42], day: ['#6f8fb4', 0.55], dusk: ['#3a2f62', 0.42], night: ['#12142e', 0.45] }
export const isGrey = (weather) => weather === 'rain' || weather === 'snow' || weather === 'fog'

// Copies of one tile that together stay seamless while they move one tile on.
function Tiles({ name, unit, u, w, h, shift = 0, across, down, tint }) {
  const [tw, th] = WORLD_SPRITES[name]
  const rows = Math.ceil((h + down) / th)
  const out = []
  // Each row of tiles sits `shift` further left than the one above, so a
  // slanted fall lines up with itself.
  for (let r = 0; r < rows; r++) for (let x = -((r * shift) % tw); x < w + across; x += tw) out.push(<WorldImage key={`${r}.${x}`} name={name} unit={unit} u={u} x={x} y={r * th - down} tint={tint} />)
  return out
}

// Falls `down` and drifts `across` art pixels a loop, whole pixels at a time.
const fall = (v, u, across, down) => ({ transform: [{ translateX: steps(v, Array.from({ length: across }, (_, i) => -i * u)) }, { translateY: v.interpolate({ inputRange: [0, 1], outputRange: [0, down * u] }) }] })

const LOOP = { rain: [1000, 31], snow: [9000, 186], wind: [6500, 64], fog: [83200, 1], fireflies: [5600, 1], aurora: [15000, 1] }

/**
 * Weather that falls in front of the scene. w and h: the area to cover, in art
 * pixels, from the scene's top left corner; x is where the area starts.
 */
export const Weather = memo(function Weather({ kind, season, time, unit, u, x = 0, w, h, moving }) {
  const [ms, whole] = LOOP[kind] || [1000, 1]
  const v = useLoop(moving, ms, whole)
  const base = { unit, u, w, h }
  let body = null
  if (kind === 'rain') body = <Animated.View style={[fill, { opacity: time === 'night' ? 0.7 : 0.6 }, fall(v, u, 32, 93)]}><Tiles name="world/rain" {...base} shift={32} across={32} down={93} tint={RAIN[time]} /></Animated.View>
  if (kind === 'snow')
    body = (
      <>
        <Animated.View style={[fill, { opacity: 0.65 }, fall(v, u, 16, 62)]}><Tiles name="world/snow1" {...base} shift={16} across={16} down={62} tint={FLAKE[time]} /></Animated.View>
        <Animated.View style={[fill, { opacity: 0.95 }, fall(v, u, 24, 93)]}><Tiles name="world/snow2" {...base} shift={24} across={24} down={93} tint={FLAKE[time]} /></Animated.View>
      </>
    )
  if (kind === 'wind') {
    const own = `world/wind-${season}-${time}`
    const name = WORLD_SPRITES[own] ? own : 'world/wind-summer'
    const plain = name === 'world/wind-summer'
    body = <Animated.View style={[fill, { opacity: plain ? 0.8 : 1 }, fall(v, u, 160, 64)]}><Tiles name={name} {...base} across={160} down={64} tint={plain ? FLAKE[time] : undefined} /></Animated.View>
  }
  if (kind === 'fog') {
    const [tw] = WORLD_SPRITES['world/fog']
    const cols = Math.ceil(w / tw) + 1
    body = (
      <Animated.View style={[fill, { opacity: 0.6, transform: [{ translateX: steps(v, Array.from({ length: tw }, (_, i) => -i * u)) }] }]}>
        {Array.from({ length: cols }, (_, i) => <WorldImage key={i} name="world/fog" unit={unit} u={u} x={i * tw} y={92} tint={MIST[time]} />)}
      </Animated.View>
    )
  }
  if (kind === 'fireflies') {
    const row = (name) => Array.from({ length: Math.ceil(w / 208) }, (_, i) => <WorldImage key={i} name={name} unit={unit} u={u} x={i * 208} y={102} />)
    body = (
      <>
        <Animated.View style={[fill, { opacity: steps(v, [1, 1, 0.5, 0.15, 0.15, 0.5]) }]}>{row('world/fireflies1')}</Animated.View>
        <Animated.View style={[fill, { opacity: steps(v, [0.3, 0.15, 0.5, 1, 1, 0.5]) }]}>{row('world/fireflies2')}</Animated.View>
      </>
    )
  }
  return body ? <View style={{ position: 'absolute', left: x * u, top: 0, width: w * u, height: h * u, overflow: 'hidden' }}>{body}</View> : null
})

const CURTAIN = [0, 1, 2, 3, 4, 5, 4, 3, 2, 1]
/** Northern lights: goes behind the globe and the mountains. row() repeats it on wide screens. */
export const Aurora = memo(function Aurora({ unit, u, row, moving }) {
  const v = useLoop(moving, LOOP.aurora[0])
  return <Animated.View style={[fill, { opacity: steps(v, [0.6, 0.7, 0.8, 0.9, 1, 1, 0.9, 0.8, 0.7, 0.6]), transform: [{ translateX: steps(v, CURTAIN.map((n) => n * u)) }] }]}>{row(<WorldImage name="world/aurora" unit={unit} u={u} y={14} />)}</Animated.View>
})
