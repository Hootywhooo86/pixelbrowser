// Bookmarks: search, folders you can fold away, tap to open, long-press to
// rename, move or delete.

import { useMemo, useState } from 'react'
import { View, Text, Pressable, FlatList, StyleSheet, Alert } from 'react-native'
import { useBookmarks, folders, renameBookmark, moveBookmark, removeBookmark } from './bookmarks'
import { PButton, Field } from './ui'
import { FullPage, Dialog, Chip, ListRow, SearchField, Empty, f } from './ScreenFrame'
import PixelIcon from './PixelIcon'
import SiteIcon, { hostOf } from './pixel/SiteIcon'
import { C, sys } from './theme'

export default function BookmarksScreen({ visible, onClose, onOpen }) {
  const items = useBookmarks()
  const [query, setQuery] = useState('')
  const [closed, setClosed] = useState({}) // folder -> folded
  const [editing, setEditing] = useState(null) // bookmark item

  // One flat list: a header row per folder, then its bookmarks (unless folded).
  const rows = useMemo(() => {
    const q = query.trim().toLowerCase()
    const hits = items.filter((b) => !q || `${b.title} ${b.url} ${b.folder}`.toLowerCase().includes(q))
    const out = []
    let folder = null
    for (const b of hits) {
      if (b.folder !== folder) {
        folder = b.folder
        out.push({ key: `f:${folder}`, folder, count: hits.filter((x) => x.folder === folder).length })
      }
      if (q || !closed[folder]) out.push({ key: b.id, b })
    }
    return out
  }, [items, query, closed])

  return (
    <FullPage visible={visible} onClose={onClose} title="Bookmarks">
      <SearchField style={f.pageSearch} value={query} onChangeText={setQuery} placeholder="Search bookmarks" />
      <FlatList
        data={rows}
        keyExtractor={(r) => r.key}
        contentContainerStyle={f.list}
        keyboardShouldPersistTaps="handled"
        initialNumToRender={16}
        renderItem={({ item: r }) =>
          r.folder ? (
            <Pressable onPress={() => setClosed((c) => ({ ...c, [r.folder]: !c[r.folder] }))} style={({ pressed }) => [st.folder, pressed && { backgroundColor: C.hover }]} accessibilityRole="button" accessibilityState={{ expanded: !closed[r.folder] || !!query }} accessibilityLabel={`${r.folder}, ${r.count} bookmarks`}>
              <PixelIcon name="folder" size={24} />
              <Text style={st.folderName} numberOfLines={1}>{r.folder}</Text>
              <Text style={f.rowSub}>{r.count}</Text>
              <PixelIcon name={closed[r.folder] && !query ? 'down' : 'up'} size={24} />
            </Pressable>
          ) : (
            <ListRow
              picture={<SiteIcon url={r.b.url} size={32} />}
              title={r.b.title || r.b.url}
              sub={hostOf(r.b.url)}
              onPress={() => onOpen(r.b.url)}
              onLongPress={() => setEditing(r.b)}
              hint="Long-press to rename, move or delete"
              actions={[{ icon: 'edit', label: `Edit ${r.b.title}`, onPress: () => setEditing(r.b) }]}
            />
          )
        }
        ListEmptyComponent={<Empty title={query ? 'No match' : 'No bookmarks yet'}>{query ? 'Try another word.' : 'Open a page and use Menu, then Bookmark, to keep it here.'}</Empty>}
      />
      <EditBookmark item={editing} onDone={() => setEditing(null)} />
    </FullPage>
  )
}

function EditBookmark({ item, onDone }) {
  const [title, setTitle] = useState('')
  const [folder, setFolder] = useState('')
  const [newFolder, setNewFolder] = useState('')
  const [shownFor, setShownFor] = useState(null)
  if (item && shownFor !== item.id) {
    setShownFor(item.id)
    setTitle(item.title || '')
    setFolder(item.folder)
    setNewFolder('')
  }
  if (!item) return null
  const save = () => {
    if (title.trim() && title !== item.title) renameBookmark(item.id, title)
    const target = newFolder.trim() || folder
    if (target !== item.folder) moveBookmark(item.id, target)
    onDone()
  }
  const remove = () =>
    Alert.alert('Delete bookmark?', item.title || item.url, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => (removeBookmark(item.id), onDone()) },
    ])
  return (
    <Dialog visible onClose={onDone} title="Edit bookmark">
      <Text style={f.rowSub}>Name</Text>
      <Field value={title} onChangeText={setTitle} placeholder="Name" accessibilityLabel="Name" />
      <Text style={f.rowSub}>Folder</Text>
      <View style={f.actions}>
        {folders().map((name) => (
          <Chip key={name} label={name} on={folder === name && !newFolder} onPress={() => (setFolder(name), setNewFolder(''))} />
        ))}
      </View>
      <Field value={newFolder} onChangeText={setNewFolder} placeholder="Or a new folder" accessibilityLabel="New folder" />
      <View style={[f.actions, { marginTop: 6 }]}>
        <PButton hot label="Save" onPress={save} />
        <PButton label="Cancel" onPress={onDone} />
        <View style={{ flex: 1 }} />
        <PButton tone="danger" label="Delete" onPress={remove} />
      </View>
    </Dialog>
  )
}

const st = StyleSheet.create({
  folder: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48, marginTop: 6, paddingHorizontal: 6 },
  folderName: { ...sys(16, 21, '600'), flex: 1, color: C.ink },
})
