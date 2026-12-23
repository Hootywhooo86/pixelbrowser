// Shipping desk: labels and invoices you downloaded, and the packages they
// belong to, in one place. There's no live tracking: a package's status and
// expected day are what you recorded, and the carrier's page has the rest.

import { useMemo, useState } from 'react'
import { Modal, View, Text, Pressable, ScrollView, StyleSheet, Alert, Platform, Share } from 'react-native'
import { usePackages, labelPackage, removePackage, carrierFor, CARRIERS } from './packages'
import { useDownloads, openPdf, openDownload, printDownload, shareDownload, isPdf } from './downloads'
import { useShippingLinks, linkFile, markFile, setPackageStatus, setPackageDay, saveNumber } from './shipping'
import {
  GROUPS, SHIPPO_LABELS_URL, READ_TRACKING_JS, shippingFiles, groupPackages, packageState, packageMatches, fileMatches,
  numbersInName, numbersOnPage, dayKey, dayFromNow, parseDay, showDay,
} from './shipping-core'
import ScreenFrame from './ScreenFrame'
import { PButton, PText, PCard, Field } from './ui'
import PixelIcon from './PixelIcon'
import { C } from './theme'

const FEW = 6
const run = (fn) => Promise.resolve().then(fn).catch((e) => Alert.alert("Couldn't do that", String(e?.message || e)))
const nameOf = (p) => p.label || p.number

/**
 * page: the open tab as { url, title, private }, or null.
 * runOnPage(js): runs a script in the open tab and resolves with its value.
 *   Called only when you tap the "find tracking numbers" button.
 * onOpen(url): open a tab and close this screen.
 */
export default function ShippingDeskScreen({ visible, onClose, onOpen, page = null, runOnPage }) {
  return (
    <ScreenFrame visible={visible} onClose={onClose} title="Shipping desk" icon="print">
      {visible ? <Desk onClose={onClose} onOpen={onOpen} page={page} runOnPage={runOnPage} /> : null}
    </ScreenFrame>
  )
}

