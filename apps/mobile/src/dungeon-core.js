// The Dungeon look's words and rewards, as pure functions (no app imports).
// Levels are floors, and every level-up, quest and badge comes with a loot
// box from a tired announcer. All names and jokes here are our own. Warnings,
// errors, passwords and permissions never go through this file.

/** What each floor adds to the hall. Pictures: scripts/pixel-art/dungeon.py. */
export const DUNGEON_ITEMS = [
  { id: 'mushrooms', level: 2, name: 'Glowing mushrooms', note: 'Do not lick. A sign used to say so. Someone licked the sign.' },
  { id: 'visitor', level: 3, name: 'Previous visitor', note: 'Accepted all cookies.' },
  { id: 'mimic', level: 5, name: 'Suspicious chest', note: "It has teeth. We're sure that's decorative." },
  { id: 'banner', level: 7, name: 'Your banner', note: 'Fear it. Or admire the stitching.' },
  { id: 'cauldron', level: 10, name: 'Soup of the day', note: 'The day was in March.' },
  { id: 'slime', level: 13, name: 'Unpaid intern', note: 'Very keen. Slightly acidic.' },
  { id: 'crystals', level: 16, name: 'Humming crystals', note: 'They only know one song.' },
  { id: 'gold', level: 20, name: 'Pile of gold', note: 'Legal tender nowhere.' },
  { id: 'sword', level: 25, name: 'Sword in a stone', note: 'Tug if you like. It enjoys the attention.' },
  { id: 'egg', level: 30, name: 'Egg of something', note: "It's warm, it's ticking, and it's yours now." },
  { id: 'shelf', badges: true, name: 'Trophy shelf', note: 'Proof that you did things.' },
]
export const TOP_FLOOR = 30

export const isOwned = (item, level, badges = 0) => (item.badges ? badges > 0 : level >= item.level)
export const dungeonItemsFor = ({ level = 1, badges = 0, hidden = {} } = {}) => DUNGEON_ITEMS.filter((i) => isOwned(i, level, badges) && !hidden[i.id])
export const nextDungeonItem = (level) => DUNGEON_ITEMS.find((i) => i.level > level) || null

const FLOORS = [
  'The stairs went down, and so did you. Bold.',
  'Another floor. The rent is the same.',
  'The dungeon has noticed you. It is filling in a form about it.',
  'New floor, same browser. The crowd is politely awake.',
  'You found the stairs. They were signposted, but still.',
  'The monsters here have better furniture.',
  'Congratulations. Deeper is the wrong direction, by the way.',
  'The audience has doubled. Hello to both of them.',
]
const BADGE_LINES = {
  trackers100: '100 trackers squashed. They had families. Data-harvesting families.',
  trackers1000: '1,000 trackers squashed. The advertisers have asked for a meeting.',
  trackers10000: '10,000 trackers squashed. There is a support group now, and you are the topic.',
  streak7: 'Seven days in a row. Outside has asked after you.',
  streak30: 'Thirty days in a row. The dungeon has started charging you council tax.',
  tabsCleaned10: 'You closed ten tabs you were definitely going to read.',
  tabsCleaned100: 'One hundred tabs closed. Somewhere, a memory chip is weeping with joy.',
  articles10: 'Ten whole articles, all the way to the end. Scientists want to study you.',
  firstSync: 'Two devices now know what you are up to. In code, at least.',
}
const QUEST_LINES = {
  read3: 'Three articles read. Words, in order, on purpose.',
  block1000: 'A thousand ads blocked. You will never know which mattress to buy.',
  streak5: 'Five days this week. The torches are lit just for you.',
  bookmark5: 'Five bookmarks. You will visit one of them again. Maybe.',
  clean10: 'Ten tabs swept up. The janitor slime feels threatened.',
  summarize3: 'Bitter read three pages so you did not have to. Teamwork, technically.',
  pin2: 'Two tabs pinned. They did not struggle.',
}
/** What's in a box when the floor adds nothing to the hall. Only for fun. */
export const JUNK = [
  'One left sock, enchanted. It is always damp.',
  'A key. It opens a different dungeon.',
  'A coupon for 10% off a sword. Expired.',
  'Half a map. The other half says "here".',
  'A potion of mild optimism.',
  'A ring of invisibility. It was in here a second ago.',
  'Dungeon loyalty card. Nine more floors for a free soup.',
  'A jar of torchlight. Do not open. Do not not open.',
  'A tiny crown for a much smaller king.',
  'Boots of slightly faster scrolling. Placebo.',
]

function hash(text) {
  let h = 2166136261
  for (const ch of String(text)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0
  return h
}
const pick = (list, key) => list[hash(key) % list.length]

/**
 * The announcements for one XP event ({ levelUp, level, newBadges, quest }),
 * as [{ id, tier, title, text, loot, item }]. The same event always gives the same box.
 */
export function announcements({ levelUp, level, newBadges = [], quest } = {}) {
  const out = []
  if (quest) out.push({ id: `quest-${quest.id}`, tier: 'bronze', title: 'Quest complete', text: QUEST_LINES[quest.id] || 'You did the thing. The thing is done.', loot: `${quest.xp} XP. ${pick(JUNK, quest.id + level)}` })
  for (const b of newBadges) out.push({ id: `badge-${b.id}`, tier: b.at >= 1000 || b.id === 'streak30' ? 'gold' : 'silver', title: b.label, text: BADGE_LINES[b.id] || b.note, loot: `A new badge. ${pick(JUNK, b.id)}` })
  if (levelUp) {
    const item = DUNGEON_ITEMS.find((i) => i.level === level) || null
    out.push({ id: `floor-${level}`, tier: level % 10 === 0 ? 'neon' : item ? 'gold' : 'bronze', title: `Floor ${level}`, text: FLOORS[level % FLOORS.length], loot: item ? `For your dungeon: ${item.name}. ${item.note}` : pick(JUNK, `floor${level}`), item: item?.id })
  }
  return out
}
