// The new tab page (url 'bit://newtab'): the living scene with Bitter, the
// search box, shortcut tiles, Shields and level, something to continue
// reading, pinned and synced tabs, and this week's quests.

import { useState } from 'react'
import { View, Text, Pressable, ScrollView, StyleSheet, Alert, useWindowDimensions } from 'react-native'
import { useStore, update, getState } from './store'
import { useRecords, useSlice } from './select'
import { remoteTabs } from './sync'
import { progressOf } from './xp-core'
import { VoiceButton } from './voice'
import { Field, PButton, PHeader, PProgress } from './ui'
import PixelFrame, { U } from './pixel/PixelFrame'
import Scene from './pixel/Scene'
import { artUnit } from './pixel/PixelImage'
import { SCENE_SIZE } from './pixel/sprites'
import { useWorld } from './pixel/useWorld'
import MyWorldScreen from './MyWorldScreen'
import SiteIcon, { hostOf } from './pixel/SiteIcon'
import PixelIcon from './PixelIcon'
import { C, isDungeon, levelWord, px, sys } from './theme'

export const NEW_TAB_URL = 'bit://newtab'

export const DEFAULT_SHORTCUTS = [
  { title: 'DuckDuckGo', url: 'https://duckduckgo.com/' },
  { title: 'YouTube', url: 'https://m.youtube.com/' },
  { title: 'Gmail', url: 'https://mail.google.com/' },
  { title: 'Shippo', url: 'https://apps.goshippo.com/' },
  { title: 'GitHub', url: 'https://github.com/' },
  { title: 'Reddit', url: 'https://www.reddit.com/' },
]

const fmt = (n) => Number(n || 0).toLocaleString('en-US')

const shortcutsOf = (ntp) => (Array.isArray(ntp?.shortcuts) ? ntp.shortcuts : DEFAULT_SHORTCUTS)
const setShortcuts = (list) => update((s) => (s.ntp = { ...(s.ntp || {}), shortcuts: list.slice(0, 16) }))

