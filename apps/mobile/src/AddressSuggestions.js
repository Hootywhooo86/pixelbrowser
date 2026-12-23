// The list under the address bar while you type: open tabs, bookmarks,
// history and searches, ranked by suggest-core.js. Suggestions from the search
// engine are optional, never used in private tabs, and labelled.

import { memo, useEffect, useMemo, useRef, useState } from 'react'
import { View, Text, Pressable, ScrollView, StyleSheet, Keyboard, useWindowDimensions } from 'react-native'
import { getState, update, useStore } from './store'
import { buildIndex, suggestionRows, createLiveLookup, mayAskLive, hasLive, liveOn, engineName } from './suggest-core'
import { PSwitch } from './ui'
import PixelIcon from './PixelIcon'
import { C } from './theme'

// One index for the whole app. Records are only re-read when they changed.
let index = null
let stamp = ''

function currentStamp(records) {
  let n = 0
  let sum = 0
  for (const kind of ['history', 'bookmarks']) {
    const list = records[kind] || {}
    for (const id in list) {
      n++
      sum += list[id].updatedAt || 0
    }
  }
  return `${n}:${sum}`
}

/** Build the index ahead of time (call when the address bar gets focus). */
export function warmSuggestions() {
  const records = getState()?.records
  if (!records) return null
  const now = currentStamp(records)
  if (index && now === stamp) return index
  index = buildIndex({ history: Object.values(records.history || {}), bookmarks: Object.values(records.bookmarks || {}) })
  stamp = now
  return index
}

const ICON = { tab: 'tabs', bookmark: 'bookmark', history: 'reload', go: 'forward', search: 'search' }
const KIND = { tab: 'Open tab', bookmark: 'Bookmark', history: 'History' }

/**
 * onPick({ type: 'tab', id, url } | { type: 'open', url } | { type: 'search', text })
 * onFill(text) puts a row's text in the address bar to edit it.
 */
function AddressSuggestions({ query, tabs = [], isPrivate = false, activeId = null, onPick, onFill, style }) {
  // Read once when the list appears, so nothing is rebuilt while you type.
  const [pages] = useState(warmSuggestions)
  const engine = useStore((s) => s.searchEngine)
  const setting = useStore((s) => s.searchSuggestions)
  const kids = useStore((s) => !!s.kids?.on)
  const [live, setLive] = useState({ query: '', list: [] })
  const lookup = useRef(null)
  if (!lookup.current) lookup.current = createLiveLookup({ onResult: setLive })

  const q = String(query || '').trim()
  const state = { searchEngine: engine, searchSuggestions: setting, kids: { on: kids } }
  const allowed = mayAskLive(q, state, isPrivate)

  useEffect(() => {
    lookup.current.ask(q, state, isPrivate)
  }, [q, engine, setting, kids, isPrivate])
  useEffect(() => () => lookup.current.cancel(), [])

  // While the next answer is on its way, keep earlier words that still fit.
  const words = !allowed || !live.query ? NONE : live.query === q ? live.list : q.startsWith(live.query) ? live.list.filter((t) => t.toLowerCase().startsWith(q.toLowerCase())) : NONE
  const rows = useMemo(() => suggestionRows(pages, q, { tabs, isPrivate, activeId, live: words }), [pages, q, tabs, isPrivate, activeId, words.join('\n')])

  // Stay above the keyboard on small phones.
  const { height } = useWindowDimensions()
  const box = useRef(null)
  const [top, setTop] = useState(100)
  const [kbTop, setKbTop] = useState(() => Keyboard.metrics?.()?.screenY || 0)
  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', (e) => setKbTop(e?.endCoordinates?.screenY || 0))
    const hide = Keyboard.addListener('keyboardDidHide', () => setKbTop(0))
    return () => (show.remove(), hide.remove())
  }, [])
  const maxHeight = Math.max(156, Math.min(460, (kbTop || height) - top - 12))

  if (!rows.length) return null
  const firstLive = rows.findIndex((r) => r.source === 'live')

  return (
    <View
      ref={box}
      onLayout={() => box.current?.measureInWindow?.((x, y) => Number.isFinite(y) && y >= 0 && setTop(y))}
      style={[st.box, { maxHeight, borderColor: isPrivate ? C.purple : C.teal }, style]}
      accessibilityLabel="Suggestions"
    >
      <ScrollView keyboardShouldPersistTaps="always" keyboardDismissMode="none">
        {rows.map((r, i) => (
          <View key={r.key}>
            {i === firstLive && <Text style={st.from}>Suggestions from {engineName(engine)}</Text>}
            <Row r={r} engine={engine} onPick={onPick} onFill={onFill} />
          </View>
        ))}
      </ScrollView>
    </View>
  )
}

