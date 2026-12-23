// Find-in-page bar: a pixel search box with "3 / 12", previous, next and close.
// The page side lives in ./find.js.

import { useEffect, useRef, useState } from 'react'
import { View, TextInput, Text, StyleSheet } from 'react-native'
import { IconButton } from './ui'
import PixelFrame from './pixel/PixelFrame'
import PixelIcon from './PixelIcon'
import { C, px } from './theme'

export default function FindBar({ visible, onQuery, onNext, onPrev, onClose, index = 0, total = 0 }) {
  const [text, setText] = useState('')
  const timer = useRef(null)
  useEffect(() => {
    if (!visible) {
      setText('')
      clearTimeout(timer.current)
    }
  }, [visible])
  if (!visible) return null

  // Search as you type, a beat after the last key.
  const change = (t) => {
    setText(t)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => onQuery?.(t), 250)
  }

  return (
    <View style={st.bar}>
      <PixelFrame variant="focus" style={st.box}>
        <PixelIcon name="search" size={24} />
        <TextInput
          style={st.input}
          value={text}
          onChangeText={change}
          onSubmitEditing={() => (text ? onNext?.() : null)}
          placeholder="Find in page"
          placeholderTextColor={C.muted}
          autoFocus
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="search"
          blurOnSubmit={false}
          accessibilityLabel="Find in page"
        />
        <Text style={[st.count, !total && text ? { color: C.pink } : null]} accessibilityLiveRegion="polite" accessibilityLabel={text ? (total ? `Match ${index} of ${total}` : 'No matches') : undefined}>
          {text ? `${index}/${total}` : ''}
        </Text>
      </PixelFrame>
      <IconButton icon="up" label="Previous match" onPress={onPrev} disabled={!total} />
      <IconButton icon="down" label="Next match" onPress={onNext} disabled={!total} />
      <IconButton icon="close" label="Close find" onPress={onClose} />
    </View>
  )
}

const st = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', paddingLeft: 8, paddingRight: 4, paddingVertical: 6, backgroundColor: C.panel, borderBottomWidth: 2, borderBottomColor: C.outline },
  box: { flex: 1, height: 52, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12 },
  input: { flex: 1, minWidth: 40, height: 48, color: C.ink, paddingVertical: 0, fontSize: 16, includeFontPadding: false, textAlignVertical: 'center', outlineStyle: 'none' },
  count: { ...px(20), color: C.muted },
})
