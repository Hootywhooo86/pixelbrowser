// The frames every screen is built from: a full-screen page with a back arrow
// and a big title, a sheet from the bottom, a small dialog, and the rows,
// chips and search boxes that go in them.

import { Modal, Pressable, View, ScrollView, Text, TextInput, StyleSheet, KeyboardAvoidingView, Platform } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { IconButton, PText, ScreenHead, sentence } from './ui'
import PixelFrame, { U } from './pixel/PixelFrame'
import PixelIcon from './PixelIcon'
import Mascot from './Mascot'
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

/** A full screen whose content scrolls by itself (a list). `right` goes in the header. */
export function FullPage({ visible, onClose, title, right, children }) {
  const insets = useSafeAreaInsets()
  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <View style={[f.wrap, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
        <ScreenHead title={title} onBack={onClose} right={right} />
        {children}
      </View>
    </Modal>
  )
}

/** A panel from the bottom of the screen. `title` is shown as is, in the system font, when `site` is set. */
export function BottomSheet({ visible, onClose, title, site, icon, children }) {
  const insets = useSafeAreaInsets()
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <Pressable style={f.scrim} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" />
      <View style={f.sheet} accessibilityViewIsModal>
        <View style={f.sheetDark} />
        <View style={f.sheetLine} />
        <View style={f.sheetHead}>
          {icon ? <PixelIcon name={icon} size={32} /> : null}
          <Text style={site ? f.sheetSite : f.sheetTitle} numberOfLines={1} accessibilityRole="header">{site ? title : sentence(title)}</Text>
          <IconButton icon="close" label="Close" onPress={onClose} />
        </View>
        <ScrollView contentContainerStyle={[f.sheetBody, { paddingBottom: insets.bottom + 20 }]} keyboardShouldPersistTaps="handled">
          {children}
        </ScrollView>
      </View>
    </Modal>
  )
}

/** A small box in the middle of the screen, for a quick edit. */
export function Dialog({ visible, onClose, title, children }) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
        <View style={f.dialogWrap}>
          <Pressable style={[StyleSheet.absoluteFill, { backgroundColor: SCRIM }]} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" />
          <PixelFrame variant="panel" style={f.dialog} accessibilityViewIsModal>
            <ScrollView contentContainerStyle={f.dialogBody} keyboardShouldPersistTaps="handled">
              <PText style={{ fontSize: 26 }}>{title}</PText>
              {children}
            </ScrollView>
          </PixelFrame>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  )
}

/** One of several choices. The label can be anything, so it's in the system font. */
export function Chip({ label, on, onPress, icon, disabled, variant, accessibilityLabel, role = 'button', style }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole={role} accessibilityLabel={accessibilityLabel || label} accessibilityState={role === 'button' ? { selected: !!on, disabled: !!disabled } : { checked: !!on, disabled: !!disabled }} style={[{ maxWidth: '100%' }, disabled && { opacity: 0.4 }, style]}>
      {({ pressed }) => (
        <PixelFrame variant={on ? variant || 'primary' : 'button'} pressed={pressed} style={f.chip}>
          {icon ? <PixelIcon name={icon} size={24} /> : null}
          <Text style={[f.chipText, { color: on ? (variant === 'danger' ? C.onDanger : C.onTeal) : C.ink }]} numberOfLines={1}>{label}</Text>
        </PixelFrame>
      )}
    </Pressable>
  )
}

