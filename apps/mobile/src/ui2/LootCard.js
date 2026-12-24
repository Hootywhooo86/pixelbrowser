// The Dungeon look's announcements: a floor reached, a quest done or a badge
// earned, each with a loot box to open. It never covers the whole page, and
// goes away by itself if it's left alone.
import { useEffect, useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import PixelFrame, { U } from '../pixel/PixelFrame'
import PixelImage from '../pixel/PixelImage'
import { IconButton, PButton } from '../ui'
import { onXpEvent } from '../xp'
import { announcements } from '../dungeon-core'
import { C, isDungeon, px, sys } from '../theme'

const LEAVE_AFTER = 12000

/** Shown one at a time. hidden: wait, e.g. during a full screen video. */
export default function LootCard({ hidden, style }) {
  const [queue, setQueue] = useState([])
  const [open, setOpen] = useState(false)
  const card = hidden ? null : queue[0]
  useEffect(() => (isDungeon() ? onXpEvent((e) => setQueue((q) => [...q, ...announcements(e)].slice(0, 5))) : undefined), [])
  const next = () => {
    setOpen(false)
    setQueue((q) => q.slice(1))
  }
  useEffect(() => {
    if (!card || open) return
    const t = setTimeout(next, LEAVE_AFTER)
    return () => clearTimeout(t)
  }, [card, open])
  if (!card) return null
  return (
    <View style={[st.place, style]} pointerEvents="box-none">
      <PixelFrame variant="panel" style={st.card} accessibilityLiveRegion="polite">
        <PixelImage name={`dungeon/box-${card.tier}${open ? '-open' : ''}`} />
        <View style={st.words}>
          <Text style={st.title} numberOfLines={2}>{card.title}</Text>
          <Text style={st.text}>{open ? card.loot : card.text}</Text>
          <PButton hot small label={open ? 'Take it' : 'Open the box'} onPress={open ? next : () => setOpen(true)} style={{ alignSelf: 'flex-start', marginTop: 6 }} />
        </View>
        <IconButton icon="close" label="Dismiss" onPress={next} />
      </PixelFrame>
    </View>
  )
}

const st = StyleSheet.create({
  place: { position: 'absolute', left: 8, right: 8, alignItems: 'center' },
  card: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, width: '100%', maxWidth: 520, paddingLeft: 14, paddingRight: 4, paddingTop: 10, paddingBottom: 12 + U },
  words: { flex: 1, paddingTop: 4 },
  title: { ...px(26), color: C.orangeText },
  text: { ...sys(15, 21), color: C.ink },
})
