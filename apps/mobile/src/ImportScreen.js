// Import bookmarks and passwords from Chrome, Brave, Edge and others.

import { useState } from 'react'
import { Modal, View, Text, ScrollView, StyleSheet, Alert } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { pickImportFile, readImport, importBookmarks, importPasswords, EXPORT_HELP } from './importer'
import { PButton, PHeader, PText, PCard, PProgress, ScreenHead } from './ui'
import { C, px, sys } from './theme'

export default function ImportScreen({ visible, onClose }) {
  const insets = useSafeAreaInsets()
  const [found, setFound] = useState(null) // readImport() result
  const [busy, setBusy] = useState(null) // { done, total }
  const [result, setResult] = useState(null)

  const reset = () => {
    setFound(null)
    setBusy(null)
    setResult(null)
  }
  const close = () => {
    if (busy) return
    reset()
    onClose()
  }

  const pick = async () => {
    try {
      setResult(null)
      const file = await pickImportFile()
      if (!file) return
      const info = readImport(file.text, file.name)
      if (info.kind === 'unknown') return Alert.alert("Couldn't read that file", 'Pick a bookmarks export (.html) or a passwords export (.csv).')
      setFound({ ...info, name: file.name })
    } catch (e) {
      Alert.alert("Couldn't open the file", String(e?.message || e))
    }
  }

  const run = async () => {
    const onProgress = (done, total) => setBusy({ done, total })
    setBusy({ done: 0, total: found.items.length })
    try {
      const res = found.kind === 'bookmarks' ? await importBookmarks(found.items, onProgress) : await importPasswords(found.items, onProgress)
      setResult({ kind: found.kind, ...res })
      setFound(null)
    } catch (e) {
      Alert.alert('Import stopped', String(e?.message || e))
    } finally {
      setBusy(null)
    }
  }

  const folderCount = found?.kind === 'bookmarks' ? new Set(found.items.map((b) => b.folder)).size : 0

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={close} statusBarTranslucent navigationBarTranslucent>
      <View style={[st.wrap, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
        <ScreenHead title="Import" onBack={close} />
        <ScrollView contentContainerStyle={st.body} keyboardShouldPersistTaps="handled">
          <Text style={st.lead}>Bring your bookmarks and passwords from Chrome, Brave, Edge, Firefox, Bitwarden, 1Password or LastPass. Everything stays on this phone, and passwords are stored encrypted.</Text>

          {!found && !busy && <PButton hot icon="import" label="Pick an export file" onPress={pick} style={{ alignSelf: 'flex-start' }} />}

          {found && !busy && (
            <PCard>
              <PText style={{ color: C.orangeText }}>{found.kind === 'bookmarks' ? 'Bookmarks found' : 'Passwords found'}</PText>
              <Text style={st.big}>{found.items.length.toLocaleString()}</Text>
              <Text style={st.muted} numberOfLines={1}>{found.name}</Text>
              {found.kind === 'bookmarks' && <Text style={st.muted}>In {folderCount} folder{folderCount === 1 ? '' : 's'}. Ones you already have are skipped.</Text>}
              {found.kind === 'passwords' && (
                <Text style={st.muted}>
                  {found.skipped ? `${found.skipped} rows without a website or password will be skipped. ` : ''}Logins you already have are skipped.
                </Text>
              )}
              <View style={st.row}>
                <PButton hot label="Import" onPress={run} />
                <PButton label="Cancel" onPress={reset} />
              </View>
            </PCard>
          )}

          {busy && (
            <PCard>
              <PText>Importing…</PText>
              <PProgress value={busy.total ? busy.done / busy.total : 0} />
              <Text style={st.muted}>{busy.done.toLocaleString()} of {busy.total.toLocaleString()}</Text>
            </PCard>
          )}

          {result && (
            <PCard color={C.teal}>
              <PText style={{ color: C.teal }}>Done</PText>
              <Text style={st.text}>
                Added {result.added.toLocaleString()} {result.kind === 'bookmarks' ? 'bookmarks' : 'passwords'}
                {result.skipped ? `, skipped ${result.skipped.toLocaleString()} you already had or couldn't use` : ''}.
              </Text>
              {result.kind === 'passwords' && <Text style={st.warn}>Now delete the .csv file from your Downloads and Drive. It isn't encrypted.</Text>}
              <PButton label="Import another file" onPress={pick} style={{ alignSelf: 'flex-start' }} />
            </PCard>
          )}

          <PHeader>How to export</PHeader>
          {EXPORT_HELP.map((h) => (
            <PCard key={h.title}>
              <Text style={st.helpTitle}>{h.title}</Text>
              {h.steps.map((s, i) => (
                <Text key={i} style={st.step}>
                  {'• '}
                  {s}
                </Text>
              ))}
            </PCard>
          ))}
        </ScrollView>
      </View>
    </Modal>
  )
}

const st = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: C.bg },
  body: { paddingHorizontal: 12, paddingTop: 4, paddingBottom: 48, gap: 12, width: '100%', maxWidth: 720, alignSelf: 'center' },
  lead: { ...sys(15, 22), color: C.ink },
  big: { ...px(32), color: C.ink },
  text: { ...sys(16, 22), color: C.ink },
  muted: { ...sys(14, 20), color: C.muted },
  warn: { ...sys(14, 20), color: C.orangeText },
  row: { flexDirection: 'row', gap: 10, marginTop: 4 },
  helpTitle: { ...sys(16, 21, '600'), color: C.ink },
  step: { ...sys(14, 20), color: C.muted },
})