function Desk({ onClose, onOpen, page, runOnPage }) {
  const packages = usePackages()
  const downloads = useDownloads()
  const links = useShippingLinks()
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState({}) // sections shown in full
  const [showOthers, setShowOthers] = useState(false)
  const [sheet, setSheet] = useState(null) // { file: id } | { pkg: id }

  const ids = useMemo(() => downloads.map((d) => d.id), [downloads])
  const { papers, others } = shippingFiles(downloads, packages, links)
  const shownPapers = papers.filter((r) => fileMatches(r, query))
  const shownOthers = others.filter((r) => fileMatches(r, query))
  const groups = groupPackages(packages.filter((p) => packageMatches(p, query)))
  const today = dayKey()
  const labelsToday = papers.filter((r) => r.kind === 'label' && dayKey(r.file.startedAt) === today).length
  const found = shownPapers.length + GROUPS.reduce((n, g) => n + groups[g.id].length, 0)
  const more = (id) => () => setOpen((o) => ({ ...o, [id]: !o[id] }))

  const openFile = (file) => {
    if (!isPdf(file)) return run(() => openDownload(file))
    if (Platform.OS !== 'ios') return openPdf(file)
    onClose?.() // iPhone can't show one full-screen page over another
    setTimeout(() => openPdf(file), 400)
  }
  const fileRow = (r) => <FileRow key={r.file.id} r={r} packages={packages} onOpenFile={openFile} onLink={() => setSheet({ file: r.file.id })} onPackage={() => setSheet({ pkg: r.pkg.id })} />

  const current = sheet?.file ? [...papers, ...others].find((r) => r.file.id === sheet.file) : null
  const currentPkg = sheet?.pkg ? packages.find((p) => p.id === sheet.pkg) : null

  return (
    <>
      <Pressable onPress={() => onOpen?.(SHIPPO_LABELS_URL)} style={press(st.link)} accessibilityRole="link">
        <PixelIcon name="print" size={20} color={C.teal} />
        <View style={st.flex}>
          <Text style={st.linkText}>Open today's labels</Text>
          <Text style={st.sub}>Opens your shipments on Shippo. {labelsToday ? `${labelsToday} ${labelsToday === 1 ? 'label' : 'labels'} downloaded here today.` : 'No labels downloaded here today.'}</Text>
        </View>
        <PixelIcon name="forward" size={16} color={C.muted} />
      </Pressable>

      <AddNumber />
      <FindOnPage packages={packages} page={page} runOnPage={runOnPage} />

      <Field value={query} onChangeText={setQuery} placeholder="Search labels and packages" accessibilityLabel="Search labels and packages" returnKeyType="search" />
      {!!query.trim() && !found && <Text style={st.empty}>Nothing matches "{query.trim()}".</Text>}

      {(!query.trim() || shownPapers.length > 0) && <Head title="Labels and invoices" count={shownPapers.length} />}
      {!papers.length && !query.trim() && <Text style={st.empty}>None yet. Labels and invoices you download show up here. Files from private tabs never do.</Text>}
      {(open.papers ? shownPapers : shownPapers.slice(0, FEW)).map(fileRow)}
      <More list={shownPapers} open={open.papers} onPress={more('papers')} />
      {shownOthers.length > 0 && (
        <>
          <Pressable onPress={() => setShowOthers(!showOthers)} style={press(st.textBtn)} accessibilityRole="button" accessibilityState={{ expanded: showOthers }}>
            <Text style={st.textBtnText}>{showOthers ? 'Hide other files' : `Missing one? Look in ${shownOthers.length} other ${shownOthers.length === 1 ? 'file' : 'files'}`}</Text>
          </Pressable>
          {showOthers && (open.others ? shownOthers : shownOthers.slice(0, FEW)).map(fileRow)}
          {showOthers && <More list={shownOthers} open={open.others} onPress={more('others')} />}
        </>
      )}

      {!packages.length && !query.trim() && (
        <>
          <Head title="Packages" count={0} />
          <Text style={st.empty}>No packages yet. Add a tracking number above.</Text>
        </>
      )}
      {GROUPS.map((g) => {
        const list = groups[g.id]
        if (!list.length) return null
        return (
          <View key={g.id} style={st.group}>
            <Head title={g.title} count={list.length} color={g.id === 'late' ? C.pink : g.id === 'delivered' ? C.teal : C.orange} />
            {(open[g.id] ? list : list.slice(0, FEW)).map((p) => (
              <PackageRow key={p.id} p={p} files={papers.filter((r) => r.pkg?.id === p.id).length} onPress={() => setSheet({ pkg: p.id })} />
            ))}
            <More list={list} open={open[g.id]} onPress={more(g.id)} />
          </View>
        )
      })}
      {packages.length > 0 && <Text style={st.sub}>Bit Browser doesn't check carriers for you. Status and expected days are what you set here. Open a package to see the carrier's page.</Text>}

      {current && <FileSheet r={current} packages={packages} ids={ids} onClose={() => setSheet(null)} />}
      {currentPkg && (
        <PackageSheet
          key={currentPkg.id}
          p={currentPkg}
          files={papers.filter((r) => r.pkg?.id === currentPkg.id)}
          onOpenFile={(f) => (setSheet(null), openFile(f))}
          onOpen={(u) => (setSheet(null), onOpen?.(u))}
          onClose={() => setSheet(null)}
        />
      )}
    </>
  )
}

// ---------- small pieces ----------

const press = (base) => ({ pressed }) => [base, pressed && { backgroundColor: C.edge }]

function Head({ title, count, color = C.teal }) {
  return (
    <View style={st.head} accessibilityRole="header">
      <Text style={[st.headText, { color }]}>{title}</Text>
      <Text style={st.sub}>{count}</Text>
    </View>
  )
}

function More({ list, open, onPress }) {
  if (list.length <= FEW) return null
  return (
    <Pressable onPress={onPress} style={press(st.textBtn)} accessibilityRole="button">
      <Text style={st.textBtnText}>{open ? 'Show fewer' : `Show all ${list.length}`}</Text>
    </Pressable>
  )
}

/** Text button for places where the pixel font would be too wide. */
function Act({ icon, label, onPress, color = C.ink, accessibilityLabel }) {
  return (
    <Pressable onPress={onPress} style={press(st.act)} accessibilityRole="button" accessibilityLabel={accessibilityLabel || label}>
      {!!icon && <PixelIcon name={icon} size={16} color={color} />}
      <Text style={[st.actText, { color }]}>{label}</Text>
    </Pressable>
  )
}

function AddNumber() {
  const [number, setNumber] = useState('')
  const [label, setLabel] = useState('')
  const typed = !!number.trim()
  const guess = carrierFor(number)
  const add = () => {
    const r = saveNumber({ number, label: label.trim() })
    if (!r) return Alert.alert('Not a tracking number', "That doesn't look like a UPS, USPS, FedEx, Canada Post, DHL, Purolator or Amazon tracking number. Check it and try again.")
    if (r.already) return Alert.alert('Already saved', 'That tracking number is in your packages.')
    setNumber('')
    setLabel('')
  }
  return (
    <View style={st.gap}>
      <Field value={number} onChangeText={setNumber} placeholder="Add a tracking number" autoCapitalize="characters" accessibilityLabel="Tracking number" />
      {typed && (
        <>
          <Field value={label} onChangeText={setLabel} placeholder="What is it? (optional)" autoCapitalize="sentences" accessibilityLabel="Package name" />
          <View style={st.addRow}>
            <Text style={[st.sub, st.flex]}>{guess ? CARRIERS[guess].name : 'Carrier not recognised yet'}</Text>
            <PButton hot icon="plus" label="Add" onPress={add} style={st.btn} />
          </View>
        </>
      )}
    </View>
  )
}

