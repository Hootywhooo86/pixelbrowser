// The full-colour pixel icons (drawn by scripts/pixel-art). Small ones are
// 24x24 for bars and buttons, the rest 32x32. Each meaning has its own icon.
import PixelImage from './pixel/PixelImage'
import { SPRITES } from './pixel/sprites'

// Names the app used before the redesign.
const OLD = { bookmark: 'bookmarks', download: 'downloads', xp: 'trophy', space: 'spaces' }

const has = (set, name) => !!SPRITES[`${set}/${name}`]
const spriteFor = (name, big) => {
  const n = OLD[name] || name
  const order = big ? ['i32', 'i24'] : ['i24', 'i32']
  const hit = order.find((set) => has(set, n) || has(set, big && n === 'search' ? 'find' : n))
  if (!hit) return null
  return has(hit, n) ? `${hit}/${n}` : `${hit}/find`
}

export const ICON_NAMES = [...new Set([...Object.keys(SPRITES).filter((k) => /^i(24|32)\//.test(k)).map((k) => k.slice(4)), ...Object.keys(OLD)])]

/**
 * <PixelIcon name="back" size={24} />. Sizes snap to the art: up to 27 uses
 * the 24dp icon, up to 47 the 32dp one, then double size. The icons keep
 * their own colours; pass `tint` only on bright buttons.
 */
export default function PixelIcon({ name, size = 24, tint, style }) {
  const sprite = spriteFor(name, size > 27)
  if (!sprite) return null
  return <PixelImage name={sprite} unit={size >= 48 ? 2 : 1} tint={tint} style={style} />
}