/** A framed row for lists: picture, title, a line under it, and icon buttons on the right. */
export function ListRow({ picture, title, sub, lines = 1, onPress, onLongPress, actions = [], dim, hint, label }) {
  return (
    <PixelFrame variant="panel" style={[f.listRow, dim && { opacity: 0.7 }]}>
      <Pressable onPress={onPress} onLongPress={onLongPress} accessibilityRole="button" accessibilityLabel={label || (sub ? `${title}, ${sub}` : title)} accessibilityHint={hint} style={({ pressed }) => [f.listMain, pressed && { backgroundColor: C.hover }]}>
        {picture ? <View style={f.listPic}>{picture}</View> : null}
        <View style={{ flex: 1 }}>
          <Text style={f.rowTitle} numberOfLines={lines}>{title}</Text>
          {sub ? <Text style={f.rowSub} numberOfLines={1}>{sub}</Text> : null}
        </View>
      </Pressable>
      {actions.filter(Boolean).map((a) => (
        <IconButton key={a.icon} icon={a.icon} label={a.label} onPress={a.onPress} style={{ minWidth: 44 }} />
      ))}
    </PixelFrame>
  )
}

/** Search box with a magnifying glass and a clear button. */
export function SearchField({ value, onChangeText, placeholder, style }) {
  return (
    <PixelFrame variant="input" style={[f.search, style]}>
      <PixelIcon name="search" size={24} />
      <TextInput style={f.searchInput} value={value} onChangeText={onChangeText} placeholder={placeholder} placeholderTextColor={C.muted} autoCapitalize="none" autoCorrect={false} accessibilityLabel={placeholder} returnKeyType="search" />
      {value ? <IconButton icon="close" label="Clear search" onPress={() => onChangeText('')} /> : null}
    </PixelFrame>
  )
}

/** What a list shows when there's nothing in it. */
export function Empty({ title, children }) {
  return (
    <View style={f.empty}>
      <Mascot state="sleep" size={64} />
      {title ? <PText style={{ fontSize: 26, textAlign: 'center' }}>{title}</PText> : null}
      <Text style={f.emptyText}>{children}</Text>
    </View>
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

const SCRIM = 'rgba(7,6,15,0.72)'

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
  list: { paddingHorizontal: 12, paddingTop: 4, paddingBottom: 48, width: '100%', maxWidth: 720, alignSelf: 'center' },
  text: { ...sys(15, 22), color: C.ink },

  scrim: { flex: 1, minHeight: 48, backgroundColor: SCRIM },
  sheet: { maxHeight: '86%', backgroundColor: C.panel },
  sheetDark: { height: U, backgroundColor: C.outline },
  sheetLine: { height: U, backgroundColor: C.panelHi },
  sheetHead: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 60, paddingLeft: 16, paddingRight: 8, borderBottomWidth: U, borderBottomColor: C.hover },
  sheetTitle: { ...px(26), flex: 1, color: C.ink },
  sheetSite: { ...sys(18, 24, '600'), flex: 1, color: C.ink },
  sheetBody: { paddingHorizontal: 16, paddingTop: 12, gap: 12, width: '100%', maxWidth: 720, alignSelf: 'center' },

  dialogWrap: { flex: 1, justifyContent: 'center', padding: 16 },
  dialog: { width: '100%', maxWidth: 560, maxHeight: '92%', alignSelf: 'center', paddingVertical: 2 * U },
  dialogBody: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 14, gap: 10 },

  chip: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 14, paddingBottom: U },
  chipText: { ...sys(15, 20, '500'), flexShrink: 1 },

  listRow: { flexDirection: 'row', alignItems: 'center', minHeight: 62, paddingHorizontal: 6, paddingTop: 4, paddingBottom: 4 + U, marginBottom: 6 },
  listMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52, paddingHorizontal: 6, paddingVertical: 4 },
  listPic: { width: 32, alignItems: 'center' },

  search: { height: 56, flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: 16, paddingRight: 4 },
  searchInput: { flex: 1, height: 52, color: C.ink, fontSize: 16, paddingVertical: 0, includeFontPadding: false, textAlignVertical: 'center', outlineStyle: 'none' },
  pageSearch: { marginHorizontal: 12, marginTop: 4, marginBottom: 8 },

  empty: { alignItems: 'center', gap: 12, paddingVertical: 48, paddingHorizontal: 24 },
  emptyText: { ...sys(15, 22), color: C.muted, textAlign: 'center' },
})