function FindOnPage({ packages, page, runOnPage }) {
  const [state, setState] = useState(null) // { busy } | { error } | { list, url, title }
  const web = /^https?:/i.test(page?.url || '')
  const ready = web && !page.private && !!runOnPage
  const find = async () => {
    setState({ busy: true })
    try {
      const text = await runOnPage(READ_TRACKING_JS)
      setState({ list: numbersOnPage(text), url: page.url, title: page.title })
    } catch (e) {
      setState({ error: `Couldn't read the page. ${String(e?.message || e)}` })
    }
  }
  const saved = new Set(packages.map((p) => p.number))
  return (
    <View style={st.gap}>
      <Pressable
        onPress={find}
        disabled={!ready || state?.busy}
        style={({ pressed }) => [st.link, pressed && { backgroundColor: C.edge }, !ready && { opacity: 0.55 }]}
        accessibilityRole="button"
        accessibilityState={{ disabled: !ready }}
      >
        <PixelIcon name="bitter" size={20} color={C.teal} />
        <View style={st.flex}>
          <Text style={st.linkText}>Ask Bitter to find tracking numbers on this page</Text>
          <Text style={st.sub} numberOfLines={2}>
            {page?.private ? 'Off in private tabs.' : !ready ? 'Open a web page first.' : state?.busy ? 'Reading the page…' : `Reads ${page.title || page.url} once, on your phone.`}
          </Text>
        </View>
      </Pressable>
      {!!state?.error && <Text style={[st.sub, { color: C.pink }]}>{state.error}</Text>}
      {state?.list && !state.list.length && <Text style={st.sub}>No tracking numbers on that page.</Text>}
      {state?.list?.map((t) => (
        <View key={t.number} style={st.foundRow}>
          <View style={st.flex}>
            <Text style={st.title}>{t.number}</Text>
            <Text style={st.sub}>{t.carrierName}{saved.has(t.number) ? ', saved' : ''}</Text>
          </View>
          {!saved.has(t.number) && <PButton hot label="Add" accessibilityLabel={`Add ${t.carrierName} ${t.number}`} onPress={() => saveNumber({ number: t.number, carrier: t.carrier, fromUrl: state.url })} style={st.btn} />}
        </View>
      ))}
    </View>
  )
}

function FileRow({ r, packages, onOpenFile, onLink, onPackage }) {
  const { file, pkg } = r
  const extra = pkg ? [] : numbersInName(file, packages)
  const what = r.kind === 'label' ? 'Label' : r.kind === 'invoice' ? 'Invoice' : 'File'
  return (
    <PCard>
      <View>
        <Text style={st.title} numberOfLines={2}>{file.filename}</Text>
        <Text style={st.sub}>{[what, r.why, showDay(dayKey(file.startedAt))].filter(Boolean).join(' · ')}</Text>
      </View>
      {pkg ? (
        <Pressable onPress={onPackage} style={press(st.belongs)} accessibilityRole="button" accessibilityLabel={`Package ${nameOf(pkg)}`}>
          <Text style={st.title} numberOfLines={3}>{nameOf(pkg)}</Text>
          <Text style={st.sub}>{r.how === 'number' ? 'Number in file name' : 'Linked by you'}</Text>
        </Pressable>
      ) : (
        r.kind !== 'other' && <Text style={st.sub}>Package not known</Text>
      )}
      {extra.map((t) => (
        <Act key={t.number} icon="plus" color={C.teal} label={`Add ${t.carrierName} ${t.number}`} onPress={() => saveNumber({ number: t.number, carrier: t.carrier })} />
      ))}
      <View style={st.acts}>
        <Act label="Open" icon="pdf" onPress={() => onOpenFile(file)} accessibilityLabel={`Open ${file.filename}`} />
        {isPdf(file) && <Act label={r.kind === 'other' ? 'Print' : 'Reprint'} icon="print" onPress={() => run(() => printDownload(file))} accessibilityLabel={`Print ${file.filename}`} />}
        <Act label="Share" icon="share" onPress={() => run(() => shareDownload(file))} accessibilityLabel={`Share ${file.filename}`} />
        <Act label={r.kind === 'other' ? 'Sort' : pkg ? 'Change' : 'Link'} onPress={onLink} accessibilityLabel={`Link ${file.filename} to a package`} />
      </View>
    </PCard>
  )
}

