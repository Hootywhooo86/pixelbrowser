// Run: node --test apps/mobile/test/world.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { ITEMS, TOP_LEVEL, UNLOCKS, badgeCount, isUnlocked, itemsFor, nextUnlock, seasonOf, timeOfDay, unlockAt, unlockedAt, weatherOf, worldFor, worldSettings } from '../src/world-core.js'
import { CELLS } from '../src/pixel/world-cells.js'
import { resetPhone, start } from './helpers/app.mjs'

const ids = (items) => items.map((i) => i.id)
const HOURS = { dawn: 6, day: 12, dusk: 18, night: 22 }
const days = (year) => Array.from({ length: 365 }, (_, i) => new Date(year, 0, 1 + i))

test('every level from 2 to 30 adds or changes exactly one thing', () => {
  assert.deepEqual(UNLOCKS.map((u) => u.level), Array.from({ length: TOP_LEVEL - 1 }, (_, i) => i + 2))
  let before = JSON.stringify(itemsFor({ level: 1 }))
  assert.equal(before, '[]')
  for (let level = 2; level <= TOP_LEVEL; level++) {
    const now = JSON.stringify(itemsFor({ level }))
    assert.notEqual(now, before, `level ${level}`)
    assert.ok(unlockAt(level).name)
    before = now
  }
})

test('someone already at a high level has everything they earned', () => {
  for (const level of [30, 31, 80]) assert.deepEqual(ids(itemsFor({ level })), ids(ITEMS.filter((i) => !i.badges)))
  assert.equal(unlockedAt(15).length, 14)
  assert.equal(nextUnlock(1).id, 'birch')
  assert.equal(nextUnlock(29).id, 'castle')
  assert.equal(nextUnlock(30), null)
})

test('the birch grows and is never there twice', () => {
  const tree = (level) => itemsFor({ level }).filter((i) => i.id === 'birch').map((i) => i.cell)
  assert.deepEqual([1, 2, 6, 7, 12, 13, 30].map((l) => tree(l)[0]), [undefined, 'birch1', 'birch1', 'birch2', 'birch2', 'birch3', 'birch3'])
  assert.equal(tree(30).length, 1)
})

test('flags come from badges, not levels', () => {
  assert.equal(badgeCount({ badges: { trackers100: 'x', streak7: 'x', somethingOld: 'x' } }), 2)
  assert.equal(badgeCount(undefined), 0)
  assert.ok(!ids(itemsFor({ level: 30 })).includes('flags'))
  assert.equal(itemsFor({ level: 1, badges: 3 })[0].badges, 3)
})

test('hidden things stay away and come back', () => {
  assert.ok(!ids(itemsFor({ level: 30, hidden: { tent: true } })).includes('tent'))
  assert.ok(isUnlocked(ITEMS.find((i) => i.id === 'tent'), 30))
})

test('everything has a picture and stands clear of the globe, Bitter and the search box', () => {
  // The globe with its ring, 2 pixels of bobbing included, as rows of the scene.
  const globe = (x, y) => [0, 1, 2].some((b) => Math.hypot(x - 104, y - b - 60) < 47) || (y >= 48 && y <= 78 && x >= 45 && x <= 163)
  const bitter = (x, y) => x >= 82 && x < 111 && y >= 120 && y < 152
  for (const item of ITEMS) {
    for (const [, cell] of item.stages) {
      assert.ok(CELLS[cell], cell)
      const [, , w, h] = CELLS[cell]
      for (const [mx, foot] of item.at) {
        const left = Math.round(mx - w / 2)
        assert.ok(left >= 0 && left + w <= 208 && foot - h >= 0, `${item.id} is outside the picture`)
        assert.ok(foot <= 163, `${item.id} is under the search box`)
        for (let y = foot - h - (item.move === 'float' ? 2 : 0); y < foot; y++)
          for (let x = left; x < left + w; x++) {
            assert.ok(!globe(x, y), `${item.id} covers the globe at ${x},${y}`)
            assert.ok(!bitter(x, y), `${item.id} covers Bitter at ${x},${y}`)
          }
      }
    }
  }
})

test('seasons follow the date, half a year apart in the south', () => {
  const on = (m, d = 15) => new Date(2026, m - 1, d)
  assert.deepEqual([12, 1, 2, 3, 5, 6, 8, 9, 11].map((m) => seasonOf(on(m))), ['winter', 'winter', 'winter', 'spring', 'spring', 'summer', 'summer', 'autumn', 'autumn'])
  assert.deepEqual([12, 3, 6, 9].map((m) => seasonOf(on(m), true)), ['summer', 'autumn', 'winter', 'spring'])
  assert.equal(seasonOf(on(2, 28)), 'winter')
  assert.equal(seasonOf(on(3, 1)), 'spring')
})

