// Command bar: type ">" in the address bar to jump to a tab, bookmark, page
// you've visited, a setting, or run an action (print, pin, reader mode…).
//
// The app calls onAction(id, arg):
//   'tab' (tab id) · 'open' (url) · 'settings' (settings page id) · or one of
//   the ACTIONS ids below (no arg).

import { memo, useMemo } from 'react'
import { View, Text, Pressable, FlatList, StyleSheet, Keyboard } from 'react-native'
import { useRecords } from './select'
import { useBookmarks } from './bookmarks'
import PixelIcon from './PixelIcon'
import PixelFrame from './pixel/PixelFrame'
import { IconButton } from './ui'
import { C, px, sys } from './theme'

export const ACTIONS = [
  { id: 'newTab', title: 'New tab', icon: 'newtab', words: 'open' },
  { id: 'newPrivateTab', title: 'New private tab', icon: 'private', words: 'incognito' },
  { id: 'find', title: 'Find in page', icon: 'find', words: 'search text' },
  { id: 'reader', title: 'Reader mode', icon: 'reader', words: 'article read' },
  { id: 'readLater', title: 'Read later', icon: 'later', words: 'save reading list' },
  { id: 'translate', title: 'Translate page', icon: 'translate', words: 'language' },
  { id: 'print', title: 'Print page', icon: 'print', words: 'paper' },
  { id: 'savePdf', title: 'Save page as PDF', icon: 'pdf', words: 'download' },
  { id: 'pin', title: 'Pin / unpin this tab', icon: 'pin', words: 'keep' },
  { id: 'bookmark', title: 'Bookmark this page', icon: 'star', words: 'favourite favorite save' },
  { id: 'saveNote', title: 'Save page to notes', icon: 'clip', words: 'clip note' },
  { id: 'askBitter', title: 'Ask Bitter', icon: 'bitter', words: 'ai question summarize' },
  { id: 'takeOver', title: 'Let Bitter take over', icon: 'takeover', words: 'agent' },
  { id: 'packages', title: 'Packages', icon: 'packages', words: 'tracking shipping parcel' },
  { id: 'devices', title: 'Devices', icon: 'devices', words: 'computer phone pick up where you left off' },
  { id: 'sendTab', title: 'Send this tab to another device', icon: 'send', words: 'computer phone' },
  { id: 'routines', title: 'Bitter routines', icon: 'routines', words: 'ai repeat job' },
  { id: 'shipping', title: 'Shipping desk', icon: 'print', words: 'labels invoices shippo orders' },
  { id: 'notes', title: 'Notes', icon: 'notes', words: 'clips' },
  { id: 'readingList', title: 'Reading list', icon: 'readinglist', words: 'read later offline' },
  { id: 'bookmarks', title: 'Bookmarks', icon: 'bookmarks', words: '' },
  { id: 'history', title: 'History', icon: 'history', words: 'visited' },
  { id: 'downloads', title: 'Downloads', icon: 'downloads', words: 'files pdf' },
  { id: 'reopenClosed', title: 'Reopen closed tab', icon: 'undo', words: 'undo' },
  { id: 'thisSite', title: 'This site settings', icon: 'site', words: 'permissions camera desktop' },
  { id: 'qr', title: 'QR code for this page', icon: 'qr', words: 'share scan' },
  { id: 'scanQr', title: 'Scan QR code', icon: 'scan', words: 'camera barcode' },
  { id: 'hideElement', title: 'Hide part of this page', icon: 'hide', words: 'block element annoying banner popup' },
  { id: 'homeScreen', title: 'Add to home screen', icon: 'addhome', words: 'shortcut icon app' },
  { id: 'desktopSite', title: 'Desktop / mobile site', icon: 'desktop', words: '' },
  { id: 'fillBusiness', title: 'Fill business details', icon: 'briefcase', words: 'form address company' },
  { id: 'backup', title: 'Back up everything', icon: 'backup', words: 'export restore' },
  { id: 'panic', title: 'Panic: wipe private tabs', icon: 'panic', words: 'clear history' },
  { id: 'settings', title: 'Settings', icon: 'settings', words: 'preferences' },
]

// Settings pages (ids match SettingsScreen's sections).
export const SETTINGS_PAGES = [
  ['shields', 'Shields and privacy'], ['ai', 'Bitter AI'], ['sync', 'Sync'], ['family', '128bit family'],
  ['search', 'Search engines'], ['homepage', 'Homepage'], ['report', 'Privacy report'], ['sites', 'Site settings'],
  ['downloads', 'Downloads'], ['default', 'Default browser'], ['tabs', 'Tabs and tab groups'], ['media', 'Media'],
  ['appearance', 'Themes and sounds'], ['ntp', 'New tab page'], ['a11y', 'Accessibility / text size'], ['languages', 'Languages'],
  ['passwords', 'Bit Password Manager'], ['autofill', 'Autofill services'], ['cards', 'Payment methods'], ['addresses', 'Addresses'],
  ['business', 'Business details'], ['about', 'About Bit Browser / updates'], ['crash', 'Crash reports'],
].map(([id, title]) => ({ id, title }))

