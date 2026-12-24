// Bitter's world for the current moment: the level, the season and today's
// imagined weather, checked again every few minutes while it's on screen.
import { useEffect, useMemo, useState } from 'react'
import { AppState } from 'react-native'
import { useStore, update } from '../store'
import { useSlice } from '../select'
import { isDungeon } from '../theme'
import { dungeonItemsFor } from '../dungeon-core'
import { levelOf } from '../xp-core'
import { badgeCount, timeOfDay, worldFor, worldSettings } from '../world-core'

const thisHour = () => {
  const d = new Date()
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours()).getTime()
}

/** The current hour, checked while `on` and when the app comes back. */
function useHour(on) {
  const [hour, setHour] = useState(thisHour)
  useEffect(() => {
    if (!on) return
    const check = () => setHour(thisHour())
    check()
    const timer = setInterval(check, 5 * 60000)
    const sub = AppState.addEventListener('change', check)
    return () => {
      clearInterval(timer)
      sub?.remove?.()
    }
  }, [on])
  return hour
}

/** -> { time, world, level, badges, settings }. `world` stays the same object until something in it changes. */
export function useWorld({ calm = false, on = true } = {}) {
  const hour = useHour(on)
  const saved = useSlice('world')
  const level = useStore((s) => (calm ? 1 : levelOf(s?.xp?.total)))
  const badges = useStore((s) => (calm ? 0 : badgeCount(s?.xp)))
  const settings = useMemo(() => worldSettings(saved), [saved])
  const world = useMemo(() => ({ ...worldFor({ level, badges, settings, date: new Date(hour), calm }), dungeon: calm || !isDungeon() ? [] : dungeonItemsFor({ level, badges, hidden: settings.hidden }) }), [hour, calm, level, badges, settings])
  return { time: timeOfDay(new Date(hour).getHours()), world, level, badges, settings }
}

/** Change a choice, e.g. setWorld({ weather: false }). Kept on this phone. */
export const setWorld = (patch) => update((s) => (s.world = { ...worldSettings(s.world), ...patch }))

/** Show or hide something you've unlocked. */
export const showItem = (id, show) => {
  update((s) => {
    const w = worldSettings(s.world)
    const hidden = { ...w.hidden, [id]: true }
    if (show) delete hidden[id]
    s.world = { ...w, hidden }
  })
}
