// Small pixel building blocks shared by every screen. Boxes are PixelFrames
// (src/pixel/PixelFrame.js); the app's own words use the pixel font at a
// readable size, and everything you can tap is at least 48dp tall.
import { Pressable, Text, TextInput, View, StyleSheet } from 'react-native'
import { C, PIXEL_FONT, px, pixelSize, sys } from './theme'
import { RAMPS } from './themes'
import PixelIcon from './PixelIcon'
import PixelFrame, { U, inkOn } from './pixel/PixelFrame'
import { sentence } from './words'

export { sentence, PixelFrame }

const tidy = (children) => (Array.isArray(children) ? children.map((c) => (typeof c === 'string' ? sentence(c) : c)) : sentence(children))

/** Pixel-font text for the app's own words. Small sizes are raised to a readable one. */
export function PText({ style, children, ...rest }) {
  const flat = StyleSheet.flatten(style) || {}
  const size = flat.fontSize ? pixelSize(flat.fontSize) : null
  const fit = size ? { fontSize: size, lineHeight: Math.max(Math.round(size * 1.1), flat.lineHeight || 0) } : null
  return (
    <Text style={[s.ptext, style, fit]} {...rest}>
      {tidy(children)}
    </Text>
  )
}

const variantOf = (hot, color, tone) => {
  if (tone) return tone
  if (!hot) return 'button'
  if (color === C.pink) return 'danger'
  if (color === C.purple) return 'private'
  if (color === C.orange) return 'amber'
  return 'primary'
}

// Simple shapes that turn one colour on a teal button; detailed icons keep their own.
const PLAIN = new Set(['plus', 'close', 'check', 'send', 'back', 'forward', 'reload', 'up', 'down', 'more', 'play', 'stop'])

/**
 * Chunky pixel button. `hot` makes it the main one; with it, color C.pink,
 * C.purple or C.orange picks the danger, private or amber look (or pass
 * tone="danger" | "private" | "amber" | "primary"). `icon` goes before the
 * label. `small` is 40dp tall with a 48dp touch area.
 */
export function PButton({ label, icon, onPress, onLongPress, hot, color, tone, disabled, style, small, accessibilityLabel }) {
  const variant = variantOf(hot, color, tone)
  const ink = inkOn(variant)
  const cross = label === 'X' || label === '×'
  const text = cross ? '' : sentence(label)
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel || (cross ? 'Close' : text)}
      accessibilityState={{ disabled: !!disabled }}
      hitSlop={small ? 4 : 0}
      style={[s.btnWrap, disabled && s.off, style]}
    >
      {({ pressed }) => (
        <PixelFrame variant={variant} pressed={pressed} style={[s.btn, small && s.small, cross && s.square]}>
          {icon || cross ? <PixelIcon name={cross ? 'close' : icon} size={24} tint={variant === 'primary' && PLAIN.has(cross ? 'close' : icon) ? ink : undefined} /> : null}
          {text ? (
            <Text numberOfLines={small ? 1 : 2} style={[s.btnText, small && s.btnTextSmall, { color: ink }]}>
              {text}
            </Text>
          ) : null}
        </PixelFrame>
      )}
    </Pressable>
  )
}

/** Pixel switch: a raised knob that jumps across a sunken track. */
export function PSwitch({ value, onChange, label = 'Switch', accessibilityLabel, disabled }) {
  return (
    <Pressable
      onPress={() => onChange(!value)}
      disabled={disabled}
      accessibilityRole="switch"
      accessibilityState={{ checked: !!value, disabled: !!disabled }}
      accessibilityLabel={accessibilityLabel || `${label} ${value ? 'on' : 'off'}`}
      hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
      style={disabled && s.off}
    >
      <PixelFrame variant={value ? 'primary' : 'input'} style={s.switch}>
        <PixelFrame variant="button" style={[s.knob, value ? { right: 0 } : { left: 0 }]} />
      </PixelFrame>
    </Pressable>
  )
}

/** Sunken text box. */
export function Field({ style, ...props }) {
  const flat = StyleSheet.flatten(style) || {}
  const { flex, flexGrow, flexShrink, width, minWidth, maxWidth, margin, marginTop, marginBottom, marginHorizontal, marginVertical, alignSelf, ...inner } = flat
  const outer = { flex, flexGrow, flexShrink, width, minWidth, maxWidth, margin, marginTop, marginBottom, marginHorizontal, marginVertical, alignSelf }
  return (
    <PixelFrame variant="input" style={outer}>
      <TextInput placeholderTextColor={C.muted} autoCapitalize="none" autoCorrect={false} {...props} style={[s.field, props.multiline ? s.fieldMulti : s.fieldSingle, inner]} />
    </PixelFrame>
  )
}

/** Raised panel. `color` marks it with a coloured bar on the left. */
export function PCard({ children, style, color, ...rest }) {
  return (
    <PixelFrame variant="panel" style={style} {...rest}>
      {color ? <View style={[s.cardMark, { backgroundColor: color }]} /> : null}
      <View style={s.card}>{children}</View>
    </PixelFrame>
  )
}

