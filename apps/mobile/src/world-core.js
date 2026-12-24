// The rules of Bitter's world, as pure functions (no app imports) so plain
// node can test them: what each level unlocks and where it stands, which
// season it is, and the made-up weather. Weather is imagined: it comes from
// the date alone, never from where you are and never from the internet.

import { BADGES } from './xp-core.js'
import { DUNGEON_ITEMS } from './dungeon-core.js'

/** Level 30 finishes the world. */
export const TOP_LEVEL = 30

/**
 * Everything you can unlock. stages: [[level, cell]], where a later stage takes
 * the place of an earlier one. at: [middle x, foot y] in art pixels of the
 * 208x186 scene, one entry for each copy. Things are drawn in this order, far
 * to near. Nothing may cover the globe, Bitter or the search box (see the test).
 */
export const ITEMS = [
  // Sky
  { id: 'planet', name: 'Little planet', stages: [[29, 'planet']], at: [[23, 29]] },
  { id: 'balloon', name: 'Hot air balloon', stages: [[16, 'balloon']], at: [[24, 62]], move: 'float' },
  { id: 'airship', name: 'Airship', stages: [[28, 'airship']], at: [[180, 40]], move: 'float' },
  // Across the lake
  { id: 'castle', name: 'Mountain castle', stages: [[30, 'castle']], at: [[58, 119]] },
  { id: 'lighthouse', name: 'Lighthouse', stages: [[25, 'lighthouse']], at: [[75, 129]] },
  { id: 'farcabin', name: 'Second cabin', stages: [[18, 'farcabin']], at: [[127, 126]] },
  // On the water
  { id: 'ducks', name: 'Duck family', stages: [[14, 'ducks']], at: [[126, 136]] },
  { id: 'boat', name: 'Sailboat', stages: [[9, 'boat']], at: [[64, 139]], move: 'bob' },
  // Around the cabin
  { id: 'windmill', name: 'Windmill', stages: [[20, 'windmill']], at: [[186, 139]], move: 'spin' },
  { id: 'flags', name: 'Badge flags', badges: true, stages: [[1, 'pole']], at: [[31, 137]] },
  { id: 'lights', name: 'Cabin lights', stages: [[26, 'lights']], at: [[158, 134]] },
  { id: 'fence', name: 'Fence', stages: [[6, 'fence']], at: [[186, 146]] },
  { id: 'birch', name: 'Birch tree', stages: [[2, 'birch1'], [7, 'birch2'], [13, 'birch3']], at: [[44, 141]] },
  { id: 'dock', name: 'Dock', stages: [[5, 'dock']], at: [[126, 148]] },
  { id: 'path', name: 'Stepping stones', stages: [[4, 'path']], at: [[157, 158]] },
  { id: 'tent', name: 'Tent', stages: [[12, 'tent']], at: [[27, 150]] },
  { id: 'mailbox', name: 'Mailbox', stages: [[8, 'mailbox']], at: [[147, 160]] },
  { id: 'telescope', name: 'Telescope', stages: [[22, 'telescope']], at: [[63, 155]] },
  // Close by
  { id: 'garden', name: 'Vegetable garden', stages: [[15, 'garden']], at: [[173, 158]] },
  { id: 'well', name: 'Wishing well', stages: [[21, 'well']], at: [[187, 162]] },
  { id: 'lantern', name: 'Lanterns', stages: [[10, 'lantern']], at: [[39, 160], [135, 162]] },
  { id: 'campfire', name: 'Campfire', stages: [[11, 'campfire']], at: [[49, 162]] },
  { id: 'deer', name: 'Deer', stages: [[24, 'deer']], at: [[23, 163]] },
  { id: 'flowers', name: 'Wildflowers', stages: [[3, 'flowers']], at: [[72, 163], [158, 163]] },
  { id: 'bench', name: 'Bench', stages: [[17, 'bench']], at: [[74, 159]] },
  { id: 'rabbits', name: 'Rabbits', stages: [[19, 'rabbits']], at: [[88, 163]] },
  { id: 'chest', name: 'Treasure chest', stages: [[27, 'chest']], at: [[103, 163]] },
  { id: 'bridge', name: 'Stream and bridge', stages: [[23, 'bridge']], at: [[121, 163]] },
]

const STAGE_NAMES = { birch1: 'Birch sapling', birch2: 'Young birch', birch3: 'Tall birch' }

/** What each level adds, in order: [{ level, id, cell, name }]. */
export const UNLOCKS = ITEMS.filter((i) => !i.badges)
  .flatMap((i) => i.stages.map(([level, cell]) => ({ level, id: i.id, cell, name: STAGE_NAMES[cell] || i.name })))
  .sort((a, b) => a.level - b.level)

/** What reaching exactly this level unlocks, or null. */
export const unlockAt = (level) => UNLOCKS.find((u) => u.level === level) || null
/** The next thing to look forward to, or null when the world is finished. */
export const nextUnlock = (level) => UNLOCKS.find((u) => u.level > level) || null
/** Everything earned so far. */
export const unlockedAt = (level) => UNLOCKS.filter((u) => u.level <= level)

