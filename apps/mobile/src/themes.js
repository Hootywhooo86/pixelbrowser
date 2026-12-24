// Pixel themes. Each theme fills the same keys as C in theme.js, so every
// screen picks it up. A theme is applied before the app's styles are built
// (see index.js); changing it reloads the app.
//
// A theme only has to name a few colours. complete() works out the rest
// (button faces, bevels, outlines, tints) and nudges any text colour that
// would be hard to read until it has at least 4.5:1 contrast.

/** The art's colour ramps, dark to light (same values as scripts/pixel-art/pixelkit.py). */
export const RAMPS = {
  night: ['#07060f', '#0f0d1f', '#1a1733', '#28244d', '#3b366e', '#565096', '#7f79bd', '#aaa5d8', '#d6d2f2', '#f4f1ff'],
  teal: ['#04302f', '#084a42', '#0e7c6f', '#1ba894', '#2dd4bf', '#96f5e1', '#e6fffa'],
  amber: ['#4a1f08', '#7a3e00', '#c46c0a', '#ff9f1c', '#ffc65a', '#ffe6a8', '#fff7dc'],
  rose: ['#4a0f2e', '#8a1f4e', '#d13a72', '#ff5d8f', '#ff9cb8', '#ffd9e4', '#fff2f6'],
  violet: ['#24124a', '#3d1f63', '#6b3fa8', '#9a68e0', '#c084fc', '#e3c6ff', '#f8efff'],
  sky: ['#12264d', '#1f4689', '#2f74c8', '#55a6f0', '#93d1ff', '#d3efff', '#f4fbff'],
  leaf: ['#0b2a2b', '#12453a', '#1f6b45', '#3c9a4f', '#7cc95c', '#c8ec86', '#f2ffd0'],
}
const N = RAMPS.night
const T = RAMPS.teal
const V = RAMPS.violet
const R = RAMPS.rose
const R_AMBER = RAMPS.amber[4]

