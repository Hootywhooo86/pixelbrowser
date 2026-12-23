// History: everything you visited (not private tabs), newest first and
// grouped by day, with search, delete one, and clear by time range.

import { useMemo, useState } from 'react'
import { View, Text, Pressable, FlatList, StyleSheet, Alert } from 'react-native'
import { liveRecords, putRecord, putRecords } from './store'
import { useRecords } from './select'
import { PButton, PHeader, IconButton } from './ui'
import { FullPage, SearchField, Empty, f } from './ScreenFrame'
import SiteIcon, { hostOf } from './pixel/SiteIcon'
import { C } from './theme'
import { clearTabStates } from './tab-state'

const startOfDay = (t) => new Date(t).setHours(0, 0, 0, 0)

function dayLabel(t) {
  const today = startOfDay(Date.now())
  const day = startOfDay(t)
  if (day === today) return 'Today'
  if (day === today - 86400000) return 'Yesterday'
  return new Date(t).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: day < today - 300 * 86400000 ? 'numeric' : undefined })
}

const timeOf = (t) => new Date(t).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })

/** Delete history visited at or after `since` (ms). */
export function clearHistorySince(since) {
  const gone = liveRecords('history').filter((r) => (r.data?.visitedAt || r.updatedAt) >= since)
  if (gone.length) putRecords('history', gone.map((r) => ({ id: r.id, data: null, deleted: true })))
  clearTabStates()
}

export default function HistoryScreen({ visible, onClose, onOpen }) {
  const records = useRecords('history')
  const count = records.length
  const [query, setQuery] = useState('')

  const rows = useMemo(() => {
    if (!visible) return []
    const q = query.trim().toLowerCase()
    const items = records
      .filter((r) => r.data?.url && (!q || `${r.data.title} ${r.data.url}`.toLowerCase().includes(q)))
      .map((r) => ({ id: r.id, url: r.data.url, title: r.data.title || r.data.url, at: r.data.visitedAt || r.updatedAt }))
      .sort((a, b) => b.at - a.at)
    const out = []
    let day = null
    for (const it of items) {
      const d = startOfDay(it.at)
      if (d !== day) {
        day = d
        out.push({ key: `d:${d}`, label: dayLabel(it.at) })
      }
      out.push({ key: it.id, it })
    }
    return out
  }, [visible, query, records])

  const clear = () =>
    Alert.alert('Clear browsing history', 'Delete history from your devices for…', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Last hour', onPress: () => clearHistorySince(Date.now() - 3600000) },
      { text: 'Today', onPress: () => clearHistorySince(startOfDay(Date.now())) },
      { text: 'All time', style: 'destructive', onPress: () => clearHistorySince(0) },
    ])

  return (
    <FullPage visible={visible} onClose={onClose} title="History" right={<PButton small icon="trash" label="Clear" onPress={clear} disabled={!count} style={{ marginRight: 8 }} />}>
      <SearchField style={f.pageSearch} value={query} onChangeText={setQuery} placeholder="Search history" />
      <FlatList
        data={rows}
        keyExtractor={(r) => r.key}
        contentContainerStyle={f.list}
        keyboardShouldPersistTaps="handled"
        initialNumToRender={20}
        maxToRenderPerBatch={30}
        windowSize={7}
        removeClippedSubviews
        renderItem={({ item: r }) =>
          r.label ? (
            <PHeader>{r.label}</PHeader>
          ) : (
            <View style={st.row}>
              <Pressable onPress={() => onOpen(r.it.url)} style={({ pressed }) => [st.main, pressed && { backgroundColor: C.hover }]} accessibilityRole="button" accessibilityLabel={`${r.it.title}, ${hostOf(r.it.url)}, ${timeOf(r.it.at)}`}>
                <SiteIcon url={r.it.url} size={32} />
                <View style={{ flex: 1 }}>
                  <Text style={f.rowTitle} numberOfLines={1}>{r.it.title}</Text>
                  <Text style={f.rowSub} numberOfLines={1}>{`${timeOf(r.it.at)} · ${hostOf(r.it.url)}`}</Text>
                </View>
              </Pressable>
              <IconButton icon="close" label={`Delete ${r.it.title} from history`} onPress={() => putRecord('history', r.it.id, null, { deleted: true })} />
            </View>
          )
        }
        ListEmptyComponent={<Empty title={query ? 'No match' : 'No history yet'}>{query ? 'Nothing in your history matches.' : 'Pages you visit show up here. Private tabs are never saved.'}</Empty>}
      />
    </FullPage>
  )
}

const st = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', backgroundColor: C.panel, borderBottomWidth: 2, borderBottomColor: C.hover, paddingRight: 4 },
  main: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 60, paddingHorizontal: 12, paddingVertical: 6 },
})
