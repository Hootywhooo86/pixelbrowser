// The menu: a sheet from the bottom with New tab, Private tab and a grid of
// icons in sections. It scrolls when the phone is too short.
import { useEffect, useRef, useState } from 'react'
import { Animated, Easing, Modal, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { U } from '../pixel/PixelFrame'
import { useReducedMotion } from '../pixel/motion'
import PixelIcon from '../PixelIcon'
import { PButton, sentence } from '../ui'
import { C, px, sys } from '../theme'

/**
 * sections: [{ title, items: [{ id, label, icon, onPress, active, tone, disabled }] }]
 * Falsy sections and items are skipped, so App.js can write `cond && {…}`.
 * tone: 'danger' colours the label. Choosing an item closes the sheet first.
 */
export default function MenuSheet({ visible, onClose, sections = [], onNewTab, onPrivateTab }) {
  const insets = useSafeAreaInsets()
  const { width, height } = useWindowDimensions()
  const reduced = useReducedMotion()
  const [shown, setShown] = useState(visible)
  const y = useRef(new Animated.Value(1)).current
  useEffect(() => {
    if (visible) setShown(true)
    Animated.timing(y, { toValue: visible ? 0 : 1, duration: reduced ? 0 : 180, easing: Easing.out(Easing.quad), useNativeDriver: true }).start(({ finished }) => finished && !visible && setShown(false))
  }, [visible, reduced])
  if (!visible && !shown) return null
  const cols = width >= 700 ? 8 : width >= 560 ? 6 : 4
  const choose = (fn) => () => {
    onClose?.()
    fn?.()
  }
  const list = sections.filter(Boolean).map((s) => ({ ...s, items: (s.items || []).filter(Boolean) })).filter((s) => s.items.length)
  return (
    <Modal visible transparent animationType="none" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <Animated.View style={[st.scrim, { opacity: y.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }) }]}>
        <Pressable style={{ flex: 1 }} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close the menu" />
      </Animated.View>
      <Animated.View style={[st.sheet, { maxHeight: height - insets.top - 24, transform: [{ translateY: y.interpolate({ inputRange: [0, 1], outputRange: [0, height * 0.6] }) }] }]} accessibilityViewIsModal>
        <View style={st.lineDark} />
        <View style={st.line} />
        <View style={st.grab} />
        <ScrollView bounces={false} contentContainerStyle={{ paddingHorizontal: 12, paddingBottom: Math.max(insets.bottom, 8) + 8 }}>
          {(onNewTab || onPrivateTab) && (
            <View style={st.big}>
              {onNewTab ? <PButton hot label="New tab" onPress={choose(onNewTab)} style={st.half} /> : null}
              {onPrivateTab ? <PButton tone="private" label="Private tab" onPress={choose(onPrivateTab)} style={st.half} /> : null}
            </View>
          )}
          {list.map((sec, i) => (
            <View key={sec.title || i}>
              {i > 0 ? <View style={st.divider} /> : null}
              {sec.title ? <Text style={st.title} accessibilityRole="header">{sentence(sec.title)}</Text> : null}
              <View style={st.grid}>
                {sec.items.map((it) => (
                  <Pressable
                    key={it.id}
                    onPress={choose(it.onPress)}
                    disabled={it.disabled}
                    accessibilityRole="button"
                    accessibilityLabel={sentence(it.label)}
                    accessibilityState={{ selected: !!it.active, disabled: !!it.disabled }}
                    style={({ pressed }) => [st.cell, { width: `${100 / cols}%` }, (pressed || it.active) && { backgroundColor: C.hover }, it.active && st.active, it.disabled && { opacity: 0.38 }]}
                  >
                    <PixelIcon name={it.icon} size={32} />
                    <Text style={[st.label, it.tone === 'danger' && { color: C.pink }]} numberOfLines={2}>{sentence(it.label)}</Text>
                  </Pressable>
                ))}
              </View>
            </View>
          ))}
        </ScrollView>
      </Animated.View>
    </Modal>
  )
}

const st = StyleSheet.create({
  scrim: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(7,6,15,0.66)' },
  sheet: { position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: C.panel },
  lineDark: { height: U, backgroundColor: C.outline },
  line: { height: U, backgroundColor: C.panelHi },
  grab: { width: 48, height: 4, marginTop: 10, marginBottom: 10, alignSelf: 'center', backgroundColor: C.panelHi },
  big: { flexDirection: 'row', gap: 8, marginBottom: 14 },
  half: { flex: 1, minHeight: 56 },
  title: { ...px(20), color: C.muted, marginBottom: 4, paddingHorizontal: 4 },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: { minHeight: 80, alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 2, paddingVertical: 8, borderWidth: U, borderColor: 'transparent' },
  active: { borderColor: C.teal },
  label: { ...sys(13, 16, '500'), color: C.ink, textAlign: 'center' },
  divider: { height: U, backgroundColor: C.edge, marginTop: 6, marginBottom: 14 },
})