function toUrl(text) {
  const t = String(text || '').trim()
  if (!t) return ''
  if (/^https?:\/\//i.test(t)) return t
  if (/^[^\s]+\.[^\s]{2,}$/.test(t)) return `https://${t}`
  return ''
}

// The picture's own pixels are about 2dp, but always a whole number of screen
// pixels, so the page is measured in them. Otherwise the search box would
// cover Bitter's feet on some screens.
const SCENE_U = artUnit('scene/day-back', 2)
const SEARCH_ROWS = 23 // how far the search box reaches into the picture
const CUT_ROWS = 82 // hidden at the top on short screens

/**
 * The page is made to start at the very top of the screen, under the status
 * bar, with the address bar hidden. paused: stop the scene, e.g. while a
 * sheet covers the page. Private tabs get a calm lake with no level, weather
 * or personal numbers.
 */
export default function NewTabPage({ onSearch, onSubmit, onOpen, pinnedTabs = [], onSelectTab, quests, paused = false, isPrivate = false }) {
  const { width: winW, height: winH } = useWindowDimensions()
  const ntp = useSlice('ntp')
  const aiEnabled = useStore((s) => s.aiEnabled)
  const showSynced = useStore((s) => s.ntpShowSynced !== false)
  const blocked = useStore((s) => (s.shields?.totals?.ads || 0) + (s.shields?.totals?.trackers || 0))
  const xpTotal = useStore((s) => s.xp?.total || 0)
  const streak = useStore((s) => s.xp?.streak || 0)
  useRecords('tabs')
  const later = useRecords('readlater')
  const [width, setWidth] = useState(winW)
  const [text, setText] = useState('')
  const [adding, setAdding] = useState(false)
  const [newUrl, setNewUrl] = useState('')
  const [visible, setVisible] = useState(true) // is the scene on screen?
  const [worldOpen, setWorldOpen] = useState(false)
  const animate = visible && !paused && !worldOpen
  const { time, world } = useWorld({ calm: isPrivate, on: !paused && !worldOpen })

  const shortcuts = shortcutsOf(ntp)
  const remote = showSynced && !isPrivate ? remoteTabs().filter((d) => d.tabs.length) : []
  const xp = progressOf(xpTotal)
  const next = (() => {
    if (isPrivate) return null
    const saved = later.filter((r) => r.data?.url && !r.data.readAt).sort((a, b) => b.data.addedAt - a.data.addedAt)[0]
    if (remote[0]) return { icon: 'sync', title: remote[0].tabs[0].title || hostOf(remote[0].tabs[0].url), sub: `Open on ${remote[0].deviceName || 'your other device'}`, url: remote[0].tabs[0].url }
    if (saved) return { icon: 'readinglist', title: saved.data.title || hostOf(saved.data.url), sub: 'In your reading list', url: saved.data.url }
    return null
  })()

  // On short or sideways screens show the lower part of the picture only.
  const short = winH < 600
  const sceneH = (SCENE_SIZE.h - (short ? CUT_ROWS : 0)) * SCENE_U
  const cols = width >= 700 ? 8 : 4
  const wide = width >= 700

  const addShortcut = () => {
    const url = toUrl(newUrl)
    if (!url) return Alert.alert('Add shortcut', 'Type a web address, like shippo.com.')
    setShortcuts([...shortcutsOf(getState().ntp).filter((x) => x.url !== url), { title: hostOf(url), url }])
    setNewUrl('')
    setAdding(false)
  }
  const removeShortcut = (sc) =>
    Alert.alert('Remove shortcut?', sc.title, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => setShortcuts(shortcutsOf(getState().ntp).filter((x) => x.url !== sc.url)) },
    ])

  return (
    <ScrollView
      style={st.wrap}
      contentContainerStyle={{ paddingBottom: 48 }}
      keyboardShouldPersistTaps="handled"
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      scrollEventThrottle={200}
      onScroll={(e) => setVisible(e.nativeEvent.contentOffset.y < sceneH - 40)}
    >
      <Scene time={time} width={width} height={sceneH} cut={short ? CUT_ROWS : 0} globe={!short} bitter="idle" animate={animate} world={world} />

      <View style={[st.body, wide && st.bodyWide]}>
        <PixelFrame variant="input" style={st.search}>
          <View style={st.searchIcon}>
            <PixelIcon name="search" size={24} />
          </View>
          {/* Typing happens in the address bar, where the suggestions are. */}
          <Pressable onPress={onSearch} style={st.searchTap} accessibilityRole="search" accessibilityLabel="Search or type a web address" accessibilityHint="Edit the address or search">
            <Text style={[st.input, !text && { color: C.muted }]} numberOfLines={1}>
              {text || (width < 380 ? 'Search or type an address' : width >= 560 && aiEnabled ? 'Search, type a web address, or ask Bitter' : 'Search or type a web address')}
            </Text>
          </Pressable>
          <VoiceButton onText={(t) => onSubmit(t)} onPartial={setText} />
        </PixelFrame>

        <View style={st.tiles}>
          {shortcuts.map((sc) => (
            <Tile key={sc.url} cols={cols} label={sc.title} onPress={() => onOpen(sc.url)} onLongPress={() => removeShortcut(sc)}>
              <SiteIcon url={sc.url} />
            </Tile>
          ))}
          {shortcuts.length < 16 && (
            <Tile cols={cols} label="Add" a11y="Add a shortcut" sunken onPress={() => setAdding(!adding)}>
              <PixelIcon name="plus" size={24} />
            </Tile>
          )}
        </View>
        {adding && (
          <View style={st.addRow}>
            <Field style={{ flex: 1 }} value={newUrl} onChangeText={setNewUrl} onSubmitEditing={addShortcut} placeholder="Web address, like shippo.com" keyboardType="url" autoFocus />
            <PButton hot label="Add" onPress={addShortcut} />
          </View>
        )}

        {ntp?.showStats !== false && !isPrivate && (
          <PixelFrame variant="panel" style={st.stats}>
            <View style={st.blocked} accessible accessibilityLabel={`${fmt(blocked)} ads and trackers blocked`}>
              <PixelIcon name="shield" size={32} />
              <View style={{ flex: 1 }}>
                <Text style={st.big} numberOfLines={1}>{fmt(blocked)}</Text>
                <Text style={st.small} numberOfLines={2}>{width < 380 ? 'ads, trackers blocked' : 'ads and trackers blocked'}</Text>
              </View>
            </View>
            <View style={st.statLine} />
            <Pressable style={st.level} onPress={() => setWorldOpen(true)} accessibilityRole="button" accessibilityLabel={`${levelWord()} ${xp.level}${streak ? `, ${streak} day streak` : ''}. Open my ${isDungeon() ? 'dungeon' : 'world'}`}>
              <Text style={[st.big, { color: C.orangeText }]} numberOfLines={1}>{levelWord()} {xp.level}</Text>
              <PProgress value={xp.pct} segments={10} color={C.orange} style={{ marginTop: 5 }} />
              <Text style={[st.small, { marginTop: 3 }]} numberOfLines={1}>{isDungeon() ? 'See my dungeon' : 'See my world'}</Text>
            </Pressable>
          </PixelFrame>
        )}

        {next && (
          <Row icon={next.icon} title={`Continue reading: ${next.title}`} sub={next.sub} arrow onPress={() => onOpen(next.url)} />
        )}

        {quests?.length > 0 && !isPrivate && (
          <>
            <PHeader>{isDungeon() ? 'Quest board' : "This week's quests"}</PHeader>
            <PixelFrame variant="panel" style={st.list}>
              {quests.slice(0, 3).map((q, i) => (
                <View key={q.id} style={[st.quest, i > 0 && st.line]}>
                  <PixelIcon name={q.done ? 'check' : 'trophy'} size={32} />
                  <View style={{ flex: 1, gap: 6 }}>
                    <Text style={st.questText} numberOfLines={2}>{q.title || q.label}</Text>
                    <PProgress value={q.goal ? Math.min(1, (q.progress || 0) / q.goal) : 0} segments={10} color={C.orange} />
                  </View>
                </View>
              ))}
            </PixelFrame>
          </>
        )}

        {pinnedTabs.length > 0 && (
          <>
            <PHeader>Pinned</PHeader>
            {pinnedTabs.map((t) => (
              <Row key={t.id} title={t.title || t.url} url={t.url} onPress={() => onSelectTab?.(t.id)} />
            ))}
          </>
        )}

        {remote.slice(0, 3).map((d, di) => {
          const tabs = d.tabs.slice(di === 0 ? 1 : 0, 6)
          if (!tabs.length) return null
          return (
            <View key={d.deviceName + di}>
              <Text style={st.device} accessibilityRole="header" numberOfLines={1}>On {d.deviceName || 'your other device'}</Text>
              {tabs.map((t, i) => (
                <Row key={i} title={t.title || t.url} url={t.url} onPress={() => onOpen(t.url)} />
              ))}
            </View>
          )
        })}
      </View>
      {isPrivate ? null : <MyWorldScreen visible={worldOpen} onClose={() => setWorldOpen(false)} />}
    </ScrollView>
  )
}

