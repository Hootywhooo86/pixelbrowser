// Run: node --test apps/mobile/test/themes.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { THEMES, themeColors, contrast } from '../src/themes.js'

const PAIRS = [
  ...['ink', 'inkSoft', 'muted', 'teal', 'orange', 'pink', 'purple'].flatMap((t) => ['bg', 'panel', 'hover'].map((f) => [t, f])),
  ['ink', 'raised'], ['onTeal', 'teal'], ['onTeal', 'tealMid'], ['onViolet', 'violet'], ['onDanger', 'danger'], ['onOrange', 'orange'], ['onPurple', 'purple'],
  ['ink', 'purpleDark'], ['ink', 'warnBg'], ['ink', 'dangerBg'], ['warnInk', 'warnBg'], ['dangerInk', 'dangerBg'], ['okInk', 'okBg'],
  ['bg', 'teal'], ['bg', 'orange'], ['bg', 'pink'], ['bg', 'purple'],
]
const check = (name, colors) => {
  for (const [a, b] of PAIRS) {
    const r = contrast(colors[a], colors[b])
    assert.ok(r >= 4.5, `${name}: ${a} ${colors[a]} on ${b} ${colors[b]} is ${r.toFixed(2)}`)
  }
}

test('every theme keeps text readable (4.5:1)', () => {
  for (const t of Object.values(THEMES)) check(t.id, t.colors)
})
test('custom themes are corrected until they are readable', () => {
  check('custom light', themeColors({ id: 'custom', custom: { accent: '#ffd23f', bg: '#ffffff', panel: '#f4f1ff', ink: '#9a97b8' } }).colors)
  check('custom dark', themeColors({ id: 'custom', custom: { accent: '#26264a', bg: '#0f380f', panel: '#26264a', ink: '#5c5a7a' } }).colors)
})
test('the old green theme keeps its id', () => assert.equal(THEMES.gameboy.label, 'Pocket green'))
