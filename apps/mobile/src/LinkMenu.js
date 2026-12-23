// The menu for a long-press on a link or an image. Addresses and words come
// from the web page, so they're only ever shown, never trusted.
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { BottomSheet, Label, Note, f } from './ScreenFrame'
import PixelIcon from './PixelIcon'
import { C } from './theme'
import { hostOf, isWeb } from './browser/address'

// Characters that can make text look like something it isn't.
const TRICKS = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]+/g
const str = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '')

/** What was pressed, tidied up: { link, text, image, page, private }, or null. */
export function readLongPress(e) {
  const link = str(e?.link, 200000)
  const image = str(e?.image, 200000)
  if (!link && !image) return null
  return { link, image, text: str(e.text, 500).replace(TRICKS, ' ').trim(), page: str(e.page, 8000), private: !!e.private }
}

/** Google Lens looks at the picture at this address. Google sees the address. */
export const imageSearchUrl = (src) => `https://lens.google.com/uploadbyurl?url=${encodeURIComponent(src)}`

const short = (url) => (/^data:/i.test(url) ? 'Image built into the page' : url.replace(TRICKS, '').slice(0, 300))

/**
 * target: from readLongPress. do(action, target) runs what was tapped:
 * open | background | private | copyLink | copyText | shareLink | downloadLink |
 * openImage | saveImage | copyImage | shareImage | searchImage
 */
export default function LinkMenu({ target, canOpenPrivate, onAction, onClose }) {
  if (!target) return null
  const { link, image, text } = target
  const run = (action) => () => {
    onClose()
    onAction(action, target)
  }
  const web = isWeb(link)
  const webImage = isWeb(image)
  const main = link || image
  return (
    <BottomSheet visible onClose={onClose} icon={link ? 'link' : 'eye'} site title={hostOf(main) || (link ? 'Link' : 'Image')}>
      <View style={st.about}>
        {text ? <Text style={f.rowTitle} numberOfLines={3}>{text}</Text> : null}
        <Text style={f.rowSub} numberOfLines={4}>{short(main)}</Text>
      </View>
      {link ? (
        <>
          {web && <Item icon="newtab" label={target.private ? 'Open in new private tab' : 'Open in new tab'} onPress={run('open')} />}
          {web && <Item icon="tabs" label="Open in background tab" onPress={run('background')} />}
          {web && !target.private && canOpenPrivate && <Item icon="private" label="Open in private tab" onPress={run('private')} />}
          <Item icon="copy" label="Copy link" onPress={run('copyLink')} />
          {text ? <Item icon="copy" label="Copy link text" onPress={run('copyText')} /> : null}
          <Item icon="share" label="Share link" onPress={run('shareLink')} />
          {web && <Item icon="downloads" label="Download link" onPress={run('downloadLink')} />}
        </>
      ) : null}
      {image ? (
        <>
          {link ? <Label>Image</Label> : null}
          {webImage && <Item icon="eye" label="Open image" onPress={run('openImage')} />}
          <Item icon="downloads" label="Save image" onPress={run('saveImage')} />
          {webImage && <Item icon="copy" label="Copy image address" onPress={run('copyImage')} />}
          {webImage && <Item icon="share" label="Share image address" onPress={run('shareImage')} />}
          {webImage && <Item icon="find" label="Search with Google Lens" onPress={run('searchImage')} />}
          {webImage && <Note>Google Lens only gets the image's address if you tap it.</Note>}
        </>
      ) : null}
    </BottomSheet>
  )
}

function Item({ icon, label, onPress }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => [st.item, pressed && { backgroundColor: C.hover }]}>
      <PixelIcon name={icon} size={32} />
      <Text style={[f.rowTitle, { flex: 1 }]}>{label}</Text>
    </Pressable>
  )
}

const st = StyleSheet.create({
  about: { gap: 4, paddingBottom: 8, borderBottomWidth: 2, borderBottomColor: C.hover },
  item: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 52 },
})
