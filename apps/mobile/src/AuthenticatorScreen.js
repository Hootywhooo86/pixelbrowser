// Bit Authenticator: 2FA codes. Unlock with fingerprint/face, add by scanning
// a site's QR code or typing its secret key, tap a code to copy it.

import { useEffect, useState } from 'react'
import { Modal, View, Text, Pressable, FlatList, StyleSheet, Alert, ToastAndroid, Platform } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { CameraView, useCameraPermissions } from 'expo-camera'
import * as Clipboard from 'expo-clipboard'
import { unlock } from './passwords'
import { listTotp, addTotp, updateTotp, deleteTotp, codeFor, secondsLeft, useNow, useTotpIndex } from './totp'
import { PButton, PText, PCard, PProgress, Field, IconButton, ScreenHead } from './ui'
import PixelFrame from './pixel/PixelFrame'
import { Dialog } from './ScreenFrame'
import { C, px, sys } from './theme'

const toast = (t) => (Platform.OS === 'android' ? ToastAndroid.show(t, ToastAndroid.SHORT) : Alert.alert(t))
const spaced = (code) => (code.length === 6 ? `${code.slice(0, 3)} ${code.slice(3)}` : code.length === 8 ? `${code.slice(0, 4)} ${code.slice(4)}` : code)