const rgb = (hex) => {
  const n = parseInt(String(hex).replace('#', ''), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}
const toHex = (c) => `#${c.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('')}`
/** Blend two hex colours: t = 0 gives a, 1 gives b. */
export const mix = (a, b, t) => {
  const x = rgb(a)
  const y = rgb(b)
  return toHex(x.map((v, i) => v + (y[i] - v) * t))
}
const lum = (hex) => {
  const [r, g, b] = rgb(hex).map((v) => {
    const s = v / 255
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
/** WCAG contrast ratio of two hex colours, 1 to 21. */
export function contrast(a, b) {
  const x = lum(a)
  const y = lum(b)
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
}
const worst = (hex, faces) => Math.min(...faces.map((f) => contrast(hex, f)))
/** Move a text colour toward white or black until it reads on every face. */
function readable(hex, faces, min = 4.5) {
  if (worst(hex, faces) >= min) return hex
  const end = worst('#ffffff', faces) >= worst('#000000', faces) ? '#ffffff' : '#000000'
  for (let t = 0.05; t < 1; t += 0.05) if (worst(mix(hex, end, t), faces) >= min) return mix(hex, end, t)
  return end
}
/** The better of two text colours for a solid face. */
const onFace = (face, dark, light) => {
  const best = contrast(dark, face) >= contrast(light, face) ? dark : light
  return contrast(best, face) >= 4.5 ? best : contrast('#000000', face) >= contrast('#ffffff', face) ? '#000000' : '#ffffff'
}

/** Fill in every colour the screens use from a theme's basic ones. */
export function complete(base, light = false) {
  const c = { pink: R[3], purple: V[4], ...base }
  const lift = (t) => mix(c.panel, c.ink, t)
  c.raised = c.raised || lift(light ? 0.1 : 0.2) // button faces
  c.raisedHi = c.raisedHi || (light ? '#ffffff' : lift(0.5))
  c.raisedLo = c.raisedLo || (light ? lift(0.3) : c.panel)
  c.hover = c.hover || lift(light ? 0.08 : 0.1) // pressed rows, soft dividers
  c.panelHi = c.panelHi || (light ? c.edge : lift(0.32))
  c.panelLo = c.panelLo || (light ? c.edge : c.bg)
  c.outline = c.outline || (light ? mix(c.ink, c.edge, 0.25) : mix(c.bg, '#000000', 0.6))
  const faces = [c.bg, c.panel, c.hover]
  c.ink = readable(c.ink, [...faces, c.raised], 7)
  c.inkSoft = c.inkSoft || readable(mix(c.ink, c.muted, 0.35), faces)
  for (const k of ['muted', 'teal', 'orange', 'pink', 'purple']) c[k] = readable(c[k], faces)
  c.tealDark = c.tealDark || mix(c.teal, '#000000', 0.45)
  c.tealHi = c.tealHi || mix(c.teal, '#ffffff', 0.5)
  c.tealMid = c.tealMid || mix(c.teal, '#000000', light ? 0.1 : 0.2)
  c.tealOutline = c.tealOutline || mix(c.teal, '#000000', 0.8)
  c.onTeal = onFace(c.tealMid, N[0], '#ffffff')
  if (contrast(c.onTeal, c.teal) < 4.5) c.tealMid = c.teal
  c.onTeal = onFace(c.teal, N[0], '#ffffff')
  c.violet = c.violet || V[2]
  c.violetHi = c.violetHi || V[4]
  c.violetLo = c.violetLo || V[1]
  c.violetOutline = c.violetOutline || V[0]
  c.onViolet = onFace(c.violet, N[0], N[9])
  c.purpleDark = c.purpleDark || (light ? '#ede4ff' : V[1]) // private backgrounds
  c.onPurple = onFace(c.purple, N[0], '#ffffff')
  c.danger = c.danger || '#c92f66'
  c.dangerHi = c.dangerHi || R[4]
  c.dangerLo = c.dangerLo || R[1]
  c.dangerOutline = c.dangerOutline || R[0]
  c.onDanger = onFace(c.danger, N[0], '#ffffff')
  c.onOrange = onFace(c.orange, N[0], '#ffffff')
  c.tealText = worst(c.tealHi, faces) >= 4.5 ? c.tealHi : c.teal // big numbers, Bitter's label
  c.orangeText = worst(R_AMBER, faces) >= 4.5 && !light && c.orange === '#ff9f1c' ? R_AMBER : c.orange
  c.warnBg = mix(c.panel, c.orange, 0.12)
  c.dangerBg = mix(c.panel, c.pink, 0.12)
  c.okBg = mix(c.panel, c.teal, 0.12)
  // Text on the tinted boxes: orange, pink and teal, checked against them.
  c.warnInk = readable(c.orange, [c.warnBg])
  c.dangerInk = readable(c.pink, [c.dangerBg])
  c.okInk = readable(c.teal, [c.okBg])
  return c
}

function make(id, label, p, extra = {}) {
  const base = { bg: p.bg, panel: p.panel, edge: p.edge, teal: p.accent, tealDark: p.accentDark, orange: p.orange, ink: p.ink, muted: p.muted, ...(extra.colors || {}) }
  return { id, label, light: !!extra.light, colors: complete(base, !!extra.light) }
}

export const THEMES = {
  bit: make(
    'bit',
    'Bit (default)',
    { bg: N[1], panel: N[2], edge: N[4], accent: T[4], accentDark: T[2], ink: N[9], muted: N[7], orange: '#ff9f1c' },
    { colors: { raised: N[4], raisedHi: N[6], raisedLo: N[2], hover: N[3], panelHi: N[5], panelLo: N[1], outline: N[0], inkSoft: N[8], tealHi: T[5], tealMid: T[3], tealOutline: T[0], purpleDark: '#2a1650' } }
  ),
  // The id stays "gameboy" so saved and synced choices keep working.
  gameboy: make('gameboy', 'Pocket green', { bg: '#0f380f', panel: '#1e4d1e', edge: '#3d763d', accent: '#9bbc0f', accentDark: '#5a7a0a', ink: '#e0f8d0', muted: '#a9c84a', orange: '#c4e05a' }, { colors: { purple: '#c4e05a', purpleDark: '#24451a' } }),
  // Its own scene, Bitter and wording: see isDungeon() in theme.js.
  dungeon: make('dungeon', 'Dungeon', { bg: '#0b0912', panel: '#1b1826', edge: '#565069', accent: '#3fd6ea', accentDark: '#15607a', ink: '#f6f1ff', muted: '#a9a2bf', orange: '#ffb02e' }, { colors: { pink: '#ff6fcf', purple: '#c79bff', raised: '#37324a', hover: '#28243a', outline: '#05040a', panelHi: '#787190', purpleDark: '#2a1250' } }),
  arcade: make('arcade', 'Arcade neon', { bg: '#0a0014', panel: '#1a0633', edge: '#3a0f66', accent: '#ff2bd6', accentDark: '#9a0f80', ink: '#fff0ff', muted: '#b48ad8', orange: '#00f0ff' }, { colors: { pink: '#ffe14d' } }),
  sunset: make('sunset', 'Sunset', { bg: '#1a0b14', panel: '#2b1220', edge: '#4a1d33', accent: '#ff7b54', accentDark: '#a8452a', ink: '#fff1e6', muted: '#c99a9a', orange: '#ffd23f' }),
  mono: make('mono', 'Mono (high contrast)', { bg: '#000000', panel: '#111111', edge: '#ffffff', accent: '#ffffff', accentDark: '#888888', ink: '#ffffff', muted: '#cccccc', orange: '#ffff00' }, { colors: { pink: '#ff6b6b', purple: '#ffffff', purpleDark: '#333333' } }),
  light: make('light', 'Light', { bg: '#f4f1ff', panel: '#ffffff', edge: '#c9c4e6', accent: '#0b7a6b', accentDark: '#075a4f', ink: '#141428', muted: '#5c5a7a', orange: '#a65300' }, { light: true, colors: { pink: '#c2255c', purple: '#7c3aed', purpleDark: '#ede4ff' } }),
}

// Swatches for the custom theme builder: a small pixel palette.
export const SWATCHES = [
  '#000000', '#0f0d1f', '#0a0014', '#0f380f', '#1a0b14', '#1a1733', '#1a0633', '#1e4d1e', '#2b1220', '#26264a',
  '#3a0f66', '#306230', '#4a1d33', '#5c5a7a', '#9a97b8', '#c9c4e6', '#f4f1ff', '#ffffff', '#2dd4bf', '#0e9f8c',
  '#9bbc0f', '#4ade80', '#38bdf8', '#3b82f6', '#a78bfa', '#ff2bd6', '#ff5d8f', '#ff7b54', '#ff9f1c', '#ffd23f',
]

/** Is a hex color light? (for picking readable text and the status bar style) */
export function isLightColor(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || ''))
  if (!m) return false
  const n = parseInt(m[1], 16)
  const r = (n >> 16) & 255
  const g = (n >> 8) & 255
  const b = n & 255
  return 0.299 * r + 0.587 * g + 0.114 * b > 150
}

/** Darken a hex color (used for the custom theme's accent shadow). */
export function darken(hex, amount = 0.45) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || ''))
  if (!m) return hex
  const n = parseInt(m[1], 16)
  const f = (v) => Math.round(v * (1 - amount)).toString(16).padStart(2, '0')
  return `#${f((n >> 16) & 255)}${f((n >> 8) & 255)}${f(n & 255)}`
}

/** Colors for a saved choice { id, custom }. Unknown ids fall back to Bit. */
export function themeColors(choice) {
  const id = choice?.id || 'bit'
  if (id === 'custom' && choice.custom) {
    const c = choice.custom
    const bit = THEMES.bit.colors
    const bg = c.bg || bit.bg
    const light = isLightColor(bg)
    const base = {
      bg,
      panel: c.panel || bit.panel,
      edge: c.edge || (light ? '#c9c4e6' : mix(c.panel || bit.panel, c.ink || bit.ink, 0.22)),
      teal: c.accent || bit.teal,
      tealDark: darken(c.accent || bit.teal),
      orange: light ? '#a65300' : bit.orange,
      ink: c.ink || (light ? '#141428' : bit.ink),
      muted: light ? '#5c5a7a' : bit.muted,
    }
    return { light, colors: complete(base, light) }
  }
  const t = THEMES[id] || THEMES.bit
  return { light: t.light, colors: t.colors }
}
