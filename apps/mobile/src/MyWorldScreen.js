// "My world": a bigger look at Bitter's lake, what you've unlocked and what's
// next, the weather and season switches, and a picture to share. The picture
// is only the scene: no name, level, numbers or sites are in it.

import { useEffect, useRef, useState } from 'react'
import { Alert, Modal, PixelRatio, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { captureRef, releaseCapture } from 'react-native-view-shot'
import * as Sharing from 'expo-sharing'
import { useStore } from './store'
import { progressOf } from './xp-core'
import { ITEMS, TOP_LEVEL, isUnlocked, itemsFor, nextUnlock, weatherName } from './world-core'
import { PButton, PHeader, PProgress, PSwitch, ScreenHead } from './ui'
import { Dialog } from './ScreenFrame'
import PixelFrame, { U } from './pixel/PixelFrame'
import PixelIcon from './PixelIcon'
import Scene from './pixel/Scene'
import PixelImage, { artUnit } from './pixel/PixelImage'
import { SCENE_SIZE } from './pixel/sprites'
import { CELLS } from './pixel/world-cells'
import { Cell } from './pixel/WorldParts'
import { setWorld, showItem, useWorld } from './pixel/useWorld'
import { C, isDungeon, levelWord, px, sys } from './theme'
import { DUNGEON_ITEMS, TOP_FLOOR, isOwned, nextDungeonItem } from './dungeon-core'

const fmt = (n) => Number(n || 0).toLocaleString('en-US')
const NAMES = { dawn: 'Dawn', day: 'Daytime', dusk: 'Dusk', night: 'Night' }
const levelOfItem = (i) => i.level ?? i.stages?.[0][0] ?? 0

export default function MyWorldScreen({ visible, onClose }) {
  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      {visible ? <MyWorld onClose={onClose} /> : null}
    </Modal>
  )
}

