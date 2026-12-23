// Notes: clips and notes, grouped by Space, with search, edit, share and delete.

import { useMemo, useState } from 'react'
import { View, Text, Pressable, FlatList, StyleSheet, Alert, Share, ScrollView } from 'react-native'
import { useNotes, addNote, updateNote, removeNote } from './notes'
import { useStore } from './store'
import { useSlice } from './select'
import { PButton, Field, IconButton } from './ui'
import { FullPage, Dialog, Chip, SearchField, Empty, f } from './ScreenFrame'
import PixelFrame from './pixel/PixelFrame'
import { hostOf } from './pixel/SiteIcon'
import { C } from './theme'

export default function NotesScreen({ visible, onClose, onOpen }) {
  const spaces = useSlice('spaces') || []
  const activeSpace = useStore((s) => s.activeSpace || 'personal')
  const [space, setSpace] = useState(null) // null = all spaces
  const notes = useNotes(space)
  const [query, setQuery] = useState('')
  const [editing, setEditing] = useState(null) // { id?, text }

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    return notes.filter((n) => !q || `${n.text} ${n.title} ${n.url}`.toLowerCase().includes(q))
  }, [notes, query])
  const spaceName = (id) => spaces.find((x) => x.id === id)?.name || id

  const save = () => {
    const text = editing.text.trim()
    if (editing.id) updateNote(editing.id, { text })
    else if (text) addNote({ text, space: space || activeSpace })
    setEditing(null)
  }

  return (
    <FullPage visible={visible} onClose={onClose} title="Notes" right={<PButton small hot icon="plus" label="New" onPress={() => setEditing({ text: '' })} style={{ marginRight: 8 }} />}>
      <SearchField style={f.pageSearch} value={query} onChangeText={setQuery} placeholder="Search notes" />
      {spaces.length > 1 && (
        <ScrollView horizontal style={{ flexGrow: 0 }} contentContainerStyle={{ paddingHorizontal: 12, paddingBottom: 8, gap: 8 }} showsHorizontalScrollIndicator={false}>
          {[{ id: null, name: 'All' }, ...spaces].map((sp) => (
            <Chip key={sp.id || 'all'} label={sp.name} on={space === sp.id} onPress={() => setSpace(sp.id)} />
          ))}
        </ScrollView>
      )}
      <FlatList
        data={shown}
        keyExtractor={(n) => n.id}
        contentContainerStyle={f.list}
        keyboardShouldPersistTaps="handled"
        renderItem={({ item: n }) => (
          <PixelFrame variant="panel" style={st.card}>
            <Pressable onPress={() => setEditing({ id: n.id, text: n.text })} style={({ pressed }) => [st.main, pressed && { backgroundColor: C.hover }]} accessibilityRole="button" accessibilityHint="Tap to edit">
              <Text style={f.text} numberOfLines={6}>{n.text || n.title || hostOf(n.url)}</Text>
            </Pressable>
            <View style={st.meta}>
              <Text style={[f.rowSub, { flex: 1 }]} numberOfLines={1}>
                {[n.url && (n.title || hostOf(n.url)), !space && spaces.length > 1 && spaceName(n.space), new Date(n.editedAt).toLocaleDateString()].filter(Boolean).join(' · ')}
              </Text>
              {!!n.url && <IconButton icon="link" label="Open the page this came from" onPress={() => onOpen?.(n.url)} />}
              <IconButton icon="share" label="Share note" onPress={() => Share.share({ message: [n.text, n.url].filter(Boolean).join('\n\n') })} />
              <IconButton icon="trash" label="Delete note" onPress={() => Alert.alert('Delete note?', '', [{ text: 'Cancel', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: () => removeNote(n.id) }])} />
            </View>
          </PixelFrame>
        )}
        ListEmptyComponent={<Empty title={query ? 'No match' : 'No notes yet'}>{query ? 'Try another word.' : 'Highlight text on a page and choose "Save to notes", use Menu, then Save page to notes, or tap New.'}</Empty>}
      />
      <Dialog visible={!!editing} onClose={() => setEditing(null)} title={editing?.id ? 'Edit note' : 'New note'}>
        <Field value={editing?.text || ''} onChangeText={(t) => setEditing((e) => ({ ...e, text: t }))} multiline autoFocus style={{ minHeight: 180 }} placeholder="Write anything…" autoCapitalize="sentences" autoCorrect accessibilityLabel="Note" />
        <View style={f.actions}>
          <PButton hot label="Save" onPress={save} />
          <PButton label="Cancel" onPress={() => setEditing(null)} />
        </View>
      </Dialog>
    </FullPage>
  )
}

const st = StyleSheet.create({
  card: { marginBottom: 8, paddingHorizontal: 6, paddingTop: 6, paddingBottom: 6 },
  main: { minHeight: 48, justifyContent: 'center', paddingHorizontal: 8, paddingTop: 6, paddingBottom: 4 },
  meta: { flexDirection: 'row', alignItems: 'center', paddingLeft: 8 },
})
