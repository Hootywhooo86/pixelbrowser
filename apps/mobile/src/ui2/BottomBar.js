// The bottom bar: Back, Forward, Bitter on a raised button, Tabs and Menu.
// With the AI off, a New tab button takes Bitter's place.
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native'
import PixelFrame, { U } from '../pixel/PixelFrame'
import PixelIcon from '../PixelIcon'
import Mascot from '../Mascot'
import { C, px, sys } from '../theme'

const RAISE = 20 // how far the middle button stands above the bar

/**
 * panHandlers, animatedStyle: from the swipe-to-switch-tabs gesture.
 * bitterState: the face on the button ('idle', 'thinking', 'error'…).
 * bottomInset: height of the phone's own navigation area.
 */
export default function BottomBar({ canGoBack, canGoForward, onBack, onForward, onBitter, onNewTab, aiEnabled = true, bitterOpen, bitterState = 'idle', tabCount = 1, onTabs, onMenu, onHint, panHandlers, animatedStyle, isPrivate, agent, bottomInset = 0 }) {
  const hint = (text) => (onHint ? () => onHint(text) : undefined)
  return (
    <Animated.View {...panHandlers} style={[st.wrap, animatedStyle]} pointerEvents="box-none">
      <View style={[st.bar, { paddingBottom: Math.max(bottomInset, 8) }, isPrivate && { backgroundColor: C.purpleDark }]}>
        <View style={st.lineDark} />
        <View style={[st.line, agent ? { backgroundColor: C.pink } : isPrivate && { backgroundColor: C.purple }]} />
        <Item label="Back" icon="back" disabled={!canGoBack} onPress={onBack} onLongPress={hint('Back: the previous page')} />
        <Item label="Forward" icon="forward" disabled={!canGoForward} onPress={onForward} onLongPress={hint('Forward: the next page')} />
        <View style={st.item} />
        <Item label="Tabs" onPress={onTabs} onLongPress={hint('Tabs: see, search and close your tabs')} a11y={`Tabs, ${tabCount} open`}>
          <View style={st.count}>
            <Text style={st.countText}>{tabCount > 99 ? '99' : String(tabCount)}</Text>
          </View>
        </Item>
        <Item label="Menu" icon="menu" onPress={onMenu} onLongPress={hint('Menu: page tools, your things and settings')} />
      </View>
      <View style={[st.middle, { bottom: Math.max(bottomInset, 8) }]} pointerEvents="box-none">
        <Pressable
          onPress={aiEnabled ? onBitter : onNewTab}
          onLongPress={aiEnabled ? hint('Bitter: ask about this page or let it take over') : hint('Open a new tab')}
          accessibilityRole="button"
          accessibilityLabel={aiEnabled ? 'Bitter' : 'New tab'}
          accessibilityState={aiEnabled ? { expanded: !!bitterOpen } : undefined}
          style={st.big}
        >
          {({ pressed }) => (
            <>
              <PixelFrame variant={aiEnabled && bitterOpen ? 'cardActive' : 'button'} pressed={pressed} style={st.bigFrame}>
                {aiEnabled ? <Mascot size={32} state={bitterState} paused={!bitterOpen && bitterState === 'idle'} /> : <PixelIcon name="plus" size={24} />}
              </PixelFrame>
              <Text style={[st.label, st.bigLabel]} numberOfLines={1}>{aiEnabled ? 'Bitter' : 'New tab'}</Text>
            </>
          )}
        </Pressable>
      </View>
    </Animated.View>
  )
}

function Item({ label, icon, disabled, onPress, onLongPress, children, a11y }) {
  return (
    <Pressable onPress={onPress} onLongPress={onLongPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={a11y || label} accessibilityState={{ disabled: !!disabled }} style={({ pressed }) => [st.item, pressed && { backgroundColor: C.hover }]}>
      <View style={[st.itemInner, disabled && st.off]}>
        <View style={st.icon}>{children || <PixelIcon name={icon} size={24} />}</View>
        <Text style={st.label} numberOfLines={1}>{label}</Text>
      </View>
    </Pressable>
  )
}

const st = StyleSheet.create({
  // The raised button hangs over the page; the extra room keeps it tappable on Android.
  wrap: { marginTop: -RAISE, paddingTop: RAISE, zIndex: 10 },
  bar: { flexDirection: 'row', justifyContent: 'center', backgroundColor: C.panel, paddingTop: 2 * U + 4, paddingHorizontal: 4 },
  lineDark: { position: 'absolute', left: 0, right: 0, top: 0, height: U, backgroundColor: C.outline },
  line: { position: 'absolute', left: 0, right: 0, top: U, height: U, backgroundColor: C.edge },
  item: { flex: 1, maxWidth: 120, height: 60, alignItems: 'center', justifyContent: 'center' },
  itemInner: { alignItems: 'center', gap: 4 },
  off: { opacity: 0.38 },
  icon: { height: 26, alignItems: 'center', justifyContent: 'center' },
  label: { ...sys(12, 15, '500'), color: C.muted },
  count: { width: 26, height: 26, borderWidth: U, borderColor: C.inkSoft, backgroundColor: C.bg, alignItems: 'center', justifyContent: 'center' },
  countText: { ...px(18), color: C.ink, letterSpacing: 0 },
  middle: { position: 'absolute', left: 0, right: 0, top: RAISE - 14, alignItems: 'center' },
  big: { alignItems: 'center' },
  bigFrame: { width: 64, height: 60, alignItems: 'center', justifyContent: 'center', paddingBottom: U },
  bigLabel: { marginTop: 3, color: C.tealText },
})