/** Score how well `q` matches `text`: 0 = no match. Whole-word and prefix hits rank higher than scattered letters. */
export function matchScore(q, text, scatter = true) {
  const t = String(text || '').toLowerCase()
  if (!q) return 1
  const i = t.indexOf(q)
  if (i === 0) return 100
  if (i > 0) return /\W/.test(t[i - 1]) ? 80 : 60
  if (!scatter || q.length < 2) return 0
  // Letters in order, close together (e.g. "rdm" → "reader mode").
  let pos = 0
  let start = -1
  for (const ch of q) {
    pos = t.indexOf(ch, pos)
    if (pos < 0) return 0
    if (start < 0) start = pos
    pos++
  }
  return pos - start <= q.length * 2 ? 20 : 0
}

const hostOf = (url) => {
  try {
    return new URL(url).host
  } catch {
    return ''
  }
}

function CommandBar({ query, tabs = [], onAction, onClose }) {
  const q = String(query || '').replace(/^>\s*/, '').trim().toLowerCase()
  const bookmarks = useBookmarks()
  const history = useRecords('history')

  const results = useMemo(() => {
    const out = []
    const add = (kind, item, score, bonus = 0) => score > 0 && out.push({ kind, score: score + bonus, ...item })
    for (const a of ACTIONS) add('action', { key: `a:${a.id}`, title: a.title, sub: 'Action', icon: a.icon, action: a.id }, Math.max(matchScore(q, a.title), matchScore(q, a.words, false) * 0.8), 5)
    for (const t of tabs) add('tab', { key: `t:${t.id}`, title: t.title || 'New tab', sub: `${t.private ? 'Private tab' : 'Open tab'} · ${hostOf(t.url)}`, icon: 'tabs', action: 'tab', arg: t.id }, Math.max(matchScore(q, t.title), matchScore(q, t.url, false)), 3)
    for (const b of bookmarks) add('bookmark', { key: `b:${b.id}`, title: b.title || b.url, sub: `Bookmark · ${hostOf(b.url)}`, icon: 'bookmarks', action: 'open', arg: b.url }, Math.max(matchScore(q, b.title), matchScore(q, b.url, false)))
    if (q)
      for (const r of history.slice(-800))
        add('history', { key: `h:${r.id}`, title: r.data.title || r.data.url, sub: `History · ${hostOf(r.data.url)}`, icon: 'history', action: 'open', arg: r.data.url }, Math.max(matchScore(q, r.data.title), matchScore(q, r.data.url, false)), -5)
    for (const p of SETTINGS_PAGES) add('settings', { key: `s:${p.id}`, title: p.title, sub: 'Settings', icon: 'settings', action: 'settings', arg: p.id }, matchScore(q, p.title))
    return out.sort((a, b) => b.score - a.score).slice(0, q ? 40 : 14)
  }, [q, tabs, bookmarks, history.length])

  const run = (r) => {
    Keyboard.dismiss()
    onAction?.(r.action, r.arg)
    onClose?.()
  }

  return (
    <PixelFrame variant="panel" style={st.box} accessibilityLabel="Command bar">
      <View style={st.head}>
        <Text style={st.headText} numberOfLines={1}>{q ? `> ${q}` : 'Type a tab, page, setting or action'}</Text>
        <IconButton icon="close" label="Close command bar" onPress={onClose} />
      </View>
      <FlatList
        data={results}
        keyExtractor={(r) => r.key}
        keyboardShouldPersistTaps="always"
        renderItem={({ item: r, index }) => (
          <Pressable onPress={() => run(r)} style={({ pressed }) => [st.row, ((index === 0 && q) || pressed) && { backgroundColor: C.hover }]} accessibilityRole="button" accessibilityLabel={`${r.title}, ${r.sub}`}>
            <PixelIcon name={r.icon} size={32} />
            <View style={{ flex: 1 }}>
              <Text style={st.title} numberOfLines={1}>{r.title}</Text>
              <Text style={st.sub} numberOfLines={1}>{r.sub}</Text>
            </View>
          </Pressable>
        )}
        ListEmptyComponent={<Text style={st.empty}>Nothing matches “{q}”.</Text>}
      />
    </PixelFrame>
  )
}

export default memo(CommandBar)

/** The first result's action for the current query — run it when the user presses Go. */
export function firstResult(query, tabs = []) {
  const q = String(query || '').replace(/^>\s*/, '').trim().toLowerCase()
  if (!q) return null
  let best = null
  for (const a of ACTIONS) {
    const s = Math.max(matchScore(q, a.title), matchScore(q, a.words, false) * 0.8) + 5
    if (s > 5 && (!best || s > best.s)) best = { s, action: a.id }
  }
  for (const t of tabs) {
    const s = Math.max(matchScore(q, t.title), matchScore(q, t.url, false)) + 3
    if (s > 3 && (!best || s > best.s)) best = { s, action: 'tab', arg: t.id }
  }
  for (const p of SETTINGS_PAGES) {
    const s = matchScore(q, p.title)
    if (s > 0 && (!best || s > best.s)) best = { s, action: 'settings', arg: p.id }
  }
  return best
}

const st = StyleSheet.create({
  box: { position: 'absolute', left: 8, right: 8, top: 0, maxHeight: 420, paddingHorizontal: 6, paddingTop: 6, paddingBottom: 8, zIndex: 50, elevation: 12 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 10, minHeight: 48 },
  headText: { flex: 1, ...px(20), color: C.muted },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 10, minHeight: 56, borderTopWidth: 2, borderTopColor: C.hover },
  title: { ...sys(16, 21, '500'), color: C.ink },
  sub: { ...sys(13, 17), color: C.muted },
  empty: { ...sys(15, 21), color: C.muted, padding: 16, textAlign: 'center' },
})
