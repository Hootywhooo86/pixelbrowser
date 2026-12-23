// One offer bar for everything: fill a password, track a package, install an
// update. Show one at a time.
import { StyleSheet, Text, View } from 'react-native'
import { U } from '../pixel/PixelFrame'
import PixelIcon from '../PixelIcon'
import { IconButton, PButton, PProgress } from '../ui'
import { C, sys } from '../theme'

/** tone: teal | amber | rose | violet. text may hold names from sites, so it's in the system font. progress: 0..1 or undefined. */
export default function Banner({ icon = 'info', tone = 'teal', text, sub, action, onAction, onClose, progress, style }) {
  const color = { amber: C.orange, rose: C.pink, violet: C.purple }[tone] || C.teal
  const busy = progress != null
  return (
    <View style={[st.bar, { borderBottomColor: color }, style]} accessibilityLiveRegion="polite">
      <View style={st.row}>
        <PixelIcon name={icon} size={32} />
        <View style={{ flex: 1 }}>
          <Text style={st.text} numberOfLines={2}>{text}</Text>
          {sub ? <Text style={st.sub} numberOfLines={1}>{sub}</Text> : null}
        </View>
        {action && !busy ? <PButton small hot color={{ amber: C.orange, rose: C.pink, violet: C.purple }[tone]} label={action} onPress={onAction} /> : null}
        {busy ? <Text style={st.text}>{Math.round(progress * 100)}%</Text> : null}
        {onClose ? <IconButton icon="close" label="Dismiss" onPress={onClose} /> : null}
      </View>
      {busy ? <PProgress value={progress} segments={24} color={color} style={{ marginTop: 6, marginRight: 8 }} /> : null}
    </View>
  )
}

const st = StyleSheet.create({
  bar: { backgroundColor: C.panel, borderBottomWidth: U, paddingLeft: 12, paddingRight: 4, paddingVertical: 6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 50 },
  text: { ...sys(15, 20, '500'), color: C.ink },
  sub: { ...sys(13, 17), color: C.muted },
})
