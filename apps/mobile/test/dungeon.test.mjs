// Run: node --test apps/mobile/test/dungeon.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { DUNGEON_ITEMS, JUNK, TOP_FLOOR, announcements, dungeonItemsFor, nextDungeonItem } from '../src/dungeon-core.js'
import { BADGES } from '../src/xp-core.js'
import { QUEST_POOL } from '../src/quests-core.js'
import { ITEMS, worldSettings } from '../src/world-core.js'

const src = (f) => readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8')
const sprites = Object.fromEntries([...src('pixel/dungeon-sprites.js').matchAll(/'dungeon\/([\w-]+)': \[(\d+), (\d+), (-?\d+), (-?\d+)/g)].map((m) => [m[1], m.slice(2).map(Number)]))

test('every floor, quest and badge has its own words and a box with a picture', () => {
  const events = [...BADGES.map((b) => ({ level: 4, newBadges: [b] })), ...QUEST_POOL.map((quest) => ({ level: 4, quest })), ...Array.from({ length: 60 }, (_, i) => ({ levelUp: true, level: i + 2 }))]
  for (const e of events) {
    const [a] = announcements(e)
    assert.ok(a.title && a.text && a.loot, JSON.stringify(e))
    assert.ok(sprites[`box-${a.tier}`] && sprites[`box-${a.tier}-open`], a.tier)
    assert.deepEqual(announcements(e)[0], a, 'the same box every time')
    assert.ok(!/undefined|NaN/.test(a.text + a.loot))
  }
  for (const e of events.slice(0, BADGES.length)) assert.notEqual(announcements(e)[0].text, e.newBadges[0].note)
  assert.equal(announcements({ levelUp: true, level: 5, newBadges: [BADGES[0]], quest: QUEST_POOL[0] }).length, 3)
  assert.deepEqual(announcements({}), [])
  assert.equal(new Set(JUNK).size, JUNK.length)
})

test('floors add things, badges add the shelf, and hidden things stay away', () => {
  assert.deepEqual(dungeonItemsFor({ level: 1 }), [])
  assert.equal(dungeonItemsFor({ level: TOP_FLOOR, badges: 1 }).length, DUNGEON_ITEMS.length)
  assert.ok(!dungeonItemsFor({ level: 30, hidden: { slime: true } }).some((i) => i.id === 'slime'))
  assert.equal(nextDungeonItem(1).id, 'mushrooms')
  assert.equal(nextDungeonItem(TOP_FLOOR), null)
  assert.deepEqual(worldSettings({ hidden: { slime: true, nothing: true } }).hidden, { slime: true })
  assert.deepEqual(DUNGEON_ITEMS.filter((d) => ITEMS.some((i) => i.id === d.id)), [], 'an id of its own: the choices are saved together')
})

test('everything stands inside the picture, clear of Bitter and the search box', () => {
  for (const { id } of DUNGEON_ITEMS) {
    const [w, h, x, y] = sprites[id]
    assert.ok(x >= 0 && y >= 0 && x + w <= 208 && y + h <= 163, `${id} ${sprites[id]}`)
    assert.ok(x + w <= 82 || x >= 111 || y + h <= 120, `${id} covers Bitter`)
  }
  for (const s of ['idle', 'blink', 'talk', 'thinking', 'thinking2', 'happy', 'error', 'sleep']) assert.ok(sprites[`b32-${s}`] && sprites[`b64-${s}`], s)
  for (const m of src('pixel/dungeon-sprites.js').matchAll(/require\('([^']+)'\)/g)) assert.ok(existsSync(new URL(`../src/pixel/${m[1]}`, import.meta.url)), m[1])
})

test('jokes stay out of anything serious', () => {
  for (const f of ['DangerScreen.js', 'SecurityCheckScreen.js', 'passwords.js', 'KidsScreen.js', 'ui2/ErrorPage.js', 'breach.js']) assert.doesNotMatch(src(f), /dungeon-core|isDungeon/, f)
})