export default function AuthenticatorScreen({ visible, onClose }) {
  const insets = useSafeAreaInsets()
  const index = useTotpIndex()
  const [open, setOpen] = useState(false) // unlocked
  const [entries, setEntries] = useState([])
  const [adding, setAdding] = useState(null) // null | 'menu' | 'scan' | 'manual'
  const [editing, setEditing] = useState(null)

  const load = () => listTotp().then(setEntries)
  useEffect(() => {
    if (!visible) {
      setOpen(false)
      setEntries([])
      setAdding(null)
      return
    }
    unlock('Show your 2FA codes').then((ok) => {
      if (!ok) return onClose()
      setOpen(true)
      load()
    })
  }, [visible])
  useEffect(() => {
    if (open) load()
  }, [index.length])

  const added = async (input) => {
    try {
      await addTotp(input)
      setAdding(null)
      await load()
      toast('2FA code added')
    } catch (e) {
      Alert.alert("Couldn't add that", String(e?.message || e))
    }
  }

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={() => (adding ? setAdding(null) : onClose())} statusBarTranslucent navigationBarTranslucent>
      <View style={[st.wrap, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
        <ScreenHead title="2FA codes" onBack={() => (adding ? setAdding(null) : onClose())} right={open && !adding ? <PButton small hot icon="plus" label="Add" onPress={() => setAdding('menu')} style={{ marginRight: 8 }} /> : null} />

        {adding === 'scan' ? (
          <Scanner onCode={added} onCancel={() => setAdding(null)} insets={insets} />
        ) : (
          <FlatList
            data={open ? entries : []}
            keyExtractor={(e) => e.id}
            contentContainerStyle={st.body}
            keyboardShouldPersistTaps="handled"
            ListHeaderComponent={
              <>
                {adding === 'menu' && (
                  <PCard style={{ marginBottom: 8 }}>
                    <PText>Add a 2FA code</PText>
                    <Text style={st.muted}>On the site, turn on two-factor sign-in and choose "authenticator app". It shows a QR code and a secret key.</Text>
                    <View style={st.row}>
                      <PButton hot label="Scan QR code" onPress={() => setAdding('scan')} />
                      <PButton label="Type the key" onPress={() => setAdding('manual')} />
                      <PButton label="Cancel" onPress={() => setAdding(null)} />
                    </View>
                  </PCard>
                )}
                {adding === 'manual' && <ManualForm onSave={added} onCancel={() => setAdding(null)} />}
                {open && !entries.length && !adding && (
                  <Text style={st.empty}>No 2FA codes yet. Tap Add to scan a site's QR code. Codes stay encrypted on this phone, and sync only if "Sync passwords" is on.</Text>
                )}
              </>
            }
            renderItem={({ item }) => <CodeRow entry={item} onEdit={() => setEditing(item)} />}
          />
        )}

        {editing && (
          <EditSheet
            entry={editing}
            onClose={() => setEditing(null)}
            onSave={async (patch) => {
              await updateTotp(editing.id, patch)
              setEditing(null)
              load()
            }}
            onDelete={() =>
              Alert.alert('Delete this 2FA code?', "Make sure you've turned off two-factor on the site or have another way in, or you could lock yourself out.", [
                { text: 'Cancel', style: 'cancel' },
                {
                  text: 'Delete',
                  style: 'destructive',
                  onPress: async () => {
                    await deleteTotp(editing.id)
                    setEditing(null)
                    load()
                  },
                },
              ])
            }
          />
        )}
      </View>
    </Modal>
  )
}

function CodeRow({ entry, onEdit }) {
  const now = useNow()
  const code = codeFor(entry, now)
  const left = secondsLeft(entry.period, now)
  const copy = async () => {
    await Clipboard.setStringAsync(code)
    toast('Code copied')
  }
  return (
    <PixelFrame variant="panel" style={st.item}>
      <Pressable onPress={copy} onLongPress={onEdit} style={({ pressed }) => [st.itemMain, pressed && { backgroundColor: C.hover }]} accessibilityRole="button" accessibilityLabel={`${entry.issuer || 'Code'} ${entry.account}, ${code.split('').join(' ')}, ${left} seconds left`} accessibilityHint="Tap to copy, long-press to edit">
        <Text style={st.issuer} numberOfLines={1}>{entry.issuer || 'Unnamed'}</Text>
        {!!entry.account && <Text style={st.muted} numberOfLines={1}>{entry.account}</Text>}
        <Text style={[st.code, left <= 5 && { color: C.pink }]}>{spaced(code)}</Text>
        <PProgress value={left / entry.period} segments={15} color={left <= 5 ? C.pink : C.teal} />
      </Pressable>
      <IconButton icon="edit" label={`Edit ${entry.issuer}`} onPress={onEdit} />
    </PixelFrame>
  )
}

function Scanner({ onCode, onCancel, insets }) {
  const [perm, requestPerm] = useCameraPermissions()
  const [done, setDone] = useState(false)
  useEffect(() => {
    if (perm && !perm.granted && perm.canAskAgain) requestPerm()
  }, [perm?.granted])
  return (
    <View style={{ flex: 1, backgroundColor: '#000' }}>
      {perm?.granted ? (
        <CameraView
          style={StyleSheet.absoluteFill}
          facing="back"
          barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
          onBarcodeScanned={done ? undefined : ({ data }) => {
            if (!/^otpauth:/i.test(data)) return
            setDone(true)
            onCode(data)
          }}
        />
      ) : (
        <Text style={[st.empty, { color: C.ink }]}>Bit Browser needs the camera to scan the QR code. You can also type the key instead.</Text>
      )}
      <PText style={[st.scanLabel, { top: 16 }]}>Scan the site's 2FA QR code</PText>
      <PButton label="Cancel" onPress={onCancel} style={{ position: 'absolute', bottom: insets.bottom + 24, alignSelf: 'center' }} />
    </View>
  )
}

function ManualForm({ onSave, onCancel }) {
  const [issuer, setIssuer] = useState('')
  const [account, setAccount] = useState('')
  const [secret, setSecret] = useState('')
  return (
    <PCard style={{ marginBottom: 8 }}>
      <PText>Type the secret key</PText>
      <Field value={issuer} onChangeText={setIssuer} placeholder="Site or app (e.g. Shippo)" accessibilityLabel="Site or app name" />
      <Field value={account} onChangeText={setAccount} placeholder="Your account (optional)" autoCapitalize="none" accessibilityLabel="Account" />
      <Field value={secret} onChangeText={setSecret} placeholder="Secret key (letters A–Z and 2–7)" autoCapitalize="characters" autoCorrect={false} accessibilityLabel="Secret key" />
      <View style={st.row}>
        <PButton hot label="Save" disabled={secret.replace(/\s/g, '').length < 8} onPress={() => onSave({ issuer, account, secret })} />
        <PButton label="Cancel" onPress={onCancel} />
      </View>
    </PCard>
  )
}

function EditSheet({ entry, onClose, onSave, onDelete }) {
  const [issuer, setIssuer] = useState(entry.issuer)
  const [account, setAccount] = useState(entry.account)
  const [site, setSite] = useState(entry.site || '')
  return (
    <Dialog visible onClose={onClose} title="Edit 2FA code">
      <Field value={issuer} onChangeText={setIssuer} placeholder="Site or app" accessibilityLabel="Site or app name" />
      <Field value={account} onChangeText={setAccount} placeholder="Account" autoCapitalize="none" accessibilityLabel="Account" />
      <Field value={site} onChangeText={setSite} placeholder="Sign-in page address" autoCapitalize="none" keyboardType="url" accessibilityLabel="Sign-in page address" />
      <Text style={st.muted}>With the sign-in page set, Bit Browser can offer the code there.</Text>
      <View style={st.row}>
        <PButton hot label="Save" onPress={() => onSave({ issuer, account, site })} />
        <PButton label="Cancel" onPress={onClose} />
        <PButton tone="danger" label="Delete" onPress={onDelete} />
      </View>
    </Dialog>
  )
}

const st = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: C.bg },
  body: { paddingHorizontal: 12, paddingTop: 4, paddingBottom: 48, gap: 8, width: '100%', maxWidth: 720, alignSelf: 'center' },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  item: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 6, paddingTop: 6, paddingBottom: 8 },
  itemMain: { flex: 1, gap: 4, paddingHorizontal: 10, paddingVertical: 6 },
  issuer: { ...sys(16, 21, '600'), color: C.ink },
  code: { ...px(32), color: C.tealText, letterSpacing: 2 },
  muted: { ...sys(14, 19), color: C.muted },
  empty: { ...sys(15, 22), color: C.muted, textAlign: 'center', paddingVertical: 48, paddingHorizontal: 24 },
  scanLabel: { position: 'absolute', alignSelf: 'center', color: C.ink, backgroundColor: C.bg, padding: 8 },
})
