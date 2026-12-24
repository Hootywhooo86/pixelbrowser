// Pixel design tokens. C starts as the Bit theme; index.js swaps in the
// saved theme (src/themes.js) before any screen builds its styles.
import Constants from 'expo-constants'
import { themeColors } from './themes'

/**
 * Colours of the current theme. The old names (bg, panel, edge, teal, orange,
 * pink, ink, muted, purple…) are joined by the redesign's: raised (button
 * faces), hover, outline, onTeal (text on a teal face), warnBg, dangerBg…
 * See complete() in themes.js.
 */
export const C = { ...themeColors(null).colors }

export const PIXEL_FONT = 'Jersey10'
/** Pass to useFonts() in App.js. */
export const PIXEL_FONTS = { [PIXEL_FONT]: require('../assets/fonts/Jersey10-Regular.ttf') }

/** Pixel type sizes. Jersey 10 is small for its size, so nothing goes below 16. */
export const TYPE = { title: 32, big: 26, button: 24, label: 20, small: 18, min: 16 }

// Sizes written for the old font (6 to 15) and what they mean now.
const OLD = { 6: 16, 7: 18, 8: 20, 9: 20, 10: 24, 11: 24, 12: 26, 13: 26, 14: 32, 15: 32 }
export const pixelSize = (n) => (n >= 16 ? n : OLD[Math.max(6, Math.round(n))])

/**
 * Pixel-font text style, for the app's own words only. Site names, page
 * titles, emails and anything else that comes from a person or a website use
 * the system font, which has every alphabet.
 */
export function px(size, lineScale = 1.1) {
  const fontSize = pixelSize(size)
  return {
    fontFamily: PIXEL_FONT,
    fontSize,
    lineHeight: Math.round(fontSize * Math.max(1.1, Math.min(lineScale, 1.3))),
    letterSpacing: 0.3,
    includeFontPadding: false,
    textAlignVertical: 'center',
  }
}

/** System font text. */
export const sys = (fontSize, lineHeight = Math.round(fontSize * 1.35), fontWeight = '400') => ({ fontSize, lineHeight, fontWeight, includeFontPadding: false })

let light = false
let theme = 'bit'

/** What a phone that never chose a theme starts with: the test build shows off the Dungeon. */
export const FIRST_THEME = Constants.expoConfig?.extra?.testBuild ? 'dungeon' : 'bit'

/** The Dungeon look has its own scene, Bitter and words. Fixed while the app runs: a new theme reloads it. */
export const isDungeon = () => theme === 'dungeon'
/** The theme on screen: a phone that never chose one may start with another than 'bit'. */
export const themeId = () => theme
/** "Level" in most looks, "Floor" in the Dungeon. */
export const levelWord = () => (isDungeon() ? 'Floor' : 'Level')

/** Copy a saved theme choice { id, custom } into C. Call before styles are built. */
export function applyThemeToC(choice) {
  const t = themeColors(choice)
  Object.assign(C, t.colors)
  light = t.light
  theme = choice?.id || 'bit'
}

/** True when the current theme has a light background (use a dark status bar). */
export function isLightTheme() {
  return light
}

// ---------- saving and syncing the choice ----------

export const THEME_KEY = 'pixel-theme-v1'

/**
 * Save a theme choice { id, custom }, sync it, and reload the app so every
 * screen redraws in the new colors. Returns false if the app couldn't reload
 * (then the theme applies on the next start).
 */
export async function setTheme(choice, { sync = true, reload = true } = {}) {
  const AsyncStorage = require('@react-native-async-storage/async-storage').default
  const { update, putRecord } = require('./store')
  const clean = { id: choice?.id || 'bit', custom: choice?.id === 'custom' ? choice.custom || null : null }
  update((s) => {
    s.theme = clean.id
    s.customTheme = clean.custom
  })
  if (sync) putRecord('settings', 'theme', clean)
  await AsyncStorage.setItem(THEME_KEY, JSON.stringify(clean)).catch(() => {})
  if (!reload) return false
  try {
    const { reloadAppAsync } = require('expo')
    await reloadAppAsync('Theme changed')
    return true
  } catch {
    return false
  }
}

/**
 * Apply a theme chosen on another device (call after sync pulls records).
 * It's saved and shows the next time the app opens, so browsing is never interrupted.
 */
export async function applyRemoteTheme() {
  const { getState } = require('./store')
  const rec = getState()?.records?.settings?.theme
  if (!rec || rec.deleted || !rec.data || rec.deviceId === getState().deviceId) return false
  const s = getState()
  const same = rec.data.id === s.theme && JSON.stringify(rec.data.custom || null) === JSON.stringify(s.customTheme || null)
  if (same) return false
  return setTheme(rec.data, { sync: false, reload: false })
}
