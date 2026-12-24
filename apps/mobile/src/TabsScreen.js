// Tabs screen: a grid (or list) of tab cards with thumbnails, a Tabs/Private
// switch, swipe to close, sleeping tabs, and tabs from your other devices.
// Spaces, groups, search and Close all are behind the Groups button; the
// first two also show as chips once you use them. More columns on tablets.

import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Modal, View, ScrollView, FlatList, Text, TextInput, Pressable, Image, StyleSheet, Animated, PanResponder, Alert, useWindowDimensions } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useStore, update, getState } from './store'
import { useRecords, useSlice } from './select'
import { remoteTabs } from './sync'
import { Field, IconButton, PButton, PText } from './ui'
import PixelFrame, { U } from './pixel/PixelFrame'
import PixelImage from './pixel/PixelImage'
import SiteIcon from './pixel/SiteIcon'
import { timeOfDay } from './pixel/Scene'
import PixelIcon from './PixelIcon'
import Mascot from './Mascot'
import { C, isDungeon, px, sys } from './theme'

const hostOf = (url) => {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return ''
  }
}

/** Which Space a tab belongs to (tabs from before Spaces are in Personal). */
export const spaceOf = (tab) => tab.space || 'personal'

/** Grid columns for a screen width: phones 2, tablets 3, big screens 4. */
export const columnsFor = (width) => (width >= 1000 ? 4 : width >= 700 ? 3 : 2)

// Tab group colors (pixel palette).
export const GROUP_COLORS = ['#2dd4bf', '#ff9f1c', '#ff5d8f', '#c084fc', '#60a5fa', '#a3e635', '#facc15', '#f4f1ff']

/** Groups for a Space: [{ id, name, color, collapsed }], stored in state.tabGroups[space]. */
export const groupsFor = (space) => (getState().tabGroups || {})[space] || []
function saveGroups(space, list) {
  update((s) => (s.tabGroups = { ...(s.tabGroups || {}), [space]: list }))
}

const GAP = 12
const PAD = 12