const stageAt = (item, level) => item.stages.filter(([l]) => l <= level).pop()?.[1] || null

/** How many of the known badges someone has. */
export const badgeCount = (xp) => BADGES.filter((b) => xp?.badges?.[b.id]).length

/** Is it theirs yet? Flags come with the first badge, everything else with a level. */
export const isUnlocked = (item, level, badges = 0) => (item.badges ? badges > 0 : !!stageAt(item, level))

/** The things to draw: [{ id, cell, at, move, badges }], far to near. */
export function itemsFor({ level = 1, badges = 0, hidden = {} } = {}) {
  return ITEMS.filter((i) => isUnlocked(i, level, badges) && !hidden?.[i.id]).map((i) => ({ id: i.id, cell: stageAt(i, level) || i.stages[0][1], at: i.at, move: i.move, badges: i.badges ? badges : undefined }))
}

// ---------- settings ----------

const bool = (v, d) => (typeof v === 'boolean' ? v : d)

/** The saved choices with anything missing or odd filled in (older versions saved none). */
export function worldSettings(saved) {
  const s = saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {}
  const hidden = {}
  if (s.hidden && typeof s.hidden === 'object') for (const i of [...ITEMS, ...DUNGEON_ITEMS]) if (s.hidden[i.id] === true) hidden[i.id] = true
  return { seasons: bool(s.seasons, true), weather: bool(s.weather, true), south: bool(s.south, false), hidden }
}

// ---------- time, season, weather ----------

/** dawn 5-8, day 8-17, dusk 17-20, night otherwise. */
export const timeOfDay = (hour = new Date().getHours()) => (hour >= 5 && hour < 8 ? 'dawn' : hour >= 8 && hour < 17 ? 'day' : hour >= 17 && hour < 20 ? 'dusk' : 'night')

const SEASONS = ['winter', 'spring', 'summer', 'autumn']

/** The season on a date: winter starts in December, or in June in the south. */
export function seasonOf(date = new Date(), south = false) {
  const n = Math.floor(((date.getMonth() + 1) % 12) / 3)
  return SEASONS[(n + (south ? 2 : 0)) % 4]
}

// A steady number from 0 to 1 for some text (FNV-1a with a final mix).
function chance(text) {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619)
  h = Math.imul(h ^ (h >>> 15), 2246822507)
  h = Math.imul(h ^ (h >>> 13), 3266489909)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

// Out of 100 days; the rest are clear.
const ODDS = {
  winter: { snow: 38, fog: 8, wind: 6 },
  spring: { rain: 24, fog: 8, wind: 20 },
  summer: { rain: 12, fog: 4, wind: 12 },
  autumn: { rain: 24, fog: 14, wind: 26 },
}
const AURORA = { winter: 0.34, spring: 0.16, summer: 0.06, autumn: 0.24 }
const FIREFLIES = { winter: 0, spring: 0.25, summer: 0.6, autumn: 0.08 }

/** The weather now: clear, rain, snow, fog, wind, fireflies or aurora. The same date always gives the same weather. */
export function weatherOf(date = new Date(), season = seasonOf(date)) {
  const time = timeOfDay(date.getHours())
  // The hours after midnight still belong to the evening before.
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate() - (time === 'night' && date.getHours() < 5 ? 1 : 0))
  const day = `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`
  let kind = 'clear'
  let roll = chance(`${day} weather`) * 100
  for (const [k, n] of Object.entries(ODDS[season])) {
    if (roll < n) {
      kind = k
      break
    }
    roll -= n
  }
  // It rarely lasts all day.
  if (kind !== 'clear' && chance(`${day} ${time} break`) < 0.3) kind = 'clear'
  if (kind !== 'clear') return kind
  if (time === 'night' && chance(`${day} lights`) < AURORA[season]) return 'aurora'
  if ((time === 'night' || time === 'dusk') && chance(`${day} fireflies`) < FIREFLIES[season]) return 'fireflies'
  return 'clear'
}

const WEATHER_WORDS = { clear: 'Clear', rain: 'Light rain', snow: 'Light snow', fog: 'Fog', wind: 'Windy', fireflies: 'Fireflies', aurora: 'Northern lights' }
export const weatherName = (w) => WEATHER_WORDS[w] || WEATHER_WORDS.clear

/**
 * What the scene draws: { season, weather, items }. Private tabs (calm) get
 * the lake as it was on day one: no weather and nothing that shows a level.
 */
export function worldFor({ level = 1, badges = 0, settings, date = new Date(), calm = false } = {}) {
  const s = worldSettings(settings)
  const season = s.seasons ? seasonOf(date, s.south) : 'summer'
  return { season, weather: s.weather && !calm ? weatherOf(date, season) : 'clear', items: calm ? [] : itemsFor({ level, badges, hidden: s.hidden }) }
}
