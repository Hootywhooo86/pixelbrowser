// "Media" sheet for the page you're on: video speed, sleep timer,
// picture-in-picture, background play, and saving the page's videos/images.

import { useEffect, useState } from 'react'
import { View, Text, Pressable, StyleSheet, Image, Alert } from 'react-native'
import { useStore, update } from './store'
import { PButton, PSwitch } from './ui'
import PixelIcon from './PixelIcon'
import { BottomSheet, Chip, Label, f } from './ScreenFrame'
import { C } from './theme'
import { SPEEDS, speedFor, cantSave, saveMedia, onSleepChange, isPipSupported, setBackgroundPlay } from './media'

const SLEEP = [
  [15, '15 MIN'],
  [30, '30 MIN'],
  [60, '1 HOUR'],
  ['end', 'END OF VIDEO'],
]

const left = (endsAt) => {
  const m = Math.max(0, Math.ceil((endsAt - Date.now()) / 60000))
  return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`
}

/**
 * Props:
 *   url               the page
 *   getMedia()        → Promise<{ videos, images }> (run MEDIA_LIST_JS in the tab)
 *   onSpeed(rate)     apply a speed to the page (App injects setSpeed(url, rate))
 *   onSleep(choice)   15 | 30 | 60 | 'end' | null (App calls setSleepTimer)
 *   onPip()           enter picture-in-picture (Android; hidden when unsupported)
 *   onSaved(item)     a download finished (App opens it / shows a toast)
 */
export default function MediaSheet({ visible, url, onClose, getMedia, onSpeed, onSleep, onPip, onSaved }) {
  const bgPlay = useStore((s) => s.backgroundPlay !== false)
  const [speed, setSpeedState] = useState(1)
  const [sleep, setSleep] = useState({ endsAt: 0, atEnd: false })
  const [media, setMedia] = useState(null) // { videos, images } once scanned
  const [busy, setBusy] = useState(false)
  const [, tick] = useState(0)

  useEffect(() => onSleepChange(setSleep), [])
  useEffect(() => {
    if (!visible) return
    setSpeedState(speedFor(url))
    setMedia(null)
    const t = setInterval(() => tick((n) => n + 1), 30000) // refresh "minutes left"
    return () => clearInterval(t)
  }, [visible, url])

  if (!visible) return null
  const web = /^https?:/i.test(url || '')

  const scan = async () => {
    setBusy(true)
    try {
      setMedia((await getMedia?.()) || { videos: [], images: [] })
    } catch {
      setMedia({ videos: [], images: [] })
    }
    setBusy(false)
  }

  const save = async (item) => {
    const why = cantSave(item.src, url)
    if (why) return Alert.alert("Can't save this", why)
    const done = await saveMedia(item, url)
    if (done?.status === 'failed') Alert.alert('Download failed', done.error)
    else if (done?.status === 'done') onSaved?.(done)
  }

  return (
    <BottomSheet visible onClose={onClose} title="Media" icon="video">
          <Label>Video speed</Label>
          <View style={f.actions}>
            {SPEEDS.map((r) => (
              <Chip
                key={r}
                label={`${r}x`}
                on={speed === r}
                disabled={!web}
                onPress={() => {
                  setSpeedState(r)
                  onSpeed?.(r)
                }}
              />
            ))}
          </View>
          <Text style={f.note}>Remembered for this site.</Text>

          <Label>Sleep timer</Label>
          <View style={f.actions}>
            {SLEEP.map(([v, label]) => {
              return <Chip key={label} label={label} on={v === 'end' && sleep.atEnd} onPress={() => onSleep?.(v)} />
            })}
          </View>
          {(sleep.endsAt > 0 || sleep.atEnd) && (
            <View style={st.row}>
              <Text style={[f.rowTitle, { flex: 1 }]}>{sleep.atEnd ? 'Pausing at the end of this video' : `Pausing everything in ${left(sleep.endsAt)}`}</Text>
              <PButton small label="Cancel" onPress={() => onSleep?.(null)} />
            </View>
          )}

          {isPipSupported() && onPip && (
            <PButton icon="video" label="Picture in picture" onPress={onPip} disabled={!web} style={{ alignSelf: 'flex-start' }} />
          )}

          <View style={st.row}>
            <View style={{ flex: 1 }}>
              <Text style={f.rowTitle}>Keep playing in the background</Text>
              <Text style={f.rowSub}>Music and videos keep going with the screen off or in another app.</Text>
            </View>
            <PSwitch
              value={bgPlay}
              accessibilityLabel="Background play"
              onChange={(v) => {
                update((s) => (s.backgroundPlay = v))
                setBackgroundPlay(v)
              }}
            />
          </View>

          <Label>Save from this page</Label>
          {!media && <PButton label={busy ? 'Looking…' : 'Find videos and images'} onPress={scan} disabled={!web || busy} style={{ alignSelf: 'flex-start' }} />}
          {media && !media.videos.length && !media.images.length && <Text style={f.note}>No videos or images to save on this page.</Text>}
          {media?.videos.map((v) => {
            const why = cantSave(v.src, url)
            return (
              <View key={v.src} style={st.item}>
                <PixelIcon name={v.kind === 'audio' ? 'music' : 'video'} size={32} />
                <View style={{ flex: 1 }}>
                  <Text style={f.rowTitle} numberOfLines={1}>{decodeURIComponent(v.src.split(/[?#]/)[0].split('/').pop() || 'video')}</Text>
                  <Text style={f.rowSub} numberOfLines={2}>{why || `${v.kind === 'audio' ? 'Audio' : 'Video'}${v.duration ? ` · ${Math.round(v.duration / 60)} min` : ''}`}</Text>
                </View>
                {!why && <PButton small label="Save" onPress={() => save(v)} />}
              </View>
            )
          })}
          {media?.images.length > 0 && (
            <View style={st.grid}>
              {media.images.map((i) => (
                <Pressable key={i.src} onPress={() => save(i)} accessibilityLabel={`Save image ${i.alt || ''}`} style={st.thumb}>
                  <Image source={{ uri: i.src }} style={{ width: '100%', height: '100%' }} resizeMode="cover" />
                </Pressable>
              ))}
            </View>
          )}
          {media?.images.length > 0 && <Text style={f.note}>Tap an image to save it. You can also long-press any image on a page.</Text>}
    </BottomSheet>
  )
}

const st = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 60, paddingVertical: 6, borderBottomWidth: 2, borderBottomColor: C.hover },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  thumb: { width: 96, height: 96, borderWidth: 2, borderColor: C.outline, backgroundColor: C.bg },
})
