// Send to device: the "Send to…" sheet, the "Tab from Phone: Open / Dismiss"
// bar, and the Devices screen (waiting, pick up where you left off, sent).
// Nothing received opens or saves until it's tapped here.

import { useState } from 'react'
import { Modal, View, Text, Pressable, ScrollView, StyleSheet } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import ScreenFrame, { Note, Label, f } from './ScreenFrame'
import { PButton, PText } from './ui'
import PixelIcon from './PixelIcon'
import { useStore } from './store'
import { isKidsMode } from './kids'
import { C, px } from './theme'
import { useDeviceLink, checkLink, sendTabTo, sendFileTo, pickAndSendFile, cancelSend, dismissItem, openItem, saveItem, recentElsewhere, linkUrl, SENT_TEXT, LINK } from './device-link'

const LIMIT = `${LINK.FILE_BYTES / 1024 / 1024} MB`
const hostOf = (url) => {
  try {
    return new URL(url).host
  } catch {
    return ''
  }
}
const sizeText = (n) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`)
const ago = (t) => {
  const min = Math.max(0, Math.round((Date.now() - t) / 60000))
  if (min < 1) return 'just now'
  if (min < 60) return `${min} min ago`
  if (min < 1440) return `${Math.round(min / 60)} h ago`
  return new Date(t).toLocaleDateString()
}

function NoDevices({ on }) {
  return <Note>{on ? 'No other devices yet. Open an up-to-date Bit Browser on your computer, using the same sync code.' : 'Turn on sync in Settings, then join it from your computer with the same 24 words.'}</Note>
}

/** Can this tab be sent at all? Use it to show or hide the menu item. */
export const canSend = (tab) => !!linkUrl(tab?.url)

/**
 * "Send to…" sheet. `item` is { tab } or { file: { path, filename } }, or
 * null when closed. onDone gets a short message to show.
 */
export function SendSheet({ item, browser, onClose, onDone }) {
  const insets = useSafeAreaInsets()
  const { on, devices } = useDeviceLink()
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const tab = item?.tab
  const name = tab ? tab.title || tab.url : item?.file?.filename

  const close = () => {
    setError('')
    onClose()
  }
  const send = async (to) => {
    setBusy(to)
    setError('')
    try {
      const said = tab ? await sendTabTo(to, tab, browser) : await sendFileTo(to, item.file)
      close()
      onDone?.(said)
    } catch (err) {
      setError(String(err?.message || err))
    } finally {
      setBusy('')
    }
  }

  return (
    <Modal visible={!!item} transparent animationType="slide" onRequestClose={close} statusBarTranslucent navigationBarTranslucent>
      <Pressable style={st.scrim} onPress={close} accessibilityLabel="Close">
        <Pressable style={[st.sheet, { paddingBottom: 14 + insets.bottom }]} onPress={() => {}} accessible={false}>
          <PText style={st.title}>{tab ? 'Send this tab to' : 'Send this file to'}</PText>
          <Text style={f.rowSub} numberOfLines={2}>{name}</Text>
          {!!tab?.private && <Text style={[f.rowSub, { color: C.orange }]}>This is a private tab. Its address goes, encrypted, to the device you pick, and opens in a private tab there.</Text>}
          <ScrollView style={{ maxHeight: 300 }} contentContainerStyle={{ gap: 8 }}>
            {devices.map((d) => (
              <Pressable key={d.id} disabled={!!busy} onPress={() => send(d.id)} style={({ pressed }) => [f.row, (pressed || busy === d.id) && { backgroundColor: C.edge }]} accessibilityRole="button" accessibilityLabel={`Send to ${d.name}`}>
                <PixelIcon name="share" size={16} color={C.teal} />
                <View style={st.grow}>
                  <Text style={f.rowTitle} numberOfLines={1}>{d.name}</Text>
                  <Text style={f.rowSub} numberOfLines={1}>{busy === d.id ? 'Sending…' : `Last seen ${ago(d.seenAt)}`}</Text>
                </View>
              </Pressable>
            ))}
          </ScrollView>
          {!devices.length && <NoDevices on={on} />}
          {!!error && <Text style={st.error} accessibilityLiveRegion="polite">{error}</Text>}
          <PButton label="Cancel" onPress={close} style={st.tall} />
        </Pressable>
      </Pressable>
    </Modal>
  )
}

function useAnswers({ openTab, browser, onSaved, onError }) {
  const [busy, setBusy] = useState('')
  const kids = isKidsMode()
  return {
    busy,
    open: (item) => {
      try {
        openItem(item.id, { browser, openTab: (url, opts) => openTab(url, kids ? undefined : opts) })
      } catch (err) {
        onError?.(err.message)
      }
    },
    save: async (item) => {
      setBusy(item.id)
      try {
        const d = await saveItem(item.id)
        if (d) onSaved?.(d)
      } catch (err) {
        onError?.(String(err?.message || err))
      } finally {
        setBusy('')
      }
    },
  }
}

/** The bar above the page. Shows one item at a time; "Later" leaves it in Devices. */
export function ReceivedBar({ topInset = 0, openTab, browser, onSaved, onError }) {
  const { inbox } = useDeviceLink()
  const [later, setLater] = useState([])
  const act = useAnswers({ openTab, browser, onSaved, onError })
  const waiting = inbox.filter((i) => !later.includes(i.id))
  const item = waiting[0]
  if (!item) return null
  const file = item.kind === 'file'
  return (
    <View style={[st.bar, topInset > 0 && { paddingTop: topInset + 8 }]} accessibilityLiveRegion="polite">
      <Text style={f.rowTitle} numberOfLines={2}>
        <Text style={{ color: C.teal }}>{file ? 'File' : 'Tab'} from {item.fromName}: </Text>
        {file ? item.name : item.title}
      </Text>
      <Text style={f.rowSub} numberOfLines={1}>{file ? sizeText(item.size) : hostOf(item.url)}{waiting.length > 1 ? `  ·  ${waiting.length - 1} more` : ''}</Text>
      <View style={st.actions}>
        {file ? <PButton hot disabled={act.busy === item.id} label={act.busy === item.id ? 'Saving' : 'Save'} onPress={() => act.save(item)} style={st.tall} /> : <PButton hot label="Open" onPress={() => act.open(item)} style={st.tall} />}
        <PButton label="Dismiss" onPress={() => dismissItem(item.id)} style={st.tall} />
        <Pressable onPress={() => setLater([...later, item.id])} style={st.close} accessibilityRole="button" accessibilityLabel="Later. Keep it in Devices">
          <PixelIcon name="close" size={14} color={C.muted} />
        </Pressable>
      </View>
    </View>
  )
}

/** Devices: what's waiting, what you had open elsewhere, and what you sent. */
export function DevicesScreen({ visible, onClose, openTab, browser, onSaved }) {
  const link = useDeviceLink()
  useStore((s) => s.records.tabs) // redraw when synced tabs change
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  const act = useAnswers({ browser, onError: setMsg, onSaved: (d) => (setMsg(`Saved ${d.filename} to Downloads`), onSaved?.(d)), openTab: (u, o) => (onClose(), openTab(u, o)) })
  if (!visible) return null
  const elsewhere = recentElsewhere()

  const sendTo = async (id) => {
    setBusy(true)
    setMsg('')
    try {
      const said = await pickAndSendFile(id)
      if (said) setMsg(said)
    } catch (err) {
      setMsg(String(err?.message || err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <ScreenFrame visible={visible} onClose={onClose} title="Devices" icon="devices">
      <Note>Send a tab from the menu on that tab, or a file (up to {LIMIT}) from here. Everything is encrypted on your devices. Nothing opens or saves until you say so.</Note>
      {!!(msg || link.error) && <Text style={st.message} accessibilityLiveRegion="polite">{msg || `Can't reach the sync server: ${link.error}`}</Text>}

      {!!link.inbox.length && <Label>Waiting for you</Label>}
      {link.inbox.map((i) => (
        <View key={i.id} style={st.card}>
          <Text style={f.rowTitle} numberOfLines={2}>{i.kind === 'file' ? i.name : i.title}</Text>
          <Text style={f.rowSub} numberOfLines={2}>From {i.fromName} · {ago(i.createdAt)} · {i.kind === 'file' ? sizeText(i.size) : hostOf(i.url)}</Text>
          <View style={st.actions}>
            {i.kind === 'file' ? <PButton hot disabled={act.busy === i.id} label={act.busy === i.id ? 'Saving' : 'Save'} onPress={() => act.save(i)} style={st.tall} /> : <PButton hot label="Open" onPress={() => act.open(i)} style={st.tall} />}
            <PButton label="Dismiss" onPress={() => dismissItem(i.id)} style={st.tall} />
          </View>
        </View>
      ))}

      <Label>Your devices</Label>
      {link.devices.map((d) => (
        <View key={d.id} style={[f.row, { flexWrap: 'wrap' }]}>
          <View style={[st.grow, { minWidth: 130 }]}>
            <Text style={f.rowTitle} numberOfLines={1}>{d.name}</Text>
            <Text style={f.rowSub} numberOfLines={1}>Last seen {ago(d.seenAt)}</Text>
          </View>
          <PButton label="Send file" disabled={busy} onPress={() => sendTo(d.id)} style={st.tall} accessibilityLabel={`Send a file to ${d.name}`} />
        </View>
      ))}
      {!link.devices.length && <NoDevices on={link.on} />}
      {link.on && <PButton icon="reload" label="Check now" onPress={() => (setMsg(''), checkLink())} style={[st.tall, { alignSelf: 'flex-start' }]} />}

      <Label>Pick up where you left off</Label>
      {!elsewhere.length && <Note>Tabs open on your other devices show up here. Private tabs never do.</Note>}
      {elsewhere.map((d) => (
        <View key={d.deviceId} style={{ gap: 8 }}>
          <Text style={f.rowSub} numberOfLines={1}>{d.deviceName} · {ago(d.updatedAt)}</Text>
          {d.tabs.map((t) => (
            <Pressable key={t.url} onPress={() => (onClose(), openTab(t.url))} style={({ pressed }) => [f.row, pressed && { backgroundColor: C.edge }]} accessibilityRole="button" accessibilityLabel={`Open ${t.title}`}>
              <View style={st.grow}>
                <Text style={f.rowTitle} numberOfLines={1}>{t.title}</Text>
                <Text style={f.rowSub} numberOfLines={1}>{hostOf(t.url)}</Text>
              </View>
              <PixelIcon name="forward" size={14} color={C.teal} />
            </Pressable>
          ))}
        </View>
      ))}

      {!!link.sent.length && <Label>Sent from here</Label>}
      {link.sent.map((x) => (
        <View key={x.id} style={f.row}>
          <View style={st.grow}>
            <Text style={f.rowTitle} numberOfLines={1}>{x.kind === 'file' ? x.name : x.title}</Text>
            <Text style={f.rowSub} numberOfLines={1}>{SENT_TEXT[x.state]} · {x.toName} · {ago(x.createdAt)}</Text>
          </View>
          {['queued', 'sent', 'delivered'].includes(x.state) && (
            <Pressable onPress={() => cancelSend(x.id)} style={st.close} accessibilityRole="button" accessibilityLabel="Cancel sending">
              <PixelIcon name="close" size={14} color={C.muted} />
            </Pressable>
          )}
        </View>
      ))}
    </ScreenFrame>
  )
}

const st = StyleSheet.create({
  scrim: { flex: 1, backgroundColor: 'rgba(5,5,15,0.7)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: C.panel, borderTopWidth: 3, borderColor: C.edge, padding: 14, gap: 10 },
  title: { ...px(10) },
  grow: { flex: 1, minWidth: 0 },
  tall: { minHeight: 51 },
  bar: { backgroundColor: C.panel, borderTopWidth: 3, borderBottomWidth: 3, borderColor: C.edge, paddingHorizontal: 12, paddingVertical: 8, gap: 4 },
  card: { borderWidth: 2, borderColor: C.edge, backgroundColor: C.panel, padding: 10, gap: 6 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginTop: 4 },
  close: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  error: { color: C.pink, fontSize: 14, lineHeight: 20 },
  message: { color: C.teal, fontSize: 14, lineHeight: 20 },
})