function PackageRow({ p, files, onPress }) {
  return (
    <Pressable onPress={onPress} style={press(st.pkg)} accessibilityRole="button" accessibilityLabel={`${p.carrierName} ${nameOf(p)}. ${p.state.text}`}>
      <Text style={st.title} numberOfLines={3}>{nameOf(p)}</Text>
      <Text style={[st.sub, p.state.group === 'late' && { color: C.pink }]}>{p.state.text}</Text>
      <Text style={st.sub}>{[p.carrierName, p.label ? p.number : '', files ? `${files} ${files === 1 ? 'file' : 'files'}` : ''].filter(Boolean).join(' · ')}</Text>
    </Pressable>
  )
}

// ---------- sheets ----------

function Sheet({ title, onClose, children }) {
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <View style={st.scrim}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" />
        <View style={st.sheet}>
          <View style={st.sheetHead}>
            <Text style={[st.linkText, st.flex]} numberOfLines={2}>{title}</Text>
            <PButton label="Done" onPress={onClose} style={st.btn} />
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={st.sheetBody}>{children}</ScrollView>
        </View>
      </View>
    </Modal>
  )
}

function Choice({ on, label, sub, onPress }) {
  return (
    <Pressable onPress={onPress} style={press([st.choice, on && { borderColor: C.teal }])} accessibilityRole="radio" accessibilityState={{ checked: !!on }}>
      <Text style={st.title} numberOfLines={3}>{label}</Text>
      {!!sub && <Text style={st.sub}>{sub}</Text>}
    </Pressable>
  )
}

function FileSheet({ r, packages, ids, onClose }) {
  const [query, setQuery] = useState('')
  const id = r.file.id
  const list = packages.filter((p) => packageMatches(p, query))
  return (
    <Sheet title={r.file.filename} onClose={onClose}>
      <PText style={st.sheetLabel}>What is it?</PText>
      <View style={st.chips}>
        {[['label', 'Label'], ['invoice', 'Invoice'], ['other', 'Neither']].map(([kind, label]) => (
          <Choice key={kind} on={r.kind === kind} label={label} onPress={() => markFile(id, kind, ids)} />
        ))}
      </View>
      <PText style={st.sheetLabel}>Which package?</PText>
      {packages.length > 8 && <Field value={query} onChangeText={setQuery} placeholder="Find a package" accessibilityLabel="Find a package" />}
      {!packages.length && <Text style={st.sub}>No packages yet. Add a tracking number first.</Text>}
      {packages.length > 0 && <Choice on={!r.pkg} label="Not known" onPress={() => linkFile(id, '', ids)} />}
      {list.slice(0, 40).map((p) => (
        <Choice key={p.id} on={r.pkg?.id === p.id} label={nameOf(p)} sub={`${p.carrierName}${p.label ? ` · ${p.number}` : ''}`} onPress={() => (linkFile(id, p.id, ids), r.kind === 'other' && markFile(id, 'label', ids))} />
      ))}
      {list.length > 40 && <Text style={st.sub}>Search to see the other {list.length - 40}.</Text>}
    </Sheet>
  )
}