function Tile({ label, a11y, sunken, cols, onPress, onLongPress, children }) {
  return (
    <Pressable onPress={onPress} onLongPress={onLongPress} style={[st.tile, { width: `${100 / cols}%` }]} accessibilityRole="button" accessibilityLabel={a11y || label} accessibilityHint={onLongPress ? 'Long-press to remove' : undefined}>
      {({ pressed }) => (
        <>
          <PixelFrame variant={sunken ? 'input' : 'card'} pressed={pressed} style={st.tileFrame}>
            {children}
          </PixelFrame>
          <Text style={st.tileText} numberOfLines={1}>{label}</Text>
        </>
      )}
    </Pressable>
  )
}

function Row({ title, sub, url, icon, arrow, onPress }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [st.row, pressed && { backgroundColor: C.hover }]} accessibilityRole="button">
      {icon ? <PixelIcon name={icon} size={32} /> : <SiteIcon url={url} />}
      <View style={{ flex: 1 }}>
        <Text style={st.rowTitle} numberOfLines={1}>{title}</Text>
        {sub ? <Text style={st.small} numberOfLines={1}>{sub}</Text> : null}
      </View>
      {arrow ? <PixelIcon name="forward" size={24} /> : null}
    </Pressable>
  )
}

const st = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: C.bg },
  body: { marginTop: -SEARCH_ROWS * SCENE_U, paddingHorizontal: 14, width: '100%', maxWidth: 560, alignSelf: 'center' },
  bodyWide: { maxWidth: 760 },
  search: { height: 64, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8 },
  searchIcon: { width: 44, alignItems: 'center' },
  searchTap: { flex: 1, height: 56, justifyContent: 'center' },
  input: { color: C.ink, fontSize: 17, lineHeight: 24, includeFontPadding: false },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 14, marginTop: 16, marginHorizontal: -8 },
  tile: { alignItems: 'center', gap: 6, paddingHorizontal: 4 },
  tileFrame: { width: 64, height: 64, alignItems: 'center', justifyContent: 'center' },
  tileText: { ...sys(13, 17, '500'), color: C.ink, textAlign: 'center', maxWidth: '100%' },
  addRow: { flexDirection: 'row', gap: 8, marginTop: 16, alignItems: 'center' },
  stats: { flexDirection: 'row', alignItems: 'center', minHeight: 76, marginTop: 16, paddingHorizontal: 16, paddingVertical: 10 },
  blocked: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 },
  big: { ...px(26), color: C.tealText },
  small: { ...sys(13, 17), color: C.muted },
  statLine: { width: U, alignSelf: 'stretch', marginVertical: 4, marginHorizontal: 12, backgroundColor: C.edge },
  level: { width: 112, minHeight: 56, justifyContent: 'center' },
  list: { paddingHorizontal: 12, paddingVertical: 4 },
  line: { borderTopWidth: U, borderTopColor: C.hover },
  quest: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  questText: { ...sys(15, 20), color: C.ink },
  device: { ...sys(14, 20, '500'), color: C.muted, marginTop: 20, marginBottom: 4, paddingHorizontal: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, marginTop: 8, paddingHorizontal: 6, paddingVertical: 4 },
  rowTitle: { ...sys(15, 20, '500'), color: C.ink },
})