/** sleeping: how many normal tabs were put to sleep to save memory (a number, or a list of their ids). */
export default function TabsScreen({ visible, tabs, activeId, thumbs = {}, onSelect, onCloseTab, onCloseAll, onNewTab, onOpenUrl, onClose, onSwitchSpace, onTogglePin, onGroupChange, sleeping = 0 }) {
  useRecords('tabs') // re-render when synced tabs arrive
  const spaces = useSlice('spaces') || []
  const showSynced = useStore((s) => s.ntpShowSynced !== false)
  const layout = useStore((s) => (s.tabLayout === 'list' ? 'list' : 'grid'))
  const activeSpace = useStore((s) => s.activeSpace || 'personal')
  const skin = useStore((s) => s.tabSkin || 'classic')
  const insets = useSafeAreaInsets()
  const { width } = useWindowDimensions()
  const active = tabs.find((t) => t.id === activeId)
  const [privateMode, setPrivateMode] = useState(!!active?.private)
  const [query, setQuery] = useState('')
  const [menuOpen, setMenuOpen] = useState(false)
  const [searching, setSearching] = useState(false)
  const allGroups = useSlice('tabGroups') || {}
  const groups = allGroups[activeSpace] || []
  const [groupFilter, setGroupFilter] = useState(null) // null = all tabs, else a group id
  const [groupEdit, setGroupEdit] = useState(null) // { id?, name, color, tabId? }
  const [cardMenu, setCardMenu] = useState(null) // tab

  useEffect(() => {
    if (visible) {
      setPrivateMode(!!tabs.find((t) => t.id === activeId)?.private)
      setQuery('')
      setSearching(false)
      setMenuOpen(false)
      setGroupFilter(null)
    }
  }, [visible, activeSpace])

  // Stable callbacks so memoized cards don't redraw when the parent does.
  const selectRef = useRef(onSelect)
  selectRef.current = onSelect
  const closeTabRef = useRef(onCloseTab)
  closeTabRef.current = onCloseTab
  const pinRef = useRef(onTogglePin)
  pinRef.current = onTogglePin
  const pin = useCallback((id) => pinRef.current?.(id), [])
  const select = useCallback((id) => selectRef.current(id), [])
  const close = useCallback((id) => closeTabRef.current(id), [])
  const openCardMenu = useCallback((tab) => setCardMenu(tab), [])

  // Private tabs aren't in a Space; normal tabs show for the current Space.
  // A tab whose Space was deleted shows in the current Space.
  const known = new Set(spaces.map((x) => x.id))
  const spaceFor = (t) => (known.has(spaceOf(t)) ? spaceOf(t) : activeSpace)
  const inView = (t) => !!t.private === privateMode && (privateMode || spaceFor(t) === activeSpace)

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    // Pinned tabs first, then the rest in the order they were opened.
    const collapsed = new Set(groups.filter((g) => g.collapsed).map((g) => g.id))
    const inGroup = (t) => (groupFilter ? t.group === groupFilter : !(t.group && collapsed.has(t.group)) || !!q)
    return tabs
      .filter((t) => inView(t) && (privateMode || inGroup(t)) && (!q || `${t.title} ${t.url}`.toLowerCase().includes(q)))
      .sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0))
  }, [tabs, privateMode, query, activeSpace, spaces, groupFilter, groups])

  const groupById = Object.fromEntries(groups.map((g) => [g.id, g]))
  const saveGroup = () => {
    const name = String(groupEdit.name || '').trim().slice(0, 30) || 'Group'
    let list = groups
    let id = groupEdit.id
    if (id) list = groups.map((g) => (g.id === id ? { ...g, name, color: groupEdit.color } : g))
    else {
      id = `g${Date.now().toString(36)}`
      list = [...groups, { id, name, color: groupEdit.color, collapsed: false }]
    }
    saveGroups(activeSpace, list)
    if (groupEdit.tabId) onGroupChange?.(groupEdit.tabId, id)
    setGroupEdit(null)
  }
  const deleteGroup = (g) =>
    Alert.alert(`Delete group "${g.name}"?`, 'Its tabs stay open; they just leave the group.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          for (const t of tabs) if (t.group === g.id) onGroupChange?.(t.id, null)
          saveGroups(activeSpace, groups.filter((x) => x.id !== g.id))
          if (groupFilter === g.id) setGroupFilter(null)
          setGroupEdit(null)
        },
      },
    ])
  const toggleCollapse = (g) => saveGroups(activeSpace, groups.map((x) => (x.id === g.id ? { ...x, collapsed: !x.collapsed } : x)))

  const count = tabs.filter(inView).length
  const cols = layout === 'list' ? 1 : columnsFor(width - insets.left - insets.right)
  const cardWidth = Math.floor((width - insets.left - insets.right - PAD * 2 - GAP * (cols - 1)) / cols)
  const spaceName = spaces.find((x) => x.id === activeSpace)?.name || 'Personal'
  const remote = privateMode || !showSynced ? [] : remoteTabs().filter((d) => d.tabs.length)

  const closeAll = () => {
    setMenuOpen(false)
    Alert.alert(privateMode ? 'Close all private tabs?' : `Close all ${spaceName} tabs?`, `${count} tab${count === 1 ? '' : 's'} will close.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Close all', style: 'destructive', onPress: () => onCloseAll?.({ private: privateMode, space: privateMode ? undefined : activeSpace }) },
    ])
  }

  const tabCount = tabs.filter((t) => !t.private && spaceFor(t) === activeSpace).length
  const privateCount = tabs.filter((t) => t.private).length
  const usedSpaces = spaces.filter((sp) => sp.id === activeSpace || tabs.some((t) => !t.private && spaceFor(t) === sp.id))
  const asleep = privateMode ? 0 : Array.isArray(sleeping) ? sleeping.filter((id) => tabs.some((t) => t.id === id && inView(t))).length : sleeping
  const newGroup = (tabId) => setGroupEdit({ name: '', color: GROUP_COLORS[groups.length % GROUP_COLORS.length], tabId })
  const chips = !privateMode && (usedSpaces.length > 1 || groups.length > 0)
  const showSearch = searching || !!query || count > 8

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <View style={[st.wrap, privateMode && { backgroundColor: C.purpleDark }, { paddingTop: insets.top, paddingLeft: insets.left, paddingRight: insets.right }]}>
        <PixelFrame variant="input" style={st.segment} accessibilityRole="tablist">
          {[
            [false, tabCount ? `Tabs ${tabCount}` : 'Tabs'],
            [true, privateCount ? `Private ${privateCount}` : 'Private'],
          ].map(([isPriv, label]) => {
            const on = privateMode === isPriv
            return (
              <Pressable key={String(isPriv)} accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={label} onPress={() => setPrivateMode(isPriv)} style={st.segBtn}>
                {on ? <PixelFrame variant={isPriv ? 'private' : 'cardActive'} style={StyleSheet.absoluteFill} /> : null}
                <Text style={[st.segText, { color: on ? (isPriv ? C.onViolet : C.onTeal) : isPriv ? C.purple : C.tealText }]}>{label}</Text>
              </Pressable>
            )
          })}
        </PixelFrame>

        {chips && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={st.chips} contentContainerStyle={st.chipsRow} keyboardShouldPersistTaps="handled">
            {usedSpaces.length > 1 &&
              usedSpaces.map((sp) => (
                <Chip key={`s${sp.id}`} icon="spaces" label={sp.name} on={sp.id === activeSpace} onPress={() => onSwitchSpace?.(sp.id)} a11y={`${sp.name} space, ${tabs.filter((t) => !t.private && spaceFor(t) === sp.id).length} tabs`} />
              ))}
            {groups.map((g) => (
              <Chip
                key={g.id}
                label={`${g.name} ${tabs.filter((t) => !t.private && t.group === g.id).length}`}
                color={g.color}
                on={groupFilter === g.id}
                faded={g.collapsed}
                onPress={() => setGroupFilter(groupFilter === g.id ? null : g.id)}
                onLongPress={() => setGroupEdit({ id: g.id, name: g.name, color: g.color, collapsed: g.collapsed })}
                a11y={`${g.name} group${g.collapsed ? ', collapsed' : ''}`}
                hint="Long-press to rename, recolor, collapse or delete"
              />
            ))}
          </ScrollView>
        )}

        {showSearch && (
          <PixelFrame variant="input" style={st.searchBox}>
            <PixelIcon name="search" size={24} />
            <TextInput style={st.search} value={query} onChangeText={setQuery} autoFocus={searching} placeholder={privateMode ? 'Search private tabs' : 'Search your tabs'} placeholderTextColor={C.muted} autoCapitalize="none" autoCorrect={false} accessibilityLabel="Search your tabs" />
            {query || searching ? <IconButton icon="close" label="Clear search" onPress={() => (setQuery(''), setSearching(false))} /> : null}
          </PixelFrame>
        )}

        <FlatList
          key={cols} // FlatList can't change its column count in place
          style={{ flex: 1 }}
          data={shown}
          keyExtractor={(t) => String(t.id)}
          numColumns={cols}
          columnWrapperStyle={cols > 1 ? st.gridRow : undefined}
          contentContainerStyle={st.body}
          keyboardShouldPersistTaps="handled"
          initialNumToRender={8}
          windowSize={5}
          removeClippedSubviews
          extraData={activeId}
          renderItem={({ item: t }) => (
            <TabCard tab={t} width={cardWidth} list={layout === 'list'} skin={skin} active={t.id === activeId} thumb={thumbs[t.id]} groupColor={groupById[t.group]?.color} onSelect={select} onCloseTab={close} onTogglePin={pin} onMenu={openCardMenu} />
          )}
          ListEmptyComponent={
            <View style={st.emptyBox}>
              <Mascot state="sleep" size={64} />
              <Text style={st.empty}>{query ? 'No tabs match.' : privateMode ? 'No private tabs. Tap + to open one. Pages you visit in them are not saved.' : `No tabs in ${spaceName}. Tap + to open one.`}</Text>
            </View>
          }
          ListFooterComponent={
            <>
              {asleep > 0 && !query && (
                <View style={st.asleep}>
                  <Mascot state="sleep" size={64} />
                  <View style={{ flex: 1 }}>
                    <PText style={{ fontSize: 24 }}>{asleep === 1 ? '1 tab is asleep' : `${asleep} tabs are asleep`}</PText>
                    <Text style={st.sub}>{asleep === 1 ? 'It wakes up when you open it.' : 'They wake up when you open them.'}</Text>
                  </View>
                </View>
              )}
              {remote.length > 0 && !query && (
                <View style={{ marginTop: 20 }}>
                  <PText style={st.h} accessibilityRole="header">On your other devices</PText>
                  {remote.map((d, i) => (
                    <PixelFrame key={d.deviceName + i} variant="panel" style={st.device}>
                      <Text style={st.deviceName} numberOfLines={1}>{d.deviceName || 'Other device'}</Text>
                      {d.tabs.map((t, j) => (
                        <Pressable key={j} onPress={() => onOpenUrl(t.url)} accessibilityRole="button" style={({ pressed }) => [st.remote, pressed && { backgroundColor: C.hover }]}>
                          <SiteIcon url={t.url} />
                          <Text style={st.remoteText} numberOfLines={1}>{t.title || t.url}</Text>
                        </Pressable>
                      ))}
                    </PixelFrame>
                  ))}
                </View>
              )}
            </>
          }
        />

        {/* Groups button: spaces, groups, search, close all */}
        <Modal visible={menuOpen} transparent animationType="fade" onRequestClose={() => setMenuOpen(false)} statusBarTranslucent navigationBarTranslucent>
          <Pressable style={[st.scrim, { justifyContent: 'flex-end', padding: 0 }]} onPress={() => setMenuOpen(false)} accessibilityLabel="Close">
            <Pressable style={[st.drawer, { paddingBottom: Math.max(insets.bottom, 12) + 8 }]} onPress={() => {}}>
              <ScrollView bounces={false} contentContainerStyle={{ gap: 10 }}>
                {!privateMode && (
                  <>
                    <PText style={st.h}>Groups in {spaceName}</PText>
                    <View style={st.wrapRow}>
                      <Chip label="All tabs" on={!groupFilter} onPress={() => (setGroupFilter(null), setMenuOpen(false))} />
                      {groups.map((g) => (
                        <Chip key={g.id} label={g.name} color={g.color} on={groupFilter === g.id} faded={g.collapsed} onPress={() => (setGroupFilter(g.id), setMenuOpen(false))} onLongPress={() => (setMenuOpen(false), setGroupEdit({ id: g.id, name: g.name, color: g.color, collapsed: g.collapsed }))} hint="Long-press to rename, recolor, collapse or delete" />
                      ))}
                      <Chip icon="plus" label="New group" onPress={() => (setMenuOpen(false), newGroup())} />
                    </View>
                    {spaces.length > 1 && (
                      <>
                        <PText style={[st.h, { marginTop: 8 }]}>Spaces</PText>
                        <View style={st.wrapRow}>
                          {spaces.map((sp) => (
                            <Chip key={sp.id} label={`${sp.name} ${tabs.filter((t) => !t.private && spaceFor(t) === sp.id).length}`} on={sp.id === activeSpace} onPress={() => (onSwitchSpace?.(sp.id), setMenuOpen(false))} />
                          ))}
                        </View>
                      </>
                    )}
                    <View style={st.line} />
                  </>
                )}
                <MenuRow icon="find" label="Search tabs" onPress={() => (setMenuOpen(false), setSearching(true))} />
                <MenuRow icon="tabs" label={layout === 'list' ? 'Show as a grid' : 'Show as a list'} onPress={() => (setMenuOpen(false), update((s) => (s.tabLayout = layout === 'list' ? 'grid' : 'list')))} />
                <MenuRow icon="trash" danger label={privateMode ? 'Close all private tabs' : 'Close all tabs'} onPress={closeAll} />
              </ScrollView>
            </Pressable>
          </Pressable>
        </Modal>

        {/* long-press a card: pin, group, close */}
        <Modal visible={!!cardMenu} transparent animationType="fade" onRequestClose={() => setCardMenu(null)} statusBarTranslucent>
          <Pressable style={st.scrim} onPress={() => setCardMenu(null)} accessibilityLabel="Close">
            <PixelFrame variant="panel" style={st.sheet}>
              <Text style={st.sheetTitle} numberOfLines={2}>{cardMenu?.title || 'Tab'}</Text>
              {!cardMenu?.private && <MenuRow icon="pin" label={cardMenu?.pinned ? 'Unpin tab' : 'Pin tab'} onPress={() => (pin(cardMenu.id), setCardMenu(null))} />}
              {!cardMenu?.pinned && <MenuRow icon="close" label="Close tab" onPress={() => (close(cardMenu.id), setCardMenu(null))} />}
              {!cardMenu?.private && (
                <>
                  <PText style={st.h}>Add to group</PText>
                  <View style={st.wrapRow}>
                    {groups.map((g) => (
                      <Chip key={g.id} label={g.name} color={g.color} on={cardMenu?.group === g.id} onPress={() => (onGroupChange?.(cardMenu.id, g.id), setCardMenu(null))} />
                    ))}
                    <Chip icon="plus" label="New group" onPress={() => (newGroup(cardMenu.id), setCardMenu(null))} />
                    {!!cardMenu?.group && <Chip label="Remove from group" onPress={() => (onGroupChange?.(cardMenu.id, null), setCardMenu(null))} />}
                  </View>
                </>
              )}
            </PixelFrame>
          </Pressable>
        </Modal>

        {/* new / edit group */}
        <Modal visible={!!groupEdit} transparent animationType="fade" onRequestClose={() => setGroupEdit(null)} statusBarTranslucent>
          <View style={st.scrim}>
            <PixelFrame variant="panel" style={st.sheet}>
              <PText style={{ fontSize: 24 }}>{groupEdit?.id ? 'Edit group' : 'New group'}</PText>
              <Field value={groupEdit?.name || ''} onChangeText={(t) => setGroupEdit((g) => ({ ...g, name: t }))} placeholder="Group name, like Shipping" autoFocus={!groupEdit?.id} autoCapitalize="words" />
              <View style={st.wrapRow}>
                {GROUP_COLORS.map((c, i) => (
                  <Pressable key={c} onPress={() => setGroupEdit((g) => ({ ...g, color: c }))} style={[st.swatch, { backgroundColor: c }, groupEdit?.color === c && st.swatchOn]} accessibilityRole="button" accessibilityLabel={`Color ${i + 1}`} accessibilityState={{ selected: groupEdit?.color === c }}>
                    {groupEdit?.color === c ? <PixelIcon name="check" size={24} tint="#07060f" /> : null}
                  </Pressable>
                ))}
              </View>
              {groupEdit?.id && (
                <View style={st.wrapRow}>
                  <PButton small label={groupEdit.collapsed ? 'Show its tabs' : 'Hide its tabs'} onPress={() => (toggleCollapse(groupById[groupEdit.id]), setGroupEdit(null))} />
                  <PButton small tone="danger" label="Delete" onPress={() => deleteGroup(groupById[groupEdit.id])} />
                </View>
              )}
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <PButton label="Cancel" onPress={() => setGroupEdit(null)} style={{ flex: 1 }} />
                <PButton hot label="Save" onPress={saveGroup} style={{ flex: 1 }} />
              </View>
            </PixelFrame>
          </View>
        </Modal>

        <View style={[st.bottom, privateMode && { backgroundColor: C.purpleDark }, { paddingBottom: Math.max(insets.bottom, 8) + 4 }]}>
          <View style={st.lineDark} />
          <View style={[st.lineLight, privateMode && { backgroundColor: C.purple }]} />
          <PButton label={privateMode ? 'Options' : 'Groups'} onPress={() => setMenuOpen(true)} style={st.barBtn} />
          <Pressable onPress={() => onNewTab({ private: privateMode })} accessibilityRole="button" accessibilityLabel={privateMode ? 'New private tab' : 'New tab'} style={st.barBtn}>
            {({ pressed }) => (
              <PixelFrame variant={privateMode ? 'private' : 'primary'} pressed={pressed} style={st.plus}>
                <PixelIcon name="plus" size={24} tint={privateMode ? C.onViolet : C.onTeal} />
              </PixelFrame>
            )}
          </Pressable>
          <PButton label="Done" onPress={onClose} style={st.barBtn} />
        </View>
      </View>
    </Modal>
  )
}

function Chip({ icon, label, on, color, faded, onPress, onLongPress, a11y, hint }) {
  return (
    <Pressable onPress={onPress} onLongPress={onLongPress} accessibilityRole="button" accessibilityState={{ selected: !!on }} accessibilityLabel={a11y || label} accessibilityHint={hint} hitSlop={{ top: 3, bottom: 3 }} style={faded && !on && { opacity: 0.6 }}>
      {({ pressed }) => (
        <PixelFrame variant={on ? 'cardActive' : 'button'} pressed={pressed} style={st.chip}>
          {color ? <View style={[st.chipDot, { backgroundColor: color }]} /> : null}
          {icon ? <PixelIcon name={icon} size={24} /> : null}
          <Text style={[st.chipText, on && { color: C.onTeal }]} numberOfLines={1}>{label}</Text>
        </PixelFrame>
      )}
    </Pressable>
  )
}

function MenuRow({ icon, label, danger, onPress }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => [st.menuRow, pressed && { backgroundColor: C.hover }]}>
      <View style={{ width: 32, alignItems: 'center' }}>
        <PixelIcon name={icon} size={icon === 'close' ? 24 : 32} />
      </View>
      <Text style={[st.menuText, danger && { color: C.pink }]}>{label}</Text>
    </Pressable>
  )
}

const TabCard = memo(function TabCard({ tab, width, list, skin, active, thumb, groupColor, onSelect, onCloseTab, onTogglePin, onMenu }) {
  const x = useRef(new Animated.Value(0)).current
  const onPress = () => onSelect(tab.id)
  const pinnedRef = useRef(!!tab.pinned)
  pinnedRef.current = !!tab.pinned
  const closeRef = useRef(() => onCloseTab(tab.id))
  closeRef.current = () => onCloseTab(tab.id)
  const pan = useMemo(
    () =>
      PanResponder.create({
        // Pinned tabs can't be swiped away; unpin them first.
        onMoveShouldSetPanResponder: (_e, g) => !pinnedRef.current && Math.abs(g.dx) > 12 && Math.abs(g.dx) > Math.abs(g.dy) * 1.5,
        onPanResponderMove: (_e, g) => x.setValue(g.dx),
        onPanResponderRelease: (_e, g) => {
          if (Math.abs(g.dx) > width * 0.45 || Math.abs(g.vx) > 1.2) {
            Animated.timing(x, { toValue: Math.sign(g.dx || 1) * width * 2, duration: 160, useNativeDriver: true }).start(() => closeRef.current())
          } else {
            Animated.spring(x, { toValue: 0, useNativeDriver: true }).start()
          }
        },
        onPanResponderTerminate: () => Animated.spring(x, { toValue: 0, useNativeDriver: true }).start(),
      }),
    [width]
  )
  const opacity = x.interpolate({ inputRange: [-width, 0, width], outputRange: [0.2, 1, 0.2], extrapolate: 'clamp' })
  const title = tab.title || 'New tab'
  const home = !tab.url || /^bit:/.test(tab.url)
  const onFace = active ? (tab.private ? C.onViolet : C.onTeal) : C.ink
  const thumbH = Math.round(width * 0.84)
  // The home tab's picture is the scene, filled to the card and never stretched.
  const picture = thumb ? (
    <Image source={{ uri: thumb }} style={st.thumb} resizeMode="cover" />
  ) : home && !tab.private ? (
    <PixelImage name={isDungeon() ? 'dungeon/thumb' : `thumb/${timeOfDay()}`} unit={1} />
  ) : (
    <PixelIcon name={tab.private ? 'private' : 'globe'} size={64} />
  )

  return (
    <Animated.View style={[{ width, transform: [{ translateX: x }], opacity }, list && { marginBottom: 8 }]} {...pan.panHandlers}>
      <Pressable
        onPress={onPress}
        onLongPress={() => (onMenu ? onMenu(tab) : !tab.private && onTogglePin?.(tab.id))}
        accessibilityRole="button"
        accessibilityLabel={`${title}${tab.pinned ? ', pinned' : ''}${active ? ', current tab' : ''}`}
        accessibilityHint={tab.pinned ? 'Long-press for pin and group options' : 'Swipe left or right to close. Long-press to pin or add to a group'}
      >
        <PixelFrame variant={active ? (tab.private ? 'private' : 'cardActive') : 'card'} style={[st.card, skin === 'chunky' && st.cardChunky]}>
          {!!groupColor && <View style={[st.groupBar, { backgroundColor: groupColor }]} />}
          <View style={st.cardHead}>
            <SiteIcon url={tab.url} isPrivate={tab.private} />
            <View style={{ flex: 1 }}>
              <Text style={[st.title, { color: onFace }]} numberOfLines={1}>{title}</Text>
              {list && !home ? <Text style={[st.sub, active && { color: onFace }]} numberOfLines={1}>{hostOf(tab.url)}</Text> : null}
            </View>
            {tab.pinned ? (
              <Pressable onPress={() => onTogglePin?.(tab.id)} hitSlop={4} accessibilityRole="button" accessibilityLabel={`Unpin ${title}`} style={st.x}>
                <PixelIcon name="pin" size={24} />
              </Pressable>
            ) : (
              <Pressable onPress={() => closeRef.current()} hitSlop={4} accessibilityRole="button" accessibilityLabel={`Close ${title}`} style={st.x}>
                <PixelIcon name="close" size={24} />
              </Pressable>
            )}
          </View>
          {list ? null : (
            <View style={[st.thumbBox, { height: thumbH }, thumb && { backgroundColor: '#fff' }]}>
              {picture}
              {tab.loading && <View style={st.loading} />}
            </View>
          )}
        </PixelFrame>
      </Pressable>
    </Animated.View>
  )
})

const st = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: C.bg },
  segment: { height: 60, flexDirection: 'row', marginHorizontal: PAD, marginTop: 4, padding: 6 },
  segBtn: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  segText: { ...px(24) },
  chips: { flexGrow: 0, marginTop: 10 },
  chipsRow: { paddingHorizontal: PAD, gap: 8 },
  chip: { minHeight: 42, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingBottom: U, maxWidth: 260 },
  chipDot: { width: 12, height: 12 },
  chipText: { ...sys(14, 18, '500'), color: C.ink, flexShrink: 1 },
  searchBox: { height: 56, flexDirection: 'row', alignItems: 'center', gap: 8, marginHorizontal: PAD, marginTop: 10, paddingLeft: 14, paddingRight: 6 },
  search: { flex: 1, height: 48, color: C.ink, paddingVertical: 0, fontSize: 16, includeFontPadding: false, textAlignVertical: 'center', outlineStyle: 'none' },
  body: { padding: PAD, paddingTop: 14, paddingBottom: 30 },
  gridRow: { gap: GAP, marginBottom: GAP },
  emptyBox: { alignItems: 'center', paddingVertical: 40, gap: 12 },
  empty: { ...sys(15, 22), color: C.muted, textAlign: 'center', paddingHorizontal: 24 },
  asleep: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingVertical: 10, paddingHorizontal: 8, marginTop: 4 },
  sub: { ...sys(14, 19), color: C.muted },

  card: { padding: 2 * U, paddingBottom: 3 * U },
  cardChunky: { padding: 3 * U, paddingBottom: 5 * U },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 6, minHeight: 44 },
  title: { ...sys(14, 18, '500') },
  x: { width: 40, height: 44, alignItems: 'center', justifyContent: 'center' },
  thumbBox: { backgroundColor: C.bg, overflow: 'hidden', borderTopWidth: U, borderTopColor: C.outline, alignItems: 'center', justifyContent: 'center' },
  thumb: { width: '100%', height: '100%' },
  loading: { position: 'absolute', top: 0, left: 0, right: 0, height: 4, backgroundColor: C.orange },
  groupBar: { height: 4 },

  h: { fontSize: 20, color: C.muted, marginBottom: 4 },
  device: { paddingHorizontal: 10, paddingTop: 10, paddingBottom: 10 + U, marginBottom: 12 },
  deviceName: { ...sys(14, 20, '500'), color: C.muted, paddingHorizontal: 6, paddingBottom: 4 },
  remote: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 50, paddingHorizontal: 6 },
  remoteText: { ...sys(15, 20), color: C.ink, flex: 1 },

  menuRow: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 52, paddingHorizontal: 4 },
  menuText: { ...sys(16, 22, '500'), color: C.ink, flex: 1 },
  line: { height: U, backgroundColor: C.edge, marginTop: 6 },
  scrim: { flex: 1, backgroundColor: 'rgba(7,6,15,0.66)', justifyContent: 'center', padding: 16 },
  drawer: { maxHeight: '80%', backgroundColor: C.panel, borderTopWidth: U, borderTopColor: C.panelHi, paddingHorizontal: 16, paddingTop: 16 },
  sheet: { padding: 18, gap: 10, width: '100%', maxWidth: 520, alignSelf: 'center' },
  sheetTitle: { ...sys(17, 23, '500'), color: C.ink },
  wrapRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
  swatch: { width: 48, height: 48, borderWidth: 2 * U, borderColor: C.outline, alignItems: 'center', justifyContent: 'center' },
  swatchOn: { borderColor: C.ink },

  bottom: { flexDirection: 'row', justifyContent: 'center', gap: 20, paddingHorizontal: 16, paddingTop: 2 * U + 12, backgroundColor: C.panel },
  lineDark: { position: 'absolute', left: 0, right: 0, top: 0, height: U, backgroundColor: C.outline },
  lineLight: { position: 'absolute', left: 0, right: 0, top: U, height: U, backgroundColor: C.edge },
  barBtn: { flex: 1, maxWidth: 160 },
  plus: { minHeight: 52, alignItems: 'center', justifyContent: 'center', paddingBottom: U },
})
