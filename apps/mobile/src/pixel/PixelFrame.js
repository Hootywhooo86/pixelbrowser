// Chunky pixel frames drawn with plain Views: a dark outline with stepped
// corners, a light edge top and left, a dark edge bottom and right, and a
// one-pixel drop shadow. Nothing is blurred or scaled, so it's crisp on
// every screen, and it needs no image files.
import { memo } from 'react'
import { PixelRatio, StyleSheet, View } from 'react-native'
import { C, isDungeon } from '../theme'
import { RAMPS } from '../themes'

/** One frame pixel: 2dp, rounded to whole device pixels. */
export const U = Math.max(1, Math.round(2 * PixelRatio.get())) / PixelRatio.get()

// [light edge, face, dark edge, outline, drop shadow?]
const looks = () => {
  const A = RAMPS.amber
  return {
    // The Dungeon's panels are lit like a game's: cyan from above, pink from below.
    panel: isDungeon() ? [C.teal, C.panel, '#a8408c', C.outline, true] : [C.edge, C.panel, C.panelLo, C.outline, true],
    card: [C.panelHi, C.panel, C.panelLo, C.outline, true],
    cardActive: [C.tealHi, C.tealMid, C.tealDark, C.tealOutline, true],
    button: [C.raisedHi, C.raised, C.raisedLo, C.outline, true],
    press: [C.raisedLo, C.hover, C.raised, C.outline, false],
    input: [C.outline, C.bg, C.edge, C.outline, false],
    focus: [C.teal, C.bg, C.teal, C.tealOutline, false],
    primary: [C.tealHi, C.teal, C.tealDark, C.tealOutline, true],
    amber: [A[5], A[3], A[2], A[0], true],
    danger: [C.dangerHi, C.danger, C.dangerLo, C.dangerOutline, true],
    private: [C.violetHi, C.violet, C.violetLo, C.violetOutline, true],
  }
}
let cache = null
const lookOf = (variant) => (cache || (cache = looks()))[variant] || cache.panel

/** Text colour that reads on a frame's face. */
export const inkOn = (variant) =>
  ({ primary: C.onTeal, cardActive: C.onTeal, private: C.onViolet, danger: C.onDanger, amber: RAMPS.night[0] })[variant] || C.ink

const Layers = memo(function Layers({ variant, pressed, color }) {
  const [hi, face0, lo, line, drop] = lookOf(variant)
  const face = color || face0
  const b = drop ? U : 0
  const top = pressed ? lo : hi
  const bottom = pressed ? hi : lo
  const dot = (pos) => <View style={[st.dot, { backgroundColor: hi }, pos]} />
  const flat = variant === 'input' || variant === 'focus' || variant === 'press'
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      {drop && !pressed ? <View style={[st.fill, { left: 2 * U, right: 2 * U, top: 4 * U, backgroundColor: C.outline }]} /> : null}
      <View style={[st.fill, { top: 2 * U, bottom: b + 2 * U, backgroundColor: line }]} />
      <View style={[st.fill, { left: 2 * U, right: 2 * U, bottom: b, backgroundColor: line }]} />
      <View style={[st.fill, { left: U, right: U, top: U, bottom: b + U, backgroundColor: line }]} />
      <View style={[st.fill, { left: 2 * U, right: 2 * U, top: U, bottom: b + U, backgroundColor: face, borderTopWidth: U, borderBottomWidth: U, borderTopColor: top, borderBottomColor: bottom }]} />
      <View style={[st.fill, { left: U, right: U, top: 2 * U, bottom: b + 2 * U, backgroundColor: face, borderLeftWidth: U, borderRightWidth: U, borderLeftColor: top, borderRightColor: bottom }]} />
      {flat || pressed ? null : (
        <>
          {dot({ left: 2 * U, top: 2 * U })}
          {dot({ right: 2 * U, top: 2 * U })}
          {dot({ left: 2 * U, bottom: b + 2 * U })}
          {dot({ right: 2 * U, bottom: b + 2 * U })}
        </>
      )}
    </View>
  )
})

/**
 * <PixelFrame variant="panel">…</PixelFrame>
 * variant: panel | card | cardActive | button | press | input | focus |
 *          primary | private | danger | amber
 * pressed: draws it pushed in (one pixel lower, shadow gone).
 * color: another face colour. Children sit on top; give padding in `style`.
 */
export default function PixelFrame({ variant = 'panel', pressed = false, color, style, children, ...rest }) {
  return (
    <View {...rest} style={[style, pressed && { transform: [{ translateY: U }] }]}>
      <Layers variant={variant} pressed={pressed} color={color} />
      {children}
    </View>
  )
}

const st = StyleSheet.create({
  fill: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 },
  dot: { position: 'absolute', width: U, height: U },
})