function PackageSheet({ p, files, onOpenFile, onOpen, onClose }) {
  const [name, setName] = useState(p.label || '')
  const [day, setDay] = useState(p.expectedOn || '')
  const [bad, setBad] = useState(false)
  const pickDay = (d) => (setDay(d), setBad(false), setPackageDay(p.id, d))
  const typedDay = () => {
    const d = parseDay(day)
    if (day.trim() && !d) return setBad(true)
    pickDay(d)
  }
  const saveName = () => name.trim() !== (p.label || '') && labelPackage(p.id, name.trim())
  // What's still in a box is saved when you close or leave.
  const leave = (then) => () => {
    saveName()
    if (parseDay(day) && parseDay(day) !== p.expectedOn) setPackageDay(p.id, parseDay(day))
    then()
  }
  return (
    <Sheet title={nameOf(p)} onClose={leave(onClose)}>
      <Text style={st.sub} selectable>{p.carrierName} · {p.number}</Text>
      <Text style={st.title}>{packageState(p).text}</Text>
      <View style={st.acts}>
        <Act icon="forward" color={C.teal} label={`Track on ${p.carrierName}`} onPress={leave(() => onOpen(p.url))} />
        <Act icon="share" label="Share" onPress={() => run(() => Share.share({ message: `${p.carrierName} tracking ${p.number}: ${p.url}` }))} />
      </View>
      <PText style={st.sheetLabel}>Status</PText>
      <Text style={st.sub}>Set by you. Check the carrier's page first.</Text>
      <View style={st.chips}>
        {[['', 'Not known'], ['moving', 'On the way'], ['delivered', 'Delivered']].map(([s, label]) => (
          <Choice key={s} on={(p.status || '') === s} label={label} onPress={() => setPackageStatus(p.id, s)} />
        ))}
      </View>
      <PText style={st.sheetLabel}>Expected on</PText>
      <Field value={day} onChangeText={(t) => (setDay(t), setBad(false))} onBlur={typedDay} onSubmitEditing={typedDay} placeholder="Year-month-day" keyboardType="numbers-and-punctuation" maxLength={10} accessibilityLabel="Expected day, as year-month-day" />
      {bad && <Text style={[st.sub, { color: C.pink }]}>Write the day like {dayKey()}.</Text>}
      <View style={st.chips}>
        {[[0, 'Today'], [1, 'Tomorrow'], [3, 'In 3 days'], [7, 'In a week']].map(([n, label]) => (
          <Choice key={n} on={p.expectedOn === dayFromNow(n)} label={label} onPress={() => pickDay(dayFromNow(n))} />
        ))}
        {!!p.expectedOn && <Choice label="Clear" onPress={() => pickDay('')} />}
      </View>
      <PText style={st.sheetLabel}>Name</PText>
      <Field value={name} onChangeText={setName} onBlur={saveName} placeholder="e.g. Blue lamp for Sam" autoCapitalize="sentences" maxLength={120} accessibilityLabel="Package name" />
      {files.length > 0 && <PText style={st.sheetLabel}>Files</PText>}
      {files.map((r) => (
        <Choice key={r.file.id} label={r.file.filename} sub={r.kind === 'invoice' ? 'Invoice' : 'Label'} onPress={() => onOpenFile(r.file)} />
      ))}
      <Act
        icon="close"
        color={C.pink}
        label="Remove package"
        onPress={() => Alert.alert('Remove package?', nameOf(p), [{ text: 'Cancel', style: 'cancel' }, { text: 'Remove', style: 'destructive', onPress: () => (onClose(), removePackage(p.id)) }])}
      />
    </Sheet>
  )
}

const st = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  gap: { gap: 10 },
  group: { gap: 8 },
  btn: { minHeight: 51, minWidth: 72 },
  link: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 60, paddingHorizontal: 12, paddingVertical: 10, borderWidth: 2, borderColor: C.edge, backgroundColor: C.panel },
  linkText: { color: C.ink, fontSize: 16, lineHeight: 22, fontWeight: '600' },
  title: { color: C.ink, fontSize: 15, lineHeight: 20 },
  sub: { color: C.muted, fontSize: 13, lineHeight: 18 },
  empty: { color: C.muted, fontSize: 14, lineHeight: 20, paddingVertical: 6 },
  head: { flexDirection: 'row', alignItems: 'baseline', gap: 8, marginTop: 12 },
  headText: { fontSize: 17, lineHeight: 24, fontWeight: '700' },
  addRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  foundRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 56 },
  belongs: { justifyContent: 'center', minHeight: 48, paddingVertical: 6, borderTopWidth: 1, borderBottomWidth: 1, borderColor: C.edge },
  acts: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -6 },
  act: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 48, minWidth: 48, paddingHorizontal: 6, maxWidth: '100%' },
  actText: { fontSize: 15, lineHeight: 20, flexShrink: 1 },
  textBtn: { minHeight: 48, justifyContent: 'center' },
  textBtnText: { color: C.teal, fontSize: 15, lineHeight: 20 },
  pkg: { minHeight: 60, paddingHorizontal: 12, paddingVertical: 10, borderWidth: 2, borderColor: C.edge, backgroundColor: C.panel },
  scrim: { flex: 1, backgroundColor: 'rgba(5,5,15,0.7)', justifyContent: 'center', padding: 12 },
  sheet: { maxHeight: '88%', backgroundColor: C.panel, borderWidth: 3, borderColor: C.edge },
  sheetHead: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderBottomWidth: 2, borderBottomColor: C.edge },
  sheetBody: { padding: 12, paddingBottom: 24, gap: 10 },
  sheetLabel: { color: C.teal, marginTop: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  choice: { minHeight: 48, justifyContent: 'center', paddingHorizontal: 12, paddingVertical: 6, borderWidth: 2, borderColor: C.edge, backgroundColor: C.bg, maxWidth: '100%' },
})
