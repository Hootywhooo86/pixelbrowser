// Settings → Downloads: files saved from web pages.

import { useState } from 'react'
import { View, Text, Alert, Platform, ScrollView, Share } from 'react-native'
import { useDownloads, openDownload, shareDownload, deleteDownload, formatSize, isPdf, openPdf, printDownload, saveToPhone, useDownloadLog } from './downloads'
import { PButton, PText, PCard, PProgress, IconButton } from './ui'
import { Empty, f } from './ScreenFrame'
import PixelIcon from './PixelIcon'
import { C, sys } from './theme'

// The copy in the phone's Downloads is a separate file: ask before deleting that too.
const remove = (d) => {
  if (!d.shared) return run(() => deleteDownload(d.id))
  Alert.alert(`Delete ${d.filename}?`, "There's also a copy in your phone's Downloads folder.", [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Keep the copy', onPress: () => run(() => deleteDownload(d.id)) },
    { text: 'Delete both', style: 'destructive', onPress: () => run(() => deleteDownload(d.id, { everywhere: true })) },
  ])
}

const run = (fn) => fn().catch((e) => Alert.alert("Couldn't do that", String(e?.message || e)))

/**
 * The downloads list. Inside Settings it's part of the page's scroll view;
 * on its own (Menu → Downloads) pass `scroll` so it scrolls and has padding.
 */
export default function DownloadsScreen({ scroll = false, bottomInset = 0, onSend }) {
  const body = (
    <>
      <DownloadsList onSend={onSend} />
      <TroubleshootLog />
    </>
  )
  if (!scroll) return body
  return (
    <ScrollView contentContainerStyle={[f.list, { paddingBottom: 24 + bottomInset }]} keyboardShouldPersistTaps="handled">
      {body}
    </ScrollView>
  )
}

// What sites did when you tapped download buttons: helps explain a download
// that didn't happen. In memory only; shared only if you tap Share.
function TroubleshootLog() {
  const log = useDownloadLog()
  const [open, setOpen] = useState(false)
  if (!log.length) return null
  const text = log.map((e) => `${new Date(e.at).toLocaleTimeString()}  ${e.what}  ${e.url}${e.page ? `  (on ${e.page})` : ''}`).join('\n')
  return (
    <View style={{ marginTop: 18, gap: 8 }}>
      <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
        <PText style={{ color: C.muted, flex: 1 }}>Download log</PText>
        <PButton small label={open ? 'Hide' : 'Show'} onPress={() => setOpen(!open)} />
        <PButton small label="Share" onPress={() => Share.share({ message: `Bit Browser download log\n\n${text}` }).catch(() => {})} />
      </View>
      {open && <Text style={{ ...sys(12, 17), color: C.muted }} selectable>{text}</Text>}
    </View>
  )
}

function DownloadsList({ onSend }) {
  const list = useDownloads()
  if (!list.length) return <Empty title="No downloads yet">Tap a file link on a web page (a shipping label PDF, an APK, a ZIP) and it's saved here. PDFs open in the viewer.</Empty>
  return (
    <View style={{ gap: 8 }}>
      {list.map((d) => {
        const pct = Math.round((d.progress || 0) * 100)
        const status =
          d.status === 'downloading' ? `Downloading… ${d.progress ? `${pct}%` : ''}` : d.status === 'failed' ? `Failed${d.error ? `: ${d.error}` : ''}` : [formatSize(d.size) || 'Done', d.private ? 'Private: deleted when the app closes' : d.shared ? "Also in your phone's Downloads" : ''].filter(Boolean).join(' · ')
        const pdf = isPdf(d)
        return (
          <PCard key={d.id}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <PixelIcon name={d.status === 'failed' ? 'warning' : pdf ? 'pdf' : 'downloads'} size={32} />
              <View style={{ flex: 1 }}>
                <Text style={f.rowTitle} numberOfLines={2}>{d.filename}</Text>
                <Text style={[f.rowSub, d.status === 'failed' && { color: C.pink }]} numberOfLines={2}>{status}</Text>
              </View>
              <IconButton icon={d.status === 'downloading' ? 'close' : 'trash'} label={`${d.status === 'downloading' ? 'Cancel' : 'Delete'} ${d.filename}`} onPress={() => remove(d)} />
            </View>
            {d.status === 'downloading' && <PProgress value={Math.max(d.progress || 0, 0.04)} segments={24} />}
            {d.status === 'done' && (
              <View style={f.actions}>
                {pdf && <PButton small hot label="View" onPress={() => openPdf(d)} />}
                {pdf && <PButton small icon="print" label="Print" onPress={() => run(() => printDownload(d))} />}
                <PButton small hot={!pdf} label={pdf ? 'Open with' : 'Open'} onPress={() => run(() => openDownload(d))} />
                <PButton small icon="share" label="Share" onPress={() => run(() => shareDownload(d))} />
                {onSend && <PButton small icon="send" label="Send to device" onPress={() => onSend(d)} />}
                {Platform.OS === 'android' && !d.shared && <PButton small icon="downloads" label="Save to phone" onPress={() => run(async () => (await saveToPhone(d)) && Alert.alert('Saved', `${d.filename} is saved on your phone.`))} />}
              </View>
            )}
          </PCard>
        )
      })}
    </View>
  )
}
