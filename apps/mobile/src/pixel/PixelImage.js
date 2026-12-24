// Pixel art that is never resampled. Every sprite is exported at whole-number
// scales (scripts/pixel-art/build.py); this picks the file that matches the
// screen's density and lays it out at exactly that many device pixels, so one
// art pixel is always a whole number of screen pixels.
import { Image, PixelRatio } from 'react-native'
import { SPRITES as BASE } from './sprites'
import { DUNGEON_SPRITES } from './dungeon-sprites'

const SPRITES = { ...BASE, ...DUNGEON_SPRITES }

/** Which exported scale to use for `unit` dp per art pixel, on this screen. */
export function artScale(files, unit = 1, dpr = PixelRatio.get()) {
  const want = Math.max(1, Math.round(unit * dpr))
  if (files[want]) return want
  const have = Object.keys(files).map(Number)
  return have.reduce((best, k) => (Math.abs(k - want) < Math.abs(best - want) ? k : best), have[0])
}

/** Size in dp of one art pixel for a sprite at `unit`. */
export function artUnit(name, unit = 1) {
  const sprite = SPRITES[name]
  return sprite ? artScale(sprite[4], unit) / PixelRatio.get() : unit
}

/** Round a dp length to whole device pixels. */
export const snap = (dp) => PixelRatio.roundToNearestPixel(dp)

/**
 * <PixelImage name="i32/star" unit={1} />: one art pixel is about `unit` dp.
 * `tint` paints the whole shape one colour (for icons on bright buttons).
 */
export default function PixelImage({ name, unit = 1, tint, style, ...rest }) {
  const sprite = SPRITES[name]
  if (!sprite) return null
  const [w, h, , , files] = sprite
  const k = artScale(files, unit)
  const u = k / PixelRatio.get()
  return (
    <Image
      source={files[k]}
      fadeDuration={0}
      resizeMode="stretch"
      style={[{ width: w * u, height: h * u }, tint && { tintColor: tint }, style]}
      accessibilityIgnoresInvertColors
      {...rest}
    />
  )
}
