// Address bar: the shield, the site's name, and reload. Tapping the name
// turns it into a text box with the full address. No store access; App.js
// passes everything in.
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native'
import PixelFrame, { U } from '../pixel/PixelFrame'
import PixelIcon from '../PixelIcon'
import { C, sys } from '../theme'

const siteName = (url) => {
  try {
    const u = new URL(url)
    return /^https?:$/.test(u.protocol) ? u.host.replace(/^www\./, '') : u.protocol === 'bit:' ? '' : url
  } catch {
    return url || ''
  }
}

/**
 * url, title: the open page. editing/value: the text being typed.
 * secure: false shows the open lock and "Not secure" (defaults to false on http).
 * voice: a mic button to show while typing or on an empty tab.
 * topInset: height of the status bar, so the bar's colour runs under it.
 */
export default function AddressBar({ url = '', title, editing, value = '', loading, secure, blockedCount = 0, shieldsOn = true, isPrivate, agent, placeholder = 'Search or type a web address', onFocus, onBlur, onChangeText, onSubmit, onShield, onShieldLongPress, onReload, onStop, voice, topInset = 0, style }) {
  const web = /^https?:/i.test(url)
  const unsafe = secure === false || (secure === undefined && /^http:/i.test(url))
  const name = siteName(url)
  const line = agent ? C.pink : isPrivate ? C.purple : C.outline
  return (
    <View style={[st.bar, { paddingTop: topInset + 4, borderBottomColor: line }, isPrivate && { backgroundColor: C.purpleDark }, style]}>
      <PixelFrame variant={editing ? 'focus' : 'input'} style={st.frame}>
        {editing || !web ? (
          <View style={st.icon}>
            <PixelIcon name={isPrivate ? 'private' : 'search'} size={24} />
          </View>
        ) : (
          <Pressable
            onPress={onShield}
            onLongPress={onShieldLongPress}
            style={({ pressed }) => [st.icon, pressed && st.pressed]}
            accessibilityRole="button"
            accessibilityLabel={shieldsOn ? `Shields on. ${blockedCount} blocked on this page` : 'Shields are off for this site'}
            accessibilityHint={onShieldLongPress ? 'Opens rules for this site. Long-press for the panic button' : 'Opens rules for this site'}
          >
            <PixelIcon name={shieldsOn ? 'shield' : 'shield-off'} size={24} />
          </Pressable>
        )}
        {editing ? (
          <TextInput
            style={st.input}
            value={value}
            autoFocus
            onBlur={onBlur}
            onChangeText={onChangeText}
            onSubmitEditing={(e) => onSubmit?.(e.nativeEvent.text)}
            selectTextOnFocus
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="web-search"
            returnKeyType="go"
            numberOfLines={1}
            placeholder={placeholder}
            placeholderTextColor={C.muted}
            accessibilityLabel="Address and search bar"
          />
        ) : (
          <Pressable onPress={onFocus} style={st.name} accessibilityRole="search" accessibilityLabel={web ? `${unsafe ? 'Not secure. ' : ''}${name}${title ? `, ${title}` : ''}` : placeholder} accessibilityHint="Edit the address or search">
            {unsafe && web ? (
              <View style={st.unsafe}>
                <PixelIcon name="unlock" size={24} />
                <Text style={st.unsafeText}>Not secure</Text>
              </View>
            ) : null}
            {/* The end of a long name is the part that says whose site it is. */}
            <Text style={[st.host, !name && st.empty]} numberOfLines={1} ellipsizeMode={name ? 'head' : 'tail'}>
              {name || placeholder}
            </Text>
          </Pressable>
        )}
        {editing && value ? (
          <Pressable onPress={() => onChangeText?.('')} style={({ pressed }) => [st.icon, pressed && st.pressed]} accessibilityRole="button" accessibilityLabel="Clear the address">
            <PixelIcon name="close" size={24} />
          </Pressable>
        ) : editing || !web ? (
          voice || null
        ) : (
          <Pressable onPress={loading ? onStop : onReload} style={({ pressed }) => [st.icon, pressed && st.pressed]} accessibilityRole="button" accessibilityLabel={loading ? 'Stop loading' : 'Reload this page'}>
            <PixelIcon name={loading ? 'close' : 'reload'} size={24} />
          </Pressable>
        )}
      </PixelFrame>
    </View>
  )
}

const st = StyleSheet.create({
  bar: { backgroundColor: C.panel, paddingHorizontal: 8, paddingBottom: 10, borderBottomWidth: U },
  frame: { height: 60, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8 },
  icon: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  pressed: { backgroundColor: C.hover },
  name: { flex: 1, height: 52, flexDirection: 'row', alignItems: 'center', gap: 8 },
  host: { ...sys(17, 24, '500'), color: C.ink, flexShrink: 1 },
  empty: { color: C.muted, fontWeight: '400' },
  unsafe: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  unsafeText: { ...sys(14, 20, '500'), color: C.pink },
  input: { flex: 1, height: 52, color: C.ink, fontSize: 17, paddingVertical: 0, includeFontPadding: false, textAlignVertical: 'center', outlineStyle: 'none' },
})