test('weather is the same every time for the same date, and suits the season', () => {
  const seen = {}
  for (const day of days(2027))
    for (const hour of Object.values(HOURS)) {
      const d = new Date(day.getFullYear(), day.getMonth(), day.getDate(), hour)
      const w = weatherOf(d)
      assert.equal(weatherOf(new Date(d)), w)
      const season = seasonOf(d)
      ;(seen[season] ||= {})[w] = (seen[season][w] || 0) + 1
      if (w === 'snow') assert.equal(season, 'winter')
      if (w === 'rain') assert.notEqual(season, 'winter')
      if (w === 'aurora') assert.equal(timeOfDay(hour), 'night')
      if (w === 'fireflies') assert.ok(['dusk', 'night'].includes(timeOfDay(hour)))
    }
  assert.deepEqual([...new Set(Object.values(seen).flatMap(Object.keys))].sort(), ['aurora', 'clear', 'fireflies', 'fog', 'rain', 'snow', 'wind'])
  for (const s of Object.values(seen)) assert.ok(s.clear > 90, JSON.stringify(seen)) // mostly nice
})

test('one night has one kind of weather, before and after midnight', () => {
  for (const day of days(2026)) {
    const at = (h, add = 0) => weatherOf(new Date(2026, day.getMonth(), day.getDate() + add, h), 'winter')
    assert.equal(at(21), at(23))
    assert.equal(at(23), at(2, 1))
  }
})

test('choices: older saved data gets the defaults, odd data is ignored', () => {
  const defaults = { seasons: true, weather: true, south: false, hidden: {} }
  for (const old of [undefined, null, 'x', [], {}, { weather: 'no', hidden: 7 }, { hidden: { tent: 'yes', nothing: true } }]) assert.deepEqual(worldSettings(old), defaults)
  assert.deepEqual(worldSettings({ weather: false, south: true, hidden: { tent: true, old: true } }), { seasons: true, weather: false, south: true, hidden: { tent: true } })
})

test('switches: no weather, no seasons, south', () => {
  const date = new Date(2026, 0, 10, 12)
  for (const d of days(2026)) assert.equal(worldFor({ date: d, settings: { weather: false } }).weather, 'clear')
  assert.equal(worldFor({ date }).season, 'winter')
  assert.equal(worldFor({ date, settings: { south: true } }).season, 'summer')
  assert.equal(worldFor({ date: new Date(2026, 3, 1), settings: { seasons: false } }).season, 'summer')
})

test('private tabs show nothing that gives away a level', () => {
  for (const d of days(2026)) assert.deepEqual(worldFor({ level: 30, badges: 9, date: d, calm: true }), { season: seasonOf(d), weather: 'clear', items: [] })
})

test('the world saved by an older version opens, and level-ups say what is new', async () => {
  resetPhone()
  const { store, xp } = await start('store', 'xp')
  await store.loadStore()
  assert.equal(store.getState().world, undefined)
  assert.equal(worldFor({ level: 1, settings: store.getState().world }).items.length, 0)
  store.update((s) => (s.world = { ...worldSettings(s.world), south: true }))
  await store.flushStore()
  const again = await start('store')
  await again.store.loadStore()
  assert.equal(worldSettings(again.store.getState().world).south, true)
  const events = []
  xp.onXpEvent((e) => events.push(e))
  xp.grantXp(50)
  assert.deepEqual([events[0].level, events[0].unlocked.id], [2, 'birch'])
})

test('the pictures stay under 1 MB and nothing here uses the network or location', () => {
  const dir = new URL('../assets/pixel/world/', import.meta.url)
  const size = readdirSync(dir).reduce((n, f) => n + statSync(new URL(f, dir)).size, 0)
  assert.ok(size < 1e6, `${size} bytes`)
  for (const f of ['world-core.js', 'MyWorldScreen.js', 'pixel/useWorld.js', 'pixel/WorldParts.js', 'pixel/loops.js', 'pixel/Scene.js']) {
    const code = readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8')
    assert.doesNotMatch(code, /fetch\(|XMLHttpRequest|https?:|expo-location|geolocation/, f)
  }
})