const NONE = []

function Row({ r, engine, onPick, onFill }) {
  const kind = r.type === 'search' ? 'search' : r.kind
  const sub = r.source === 'typed' ? `Search with ${engineName(engine)}` : kind === 'go' ? r.sub : r.type === 'search' ? r.sub : `${KIND[kind]} · ${r.sub}`
  const pick = () => {
    if (r.type === 'tab') onPick?.({ type: 'tab', id: r.id, url: r.url })
    else if (r.type === 'open') onPick?.({ type: 'open', url: r.url })
    else onPick?.({ type: 'search', text: r.text })
  }
  return (
    <View style={st.row}>
      <Pressable onPress={pick} style={({ pressed }) => [st.main, pressed && { backgroundColor: C.edge }]} accessibilityRole="button" accessibilityLabel={[r.type === 'search' ? `Search for ${r.title}` : r.title, sub].filter(Boolean).join(', ')}>
        <PixelIcon name={ICON[kind]} size={16} color={kind === 'tab' ? C.orange : r.type === 'search' ? C.muted : C.teal} />
        <View style={st.words}>
          <Text style={st.title} numberOfLines={1}>{r.title}</Text>
          {!!sub && <Text style={st.sub} numberOfLines={1}>{sub}</Text>}
        </View>
      </Pressable>
      {r.source !== 'typed' && kind !== 'go' && (
        <Pressable onPress={() => onFill?.(r.fill)} style={({ pressed }) => [st.fill, pressed && { backgroundColor: C.edge }]} accessibilityRole="button" accessibilityLabel={`Edit ${r.title} in the address bar`}>
          <PixelIcon name="back" size={16} color={C.muted} style={{ transform: [{ rotate: '45deg' }] }} />
        </Pressable>
      )}
    </View>
  )
}

export default memo(AddressSuggestions)

/**
 * Settings row (Settings → Search engines). Says plainly that typed text goes
 * to the search engine, and is locked off for engines without suggestions.
 */
export function SearchSuggestionsRow() {
  const state = useStore()
  const name = state.searchEngine === 'custom' ? 'Your custom search engine' : engineName(state.searchEngine)
  const can = hasLive(state.searchEngine)
  const kids = !!state.kids?.on
  const on = liveOn(state)
  const note = !can
    ? `${name} has no suggestions Bit Browser can use, so nothing is sent while you type. Your tabs, bookmarks and history are still suggested.`
    : kids
      ? 'Off while kids mode is on.'
      : `Sends what you type in the address bar to ${name} as you type, before you press Go. Never in private tabs, and never web addresses, emails, long numbers or anything that looks like a password.`
  return (
    <View style={st.setting}>
      <View style={{ flex: 1 }}>
        <Text style={st.settingTitle}>Search suggestions{can ? ` from ${name}` : ''}</Text>
        <Text style={st.settingNote}>{note}</Text>
      </View>
      <View style={st.switchBox}>
        <PSwitch value={on} disabled={!can || kids} onChange={(v) => update((s) => (s.searchSuggestions = v))} label={on ? 'ON' : 'OFF'} accessibilityLabel="Search suggestions" />
      </View>
    </View>
  )
}

const st = StyleSheet.create({
  box: { position: 'absolute', left: 8, right: 8, top: 0, backgroundColor: C.panel, borderWidth: 2, overflow: 'hidden', zIndex: 50, elevation: 12 },
  row: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: C.edge },
  main: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52, paddingLeft: 12, paddingRight: 8, paddingVertical: 6 },
  words: { flex: 1, minWidth: 0 },
  title: { color: C.ink, fontSize: 15, lineHeight: 20, includeFontPadding: false },
  sub: { color: C.muted, fontSize: 12, lineHeight: 16, includeFontPadding: false },
  fill: { width: 48, alignItems: 'center', justifyContent: 'center' },
  from: { color: C.muted, fontSize: 12, lineHeight: 16, paddingHorizontal: 12, paddingTop: 10, paddingBottom: 6, includeFontPadding: false },
  setting: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  settingTitle: { color: C.ink, fontSize: 15, lineHeight: 20 },
  settingNote: { color: C.muted, fontSize: 13, lineHeight: 18, marginTop: 2 },
  switchBox: { minWidth: 60, minHeight: 48, justifyContent: 'center' },
})
