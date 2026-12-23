// Shared frame for the full-screen pages (aliases, watchers, family,
// sharing, kids): safe-area padding, a back arrow with a big title, and a
// scrolling body.

import { Modal, View, ScrollView, Text, StyleSheet } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { PText, ScreenHead } from './ui'
import { C, px, sys } from './theme'

export default function ScreenFrame({ visible, onClose, title, children, modal = true }) {
  const insets = useSafeAreaInsets()
  const body = (
    <View style={[f.wrap, modal && { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
      {modal && <ScreenHead title={title} onBack={onClose} />}
      <ScrollView contentContainerStyle={f.body} keyboardShouldPersistTaps="handled">
        {children}
      </ScrollView>
    </View>
  )
  if (!modal) return body
  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      {body}
    </Modal>
  )
}

/** Muted paragraph. */
export function Note({ children, style }) {
  return <Text style={[f.note, style]}>{children}</Text>
}

/** Section label in the pixel font. */
export function Label({ children, color = C.muted }) {
  return <PText style={[f.label, { color }]}>{children}</PText>
}

export const f = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: C.bg },
  title: { flex: 1, ...px(32) },
  body: { paddingHorizontal: 12, paddingTop: 4, paddingBottom: 48, gap: 12, width: '100%', maxWidth: 720, alignSelf: 'center' },
  note: { ...sys(14, 20), color: C.muted },
  label: { ...px(20), marginTop: 10, paddingHorizontal: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 58, paddingHorizontal: 12, paddingVertical: 8, borderBottomWidth: 2, borderBottomColor: C.hover },
  rowTitle: { ...sys(16, 21, '500'), color: C.ink },
  rowSub: { ...sys(13, 17), color: C.muted },
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  big: { ...px(32), color: C.ink },
})