function MyWorld({ onClose }) {
  const insets = useSafeAreaInsets()
  const { width, height } = useWindowDimensions()
  const { time, world, level, badges, settings } = useWorld()
  const xpTotal = useStore((s) => s.xp?.total || 0)
  const [onScreen, setOnScreen] = useState(true)
  const [sharing, setSharing] = useState(false)
  const xp = progressOf(xpTotal)
  const dungeon = isDungeon()
  const next = dungeon ? nextDungeonItem(level) : nextUnlock(level)
  const owned = dungeon ? isOwned : isUnlocked
  const all = [...(dungeon ? DUNGEON_ITEMS : ITEMS)].sort((a, b) => levelOfItem(a) - levelOfItem(b))
  const mine = all.filter((i) => owned(i, level, badges))
  const locked = all.filter((i) => !owned(i, level, badges))
  const cols = width >= 700 ? 6 : 3

  return (
    <View style={[st.wrap, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
      <ScreenHead title={dungeon ? 'My dungeon' : 'My world'} onBack={onClose} />
      <ScrollView contentContainerStyle={{ paddingBottom: 48 }} scrollEventThrottle={200} onScroll={(e) => setOnScreen(e.nativeEvent.contentOffset.y < 360)}>
        <Lake width={width} height={height} time={time} world={world} animate={onScreen && !sharing} />
        <View style={st.body}>
          <Text style={st.hint}>Drag the picture to look around. {dungeon ? 'No weather down here, only drips.' : `${NAMES[time]}, ${world.season}. ${weatherName(world.weather)}.`}</Text>

          <PixelFrame variant="panel" style={st.panel}>
            <View style={st.levelRow}>
              <Text style={[st.big, { color: C.orangeText, flex: 1 }]} numberOfLines={1}>{levelWord()} {level}</Text>
              <Text style={st.small} numberOfLines={1}>{fmt(xp.needed - xp.into)} XP to {levelWord().toLowerCase()} {level + 1}</Text>
            </View>
            <PProgress value={xp.pct} segments={20} color={C.orange} />
            {next ? (
              <View style={st.nextRow}>
                <Thumb cell={next.cell} pic={dungeon && next.id} />
                <View style={{ flex: 1 }}>
                  <Text style={st.small}>Next, {dungeon ? 'on floor' : 'at level'} {next.level}</Text>
                  <Text style={st.title} numberOfLines={2}>{next.name}</Text>
                </View>
              </View>
            ) : (
              <Text style={st.title}>{dungeon ? `Your dungeon is full. Everything down to floor ${TOP_FLOOR} is here.` : `Your world is complete. Everything up to level ${TOP_LEVEL} is here.`}</Text>
            )}
          </PixelFrame>

          <PButton hot icon="share" label="Share picture" onPress={() => setSharing(true)} style={{ marginTop: 12 }} />

          {dungeon ? null : (
            <>
          <PHeader>Weather and seasons</PHeader>
          <PixelFrame variant="panel" style={st.list}>
            <Row title="Weather" sub="Made up from today's date. Your location is never used." value={settings.weather} onChange={(v) => setWorld({ weather: v })} />
            <Row line title="Seasons" sub="Spring blossom, autumn leaves and winter snow" value={settings.seasons} onChange={(v) => setWorld({ seasons: v })} />
            <Row line title="Southern hemisphere" sub="Winter starts in June" value={settings.south} disabled={!settings.seasons} onChange={(v) => setWorld({ south: v })} />
          </PixelFrame>
            </>
          )}

          {mine.length > 0 && (
            <>
              <PHeader>{dungeon ? 'In your dungeon' : 'In your world'}</PHeader>
              <Text style={st.help}>Tap something to hide it or bring it back.</Text>
              <View style={st.grid}>
                {mine.map((i) => (
                  <Item key={i.id} cols={cols} item={i} level={level} badges={badges} shown={!settings.hidden[i.id]} />
                ))}
              </View>
            </>
          )}
          {locked.length > 0 && (
            <>
              <PHeader>Still to come</PHeader>
              <View style={st.grid}>
                {locked.map((i) => (
                  <Item key={i.id} cols={cols} item={i} locked />
                ))}
              </View>
            </>
          )}
        </View>
      </ScrollView>
      <ShareDialog visible={sharing} onClose={() => setSharing(false)} width={width} height={height} time={time} world={world} />
    </View>
  )
}

/** The scene, larger than the screen, to drag sideways. Starts in the middle. */
function Lake({ width, height, time, world, animate }) {
  const ref = useRef(null)
  // The biggest whole pixels that leave room for the rest of the page.
  let unit = 3
  while (unit < 6 && SCENE_SIZE.w * unit < width * 1.25 && SCENE_SIZE.h * (unit + 1) < height * 0.7) unit++
  const u = artUnit(`scene/${time}-back`, unit)
  const w = Math.max(Math.round(width * 1.25), SCENE_SIZE.w * u)
  const h = Math.min(SCENE_SIZE.h * u, Math.max(240, height * 0.62))
  const cut = Math.max(0, Math.floor(Math.min(82, SCENE_SIZE.h - h / u)))
  const start = Math.round((w - width) / 2)
  useEffect(() => {
    const t = setTimeout(() => ref.current?.scrollTo?.({ x: start, animated: false }), 0)
    return () => clearTimeout(t)
  }, [start])
  return (
    <ScrollView ref={ref} horizontal showsHorizontalScrollIndicator={false} contentOffset={{ x: start, y: 0 }} overScrollMode="never" bounces={false} style={{ height: h, flexGrow: 0 }} accessible accessibilityLabel={`A larger view of your ${isDungeon() ? 'dungeon' : 'world'}`}>
      <Scene time={time} width={w} height={h} cut={cut} unit={unit} world={world} animate={animate} />
    </ScrollView>
  )
}

function Row({ title, sub, value, onChange, disabled, line }) {
  return (
    <View style={[st.row, line && st.line]}>
      <View style={{ flex: 1 }}>
        <Text style={st.title}>{title}</Text>
        <Text style={st.small}>{sub}</Text>
      </View>
      <PSwitch label={title} value={value} onChange={onChange} disabled={disabled} />
    </View>
  )
}

// Things made of two cut-outs: [cell, x, y] from the first one's corner.
const EXTRAS = { pole: ['flags', -4, 3], windmill: ['blades1', -9, -10] }

/** One thing on its own, in the biggest whole pixels that fit. */
function Thumb({ cell, pic, box = 72, tint }) {
  if (pic) return <View style={{ width: box, height: box, alignItems: 'center', justifyContent: 'center' }}><PixelImage name={`dungeon/${pic}`} unit={1.5} tint={tint} /></View>
  const [, , w, h] = CELLS[cell]
  const [extra, ex = 0, ey = 0] = EXTRAS[cell] || []
  const [ew, eh] = extra ? CELLS[extra].slice(2) : [0, 0]
  const left = Math.min(0, ex)
  const top = Math.min(0, ey)
  const fullW = Math.max(w, ex + ew) - left
  const fullH = Math.max(h, ey + eh) - top
  const unit = Math.max(fullW, fullH) * 2 <= box ? 2 : 1
  // The pictures start at 2 screen pixels a dot, so read the real size back.
  const u = artUnit('scene/day-back', unit)
  const x = Math.round((box / u - fullW) / 2) - left
  const y = Math.round((box / u - fullH) / 2) - top
  return (
    <View style={{ width: box, height: box }}>
      <Cell cell={cell} unit={unit} u={u} x={x} y={y} tint={tint} />
      {extra ? <Cell cell={extra} unit={unit} u={u} x={x + ex} y={y + ey} tint={tint} /> : null}
    </View>
  )
}

function Item({ item, level = 1, badges = 0, shown, locked, cols }) {
  const pic = isDungeon() && item.id
  const cell = pic ? null : locked ? item.stages[0][1] : itemsFor({ level, badges }).find((i) => i.id === item.id).cell
  const need = item.badges ? 'First badge' : `${levelWord()} ${levelOfItem(item)}`
  const body = (pressed) => (
    <>
      <PixelFrame variant={locked || !shown ? 'input' : 'card'} pressed={!!pressed} style={st.itemFrame}>
        <View style={!locked && !shown && { opacity: 0.35 }}>
          <Thumb cell={cell} pic={pic} tint={locked ? C.edge : undefined} />
        </View>
        {locked ? null : <View style={st.mark}><PixelIcon name={shown ? 'check' : 'hide'} size={24} /></View>}
      </PixelFrame>
      <Text style={st.itemName} numberOfLines={2}>{item.name}</Text>
      <Text style={[st.small, { textAlign: 'center' }]} numberOfLines={1}>{locked ? need : shown ? 'Showing' : 'Hidden'}</Text>
    </>
  )
  const box = [st.item, { width: `${100 / cols}%` }]
  if (locked) return <View style={box} accessible accessibilityLabel={`${item.name}, ${item.badges ? 'comes with your first badge' : `unlocks at ${levelWord().toLowerCase()} ${levelOfItem(item)}`}`}>{body()}</View>
  return (
    <Pressable style={box} onPress={() => showItem(item.id, !shown)} accessibilityRole="switch" accessibilityState={{ checked: shown }} accessibilityLabel={`Show ${item.name}`}>
      {({ pressed }) => body(pressed)}
    </Pressable>
  )
}

/** Shows exactly what will be shared, then shares it. */
function ShareDialog({ visible, onClose, width, height, time, world }) {
  const shot = useRef(null)
  const [busy, setBusy] = useState(false)
  const dpr = PixelRatio.get()
  const room = Math.min(width - 32 - 32, 528, (height * 0.6 * SCENE_SIZE.w) / SCENE_SIZE.h)
  const k = Math.max(2, Math.min(8, Math.floor((room * dpr) / SCENE_SIZE.w)))
  const u = k / dpr
  const share = async () => {
    if (busy) return
    setBusy(true)
    let uri
    try {
      if (!(await Sharing.isAvailableAsync())) throw new Error("Sharing isn't available on this device.")
      uri = await captureRef(shot.current, { format: 'png', result: 'tmpfile', fileName: 'my-bit-world' })
      await Sharing.shareAsync(uri, { mimeType: 'image/png', dialogTitle: isDungeon() ? 'Share my dungeon' : 'Share my world' })
      onClose()
    } catch (e) {
      Alert.alert("Couldn't share the picture", e?.message || 'Try again.')
    } finally {
      setBusy(false)
      if (uri) setTimeout(() => releaseCapture(uri), 60000) // the other app may still be reading it
    }
  }
  return (
    <Dialog visible={visible} onClose={onClose} title="Share picture">
      <View ref={shot} collapsable={false} style={{ width: SCENE_SIZE.w * u, height: SCENE_SIZE.h * u, alignSelf: 'center', backgroundColor: C.bg }}>
        <Scene time={time} width={SCENE_SIZE.w * u} height={SCENE_SIZE.h * u} unit={u} world={world} bitter="happy" animate={false} />
      </View>
      <Text style={st.small}>Just this picture is shared. It has no name, level or browsing details in it.</Text>
      <View style={st.buttons}>
        <PButton label="Cancel" onPress={onClose} style={{ flex: 1 }} />
        <PButton hot label={busy ? 'Sharing' : 'Share'} disabled={busy} onPress={share} style={{ flex: 1 }} />
      </View>
    </Dialog>
  )
}

const st = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: C.bg },
  body: { paddingHorizontal: 14, width: '100%', maxWidth: 760, alignSelf: 'center' },
  hint: { ...sys(14, 20), color: C.muted, marginTop: 10, paddingHorizontal: 4 },
  help: { ...sys(14, 20), color: C.muted, paddingHorizontal: 4, marginBottom: 10 },
  panel: { marginTop: 12, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 12 + U, gap: 10 },
  levelRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  big: px(32),
  small: { ...sys(13, 18), color: C.muted },
  title: { ...sys(16, 21, '500'), color: C.ink },
  nextRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  list: { paddingHorizontal: 14, paddingTop: 4, paddingBottom: 4 + U },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 60, paddingVertical: 8 },
  line: { borderTopWidth: U, borderTopColor: C.hover },
  grid: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -4, rowGap: 14 },
  item: { alignItems: 'center', paddingHorizontal: 4 },
  itemFrame: { width: 100, height: 92, alignItems: 'center', justifyContent: 'center' },
  mark: { position: 'absolute', right: 2, top: 2 },
  itemName: { ...sys(14, 18, '500'), color: C.ink, textAlign: 'center', marginTop: 6 },
  buttons: { flexDirection: 'row', gap: 10, marginTop: 4 },
})