/** Thin pixel line. */
export function PDivider({ color = C.hover, style }) {
  return <View style={[s.divider, { backgroundColor: color }, style]} />
}

/** Segmented bar, value 0 to 1. Orange bars get the amber shine from the art. */
export function PProgress({ value = 0, segments = 10, color = C.teal, style }) {
  const v = Math.max(0, Math.min(1, value || 0))
  const on = Math.round(v * segments)
  const fill = color === C.orange ? RAMPS.amber[3] : color
  const shine = color === C.orange ? RAMPS.amber[5] : C.tealHi
  return (
    <View style={[s.progress, style]} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.round(v * 100) }}>
      {Array.from({ length: segments }, (_, i) => (
        <View key={i} style={[s.segment, { backgroundColor: i < on ? fill : C.hover }]}>{i < on ? <View style={[s.shine, { backgroundColor: shine }]} /> : null}</View>
      ))}
    </View>
  )
}

/** Small tag, e.g. <PBadge label="Synced" color={C.teal} />. */
export function PBadge({ label, color = C.teal, style }) {
  return (
    <View style={[s.badge, { borderColor: color }, style]}>
      <Text style={[s.badgeText, { color }]} numberOfLines={1}>
        {sentence(label)}
      </Text>
    </View>
  )
}

/** Section label above a panel. */
export function PHeader({ children, color = C.muted, style }) {
  return (
    <View style={[s.header, style]}>
      <Text style={[s.headerText, { color }]} accessibilityRole="header">
        {tidy(children)}
      </Text>
    </View>
  )
}

/** Icon you can tap, with a 48dp touch area. */
export function IconButton({ icon, onPress, onLongPress, label, size = 24, disabled, tint, style }) {
  return (
    <Pressable onPress={onPress} onLongPress={onLongPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: !!disabled }} style={({ pressed }) => [s.iconBtn, pressed && { backgroundColor: C.hover }, disabled && s.off, style]}>
      <PixelIcon name={icon} size={size} tint={tint} />
    </Pressable>
  )
}

/** Top of a full screen: back arrow, big title, and optional buttons on the right. */
export function ScreenHead({ title, onBack, right, style }) {
  return (
    <View style={[s.head, style]}>
      {onBack ? <IconButton icon="back" label="Back" onPress={onBack} /> : <View style={{ width: 12 }} />}
      <Text style={s.headTitle} numberOfLines={1} accessibilityRole="header" adjustsFontSizeToFit minimumFontScale={0.75}>
        {sentence(title)}
      </Text>
      {right}
    </View>
  )
}

export const s = StyleSheet.create({
  ptext: { ...px(20), color: C.ink },
  off: { opacity: 0.4 },

  // The button keeps its own height and sits in the middle of whatever room it's
  // given. (flexGrow here made it fill the whole screen on Android.)
  btnWrap: { justifyContent: 'center' },
  btn: { minHeight: 52, flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingTop: 8, paddingBottom: 8 + U, alignItems: 'center', justifyContent: 'center' },
  small: { minHeight: 42, paddingHorizontal: 12, paddingTop: 4, paddingBottom: 4 + U, gap: 6 },
  square: { minWidth: 42, paddingHorizontal: 6 },
  btnText: { ...px(24), textAlign: 'center', flexShrink: 1 },
  btnTextSmall: px(20),

  switch: { width: 64, height: 36 },
  knob: { position: 'absolute', top: 2, width: 32, height: 32 },

  field: { color: C.ink, paddingHorizontal: 16, fontSize: 16, includeFontPadding: false, outlineStyle: 'none' },
  fieldSingle: { height: 52, paddingVertical: 0, textAlignVertical: 'center' },
  fieldMulti: { minHeight: 88, paddingVertical: 14, textAlignVertical: 'top' },

  card: { paddingHorizontal: 16, paddingTop: 14, paddingBottom: 14 + U, gap: 10 },
  cardMark: { position: 'absolute', left: 2 * U, top: 4 * U, bottom: 5 * U, width: 2 * U },

  divider: { height: U, marginVertical: 8 },

  progress: { flexDirection: 'row', gap: U, height: 12, padding: U, backgroundColor: C.outline },
  segment: { flex: 1 },
  shine: { height: U },

  badge: { alignSelf: 'flex-start', borderWidth: U, paddingHorizontal: 6, paddingVertical: 1, justifyContent: 'center' },
  badgeText: px(16),

  header: { marginTop: 20, marginBottom: 8, paddingHorizontal: 4 },
  headerText: px(20),

  iconBtn: { minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center' },

  head: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 60, paddingHorizontal: 8, backgroundColor: C.bg },
  headTitle: { ...px(32), flex: 1, color: C.ink, paddingLeft: 4 },

  // Rows inside panels.
  rowTitle: { ...sys(16, 21, '500'), color: C.ink },
  rowSub: { ...sys(13, 17), color: C.muted },
  body: { ...sys(15, 21), color: C.ink },
})

export { PIXEL_FONT }
