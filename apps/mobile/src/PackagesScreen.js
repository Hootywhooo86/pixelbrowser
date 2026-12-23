// Packages: every tracking number you've saved, grouped by carrier. Tap one
// to open the carrier's tracking page; ask Bitter to sum up its status.

import { useMemo, useState } from 'react'
import { View, Text, FlatList, Alert, Share } from 'react-native'
import { usePackages, addPackage, removePackage, labelPackage, carrierFor, CARRIERS } from './packages'
import { PButton, PCard, Field, PHeader } from './ui'
import { FullPage, Dialog, ListRow, Empty, f } from './ScreenFrame'
import PixelIcon from './PixelIcon'

export default function PackagesScreen({ visible, onClose, onOpen, onAsk }) {
  const items = usePackages()
  const [number, setNumber] = useState('')
  const [label, setLabel] = useState('')
  const [editing, setEditing] = useState(null)
  const guess = carrierFor(number)

  const rows = useMemo(() => {
    const out = []
    for (const key of Object.keys(CARRIERS)) {
      const list = items.filter((p) => p.carrier === key)
      if (!list.length) continue
      out.push({ key: `h:${key}`, header: `${CARRIERS[key].name} · ${list.length}` })
      for (const p of list) out.push({ key: p.id, p })
    }
    return out
  }, [items])

  const add = () => {
    const id = addPackage({ number, label })
    if (!id) return Alert.alert('Not a tracking number', "That doesn't look like a UPS, USPS, FedEx, Canada Post, DHL, Purolator or Amazon tracking number. Check it and try again.")
    setNumber('')
    setLabel('')
  }

  const share = (p) => p && Share.share({ message: `${p.carrierName} tracking ${p.number}: ${p.url}` })
  const remove = (p) =>
    p &&
    Alert.alert('Remove package?', p.label || p.number, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => (removePackage(p.id), setEditing(null)) },
    ])

  return (
    <FullPage visible={visible} onClose={onClose} title="Packages">
      <FlatList
        data={rows}
        keyExtractor={(r) => r.key}
        contentContainerStyle={f.list}
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={
          <PCard>
            <Field value={number} onChangeText={setNumber} placeholder="Tracking number" autoCapitalize="characters" accessibilityLabel="Tracking number" />
            <Field value={label} onChangeText={setLabel} placeholder="What is it? (optional)" accessibilityLabel="Package label" />
            <Text style={f.rowSub}>{number.trim() ? (guess ? `Carrier: ${CARRIERS[guess].name}` : 'Carrier: not recognised yet') : 'Bit Browser also spots tracking numbers on pages for you.'}</Text>
            <PButton hot icon="plus" label="Add package" onPress={add} disabled={!number.trim()} />
          </PCard>
        }
        renderItem={({ item: r }) =>
          r.header ? (
            <PHeader>{r.header}</PHeader>
          ) : (
            <ListRow
              picture={<PixelIcon name="packages" size={32} />}
              title={r.p.label || r.p.number}
              sub={`${r.p.label ? `${r.p.number} · ` : ''}${new Date(r.p.addedAt).toLocaleDateString()}`}
              label={`${r.p.carrierName} ${r.p.number}${r.p.label ? `, ${r.p.label}` : ''}`}
              onPress={() => onOpen?.(r.p.url)}
              onLongPress={() => setEditing({ id: r.p.id, label: r.p.label || '' })}
              hint="Opens the carrier's tracking page. Long-press to rename."
              actions={[
                onAsk && { icon: 'bitter', label: 'Ask Bitter for the status', onPress: () => onAsk(r.p.url, r.p) },
                { icon: 'more', label: `More for ${r.p.label || r.p.number}`, onPress: () => setEditing({ id: r.p.id, label: r.p.label || '' }) },
              ]}
            />
          )
        }
        ListEmptyComponent={<Empty title="No packages yet">Add a tracking number above, or open a page with one (like a Shippo label or a shipping email) and tap Track.</Empty>}
      />
      <Dialog visible={!!editing} onClose={() => setEditing(null)} title="This package">
        <Field value={editing?.label || ''} onChangeText={(t) => setEditing((e) => ({ ...e, label: t }))} placeholder="Name, e.g. Blue lamp for Sam" accessibilityLabel="Package name" />
        <View style={f.actions}>
          <PButton hot label="Save" onPress={() => (labelPackage(editing.id, editing.label), setEditing(null))} />
          <PButton label="Cancel" onPress={() => setEditing(null)} />
        </View>
        <View style={f.actions}>
          <PButton small icon="share" label="Share link" onPress={() => share(items.find((p) => p.id === editing.id))} />
          <PButton small tone="danger" label="Remove" onPress={() => remove(items.find((p) => p.id === editing.id))} />
        </View>
      </Dialog>
    </FullPage>
  )
}
