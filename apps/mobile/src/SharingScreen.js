// Family sharing: start a share (bookmarks folder, chosen passwords, a
// Space's tabs), invite family with its code, join a share, see what's shared.

import { useState } from 'react'
import { View, Text, Pressable, Alert, Share, StyleSheet } from 'react-native'
import { CameraView, useCameraPermissions } from 'expo-camera'
import { useStore } from './store'
import { useSlice } from './select'
import { loginIndex } from './passwords'
import { SHARE_TYPES, createShare, joinShare, leaveShare, shareInvite, syncOneShare, sharedTabs, setShareItems } from './sharing'
import { PButton, Field, PCard } from './ui'
import ScreenFrame, { Note, Label, Chip, f } from './ScreenFrame'
import { C } from './theme'

const inviteText = (label, qr) =>
  `Join my Bit Browser share "${label}": open Bit Browser → Settings → Family sharing → Join, and paste this:\n\n${qr}\n\nKeep it private: anyone with it can see what's in the share.`

/** Props: visible, onClose, onOpen(url). */
export default function SharingScreen({ visible, onClose, onOpen }) {
  const shares = useSlice('shares') || []
  useSlice('shareRecords')
  const spaces = useSlice('spaces') || []
  const syncOn = useStore((s) => !!(s.sync?.enabled && s.sync?.server))
  const [mode, setMode] = useState(null) // 'new' | 'join' | 'scan'
  const [kind, setKind] = useState('bookmarks')
  const [label, setLabel] = useState('')
  const [space, setSpace] = useState(spaces[0]?.id || 'personal')
  const [picked, setPicked] = useState([])
  const [joinText, setJoinText] = useState('')
  const [joinKind, setJoinKind] = useState('bookmarks')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [perm, requestPerm] = useCameraPermissions()
  useStore((s) => s.passwordIndex)
  const logins = kind === 'passwords' ? loginIndex() : []

  const run = async (fn) => {
    setBusy(true)
    setMsg('')
    try {
      await fn()
    } catch (e) {
      setMsg(e.message)
    } finally {
      setBusy(false)
    }
  }

  const start = () =>
    run(async () => {
      const name = label.trim() || (kind === 'space' ? spaces.find((s) => s.id === space)?.name : '') || SHARE_TYPES[kind].label
      const r = await createShare(kind, { label: name, folder: name, space, items: picked })
      setMode(null)
      setLabel('')
      setPicked([])
      await Share.share({ message: inviteText(name, r.qr) })
    })

  const join = (text) =>
    run(async () => {
      await joinShare(text, { kind: joinKind })
      setMode(null)
      setJoinText('')
      setMsg('Joined. Shared items are syncing now.')
    })

  if (mode === 'scan') {
    return (
      <ScreenFrame visible={visible} onClose={() => setMode('join')} title="Scan share code" icon="share">
        {!perm?.granted ? (
          <PButton hot label="Allow camera" onPress={requestPerm} />
        ) : (
          <View style={{ height: 360, borderWidth: 4, borderColor: C.outline }}>
            <CameraView style={StyleSheet.absoluteFill} facing="back" barcodeScannerSettings={{ barcodeTypes: ['qr'] }} onBarcodeScanned={busy ? undefined : ({ data }) => join(data)} />
          </View>
        )}
        <PButton label="Back" onPress={() => setMode('join')} />
      </ScreenFrame>
    )
  }

  return (
    <ScreenFrame visible={visible} onClose={onClose} title="Family sharing" icon="share">
      <Note>Share bookmarks, passwords or a Space's tabs with family. Each share is end-to-end encrypted with its own code, separate from your own sync, so family members only see what's in the share.</Note>
      {!syncOn && <Note style={{ color: C.orange }}>Set up Sync first (Settings → Sync). Shares travel through the same sync server, still encrypted.</Note>}
      <View style={f.actions}>
        <PButton hot={mode === 'new'} icon="plus" label="New share" disabled={!syncOn} onPress={() => setMode(mode === 'new' ? null : 'new')} />
        <PButton hot={mode === 'join'} label="Join a share" onPress={() => setMode(mode === 'join' ? null : 'join')} />
      </View>

      {mode === 'new' && (
        <PCard>
          <Label>What to share</Label>
          <View style={[f.actions, { marginTop: 6 }]}>
            {Object.entries(SHARE_TYPES).map(([id, t]) => (
              <PButton key={id} small hot={kind === id} label={t.label} onPress={() => setKind(id)} />
            ))}
          </View>
          <Note style={{ marginTop: 6 }}>{SHARE_TYPES[kind].note}</Note>
          {kind === 'bookmarks' && <Field style={{ marginTop: 6 }} value={label} onChangeText={setLabel} placeholder="Folder name, e.g. Family" accessibilityLabel="Folder name" />}
          {kind === 'space' && (
            <View style={[f.actions, { marginTop: 6 }]}>
              {spaces.map((s) => (
                <Chip key={s.id} on={space === s.id} label={s.name} onPress={() => setSpace(s.id)} />
              ))}
            </View>
          )}
          {kind === 'passwords' && (
            <View style={{ marginTop: 6, gap: 6 }}>
              {!logins.length && <Note>No saved passwords yet.</Note>}
              {logins.slice(0, 60).map((l) => {
                const on = picked.includes(l.id)
                return (
                  <Chip key={l.id} role="checkbox" on={on} icon={on ? 'check' : undefined} label={`${l.origin.replace(/^https?:\/\//, '')} · ${l.username || 'no username'}`} onPress={() => setPicked((p) => (on ? p.filter((x) => x !== l.id) : [...p, l.id]))} />
                )
              })}
              <Field value={label} onChangeText={setLabel} placeholder="Share name, e.g. Family streaming" accessibilityLabel="Share name" />
            </View>
          )}
          <PButton style={{ marginTop: 10 }} hot label={busy ? 'Starting…' : 'Start + send invite'} disabled={busy || (kind === 'passwords' && !picked.length)} onPress={start} />
        </PCard>
      )}

      {mode === 'join' && (
        <PCard>
          <Label>Join</Label>
          <Note>Paste the invite a family member sent you, or scan its QR code.</Note>
          <Field style={{ marginTop: 6 }} value={joinText} onChangeText={setJoinText} placeholder="bitshare:… or the 24 words" multiline accessibilityLabel="Share code" />
          {!/bitshare:/.test(joinText) && joinText.trim().split(/\s+/).length >= 12 && (
            <View style={[f.actions, { marginTop: 6 }]}>
              {Object.entries(SHARE_TYPES).map(([id, t]) => (
                <PButton key={id} small hot={joinKind === id} label={t.label} onPress={() => setJoinKind(id)} />
              ))}
            </View>
          )}
          <View style={[f.actions, { marginTop: 8 }]}>
            <PButton hot label={busy ? 'Joining…' : 'Join'} disabled={busy || !joinText.trim()} onPress={() => join(joinText.replace(/^[\s\S]*?(bitshare:\S+)[\s\S]*$/, '$1'))} />
            <PButton small label="Scan QR" onPress={() => setMode('scan')} />
          </View>
        </PCard>
      )}

      <Label>Your shares ({shares.length})</Label>
      {!shares.length && <Note>No shares yet.</Note>}
      {shares.map((s) => (
        <PCard key={s.id}>
          <Text style={f.rowTitle} numberOfLines={1}>{s.label}</Text>
          <Text style={[f.rowSub, s.error && { color: C.pink }]} numberOfLines={2}>
            {s.error || `${SHARE_TYPES[s.kind]?.label}${s.kind === 'bookmarks' ? ` · folder "${s.folder}"` : ''} · ${s.lastSync ? `synced ${new Date(s.lastSync).toLocaleTimeString()}` : 'not synced yet'}`}
          </Text>
          {s.kind === 'space' &&
            sharedTabs(s.id).slice(0, 20).map((t) => (
              <Pressable key={t.url} onPress={() => onOpen?.(t.url)} style={[f.row, { marginTop: 6 }]} accessibilityRole="button">
                <Text style={[f.rowTitle, { flex: 1 }]} numberOfLines={1}>{t.title}</Text>
              </Pressable>
            ))}
          <View style={[f.actions, { marginTop: 8 }]}>
            <PButton small icon="reload" label="Sync" disabled={busy} onPress={() => run(() => syncOneShare(s.id))} />
            <PButton small icon="share" label="Invite" onPress={() => run(async () => Share.share({ message: inviteText(s.label, (await shareInvite(s.id)).qr) }))} />
            {s.kind === 'space' && !s.space && spaces.length > 0 && <PButton small label="Share my tabs too" onPress={() => setShareItems(s.id, { space: spaces[0].id })} />}
            <PButton small label="Leave" onPress={() => Alert.alert('Leave this share?', 'It stops syncing on this phone. Others keep what was shared.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Leave', style: 'destructive', onPress: () => leaveShare(s.id) }])} />
          </View>
        </PCard>
      ))}
      {!!msg && <Text style={[f.note, { color: /Joined/.test(msg) ? C.teal : C.pink }]}>{msg}</Text>}
    </ScreenFrame>
  )
}
