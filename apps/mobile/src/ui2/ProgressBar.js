// Page loading bar: 34 blocks that fill up. It only redraws when another
// block fills, so it costs next to nothing.
import { memo } from 'react'
import { StyleSheet, View } from 'react-native'
import { C } from '../theme'

const BLOCKS = 34

const Blocks = memo(function Blocks({ on, tone }) {
  return Array.from({ length: BLOCKS }, (_, i) => <View key={i} style={[st.block, { backgroundColor: i >= on ? C.hover : i >= on - 3 ? C.tealHi : tone || C.teal }]} />)
})

/** progress 0..1. overlap: sit on the last 8dp of the address bar (default) so the page doesn't move. */
export default function ProgressBar({ progress = 0, active = true, overlap = true, tone, style }) {
  if (!active) return null
  const p = Math.max(0, Math.min(1, progress || 0))
  const on = Math.max(2, Math.round(p * BLOCKS))
  return (
    <View style={[st.bar, overlap && st.overlap, style]} pointerEvents="none" accessibilityRole="progressbar" accessibilityLabel="Loading page" accessibilityValue={{ min: 0, max: 100, now: Math.round(p * 100) }}>
      <Blocks on={on} tone={tone} />
    </View>
  )
}

const st = StyleSheet.create({
  bar: { height: 8, flexDirection: 'row', gap: 2, paddingVertical: 1, backgroundColor: C.outline, zIndex: 5 },
  overlap: { marginTop: -8 },
  block: { flex: 1 },
})
