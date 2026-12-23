// Bitter routines on the phone: saved jobs you run with one tap, in agent
// mode, in a tab you can see. What a routine may do is decided in
// @pixelbrowser/ai-core (routinePolicy) and enforced by the agent loop; this
// file stores routines and starts them. There are no timers here on purpose:
// a routine only ever runs because you tapped it.
//
// state.routines = [{ id, name, icon, instructions, startUrl, questions, createdAt, updatedAt, lastRunAt }]
// Kept on this phone. Nothing on a web page can reach these functions: the
// agent has no tool that lists, changes or starts routines.

import { AppState } from 'react-native'
import * as Crypto from 'expo-crypto'
import { ROUTINE_LIMITS, makeRoutine, routinePolicy, routineProblem, routinePrompt, agentRuns, draftFromRun } from '@pixelbrowser/ai-core'
import { getState, update, useStore } from './store'
const isKidsMode = () => !!getState()?.kids?.on // not from ./kids: that's a screen, and ai.js needs this file without one

const NONE = [] // one array, or useStore would see a change every time
const list = (s) => s?.routines || NONE
export const useRoutines = () => useStore(list)
export const getRoutine = (id) => list(getState()).find((r) => r.id === id)

/** Save a new or changed routine. Returns { ok, routine } or { ok: false, error }. */
export function saveRoutine(draft) {
  const old = draft.id ? getRoutine(draft.id) : null
  if (!old && list(getState()).length >= ROUTINE_LIMITS.routines) return { ok: false, error: `You can keep ${ROUTINE_LIMITS.routines} routines. Delete one first.` }
  const made = makeRoutine({ ...draft, id: old?.id || Crypto.randomUUID(), createdAt: old?.createdAt })
  if (!made.ok) return made
  const routine = { ...made.routine, lastRunAt: old?.lastRunAt || 0 }
  update((s) => (s.routines = old ? list(s).map((r) => (r.id === old.id ? routine : r)) : [routine, ...list(s)]))
  return { ok: true, routine }
}

export const removeRoutine = (id) => update((s) => (s.routines = list(s).filter((r) => r.id !== id)))

/** Recent agent runs that could become a routine, newest first. */
export const recentRuns = () => agentRuns(getState()?.agentLog || []).slice(0, 5)

/** The run Bitter started at or after `since`, if it did anything on a page. */
export const runSince = (since) => recentRuns().find((r) => Number(r.runId) >= since)?.runId || null

/** A draft to review from one agent run. `request` is what the user typed to start it. */
export function draftFromRunId(runId, request = '') {
  const run = recentRuns().find((r) => r.runId === runId)
  return run ? draftFromRun({ entries: run.entries, request }) : null
}

/** Why this routine can't run now, as text for the user, or null. */
export function whyNot(routine, browser) {
  const tab = browser?.tabs().find((t) => t.id === browser.activeId())
  return routineProblem({ aiEnabled: !!getState()?.aiEnabled, kidsMode: isKidsMode(), privateTab: !!tab?.private, routine })
}

// One tap, one run. The panel may see the same request twice (it is rebuilt
// when a tablet turns or the panel reopens), so each tap's ticket works once.
const tickets = new Set()

/** What to hand to the Bitter panel (setAiRequest) when a routine is tapped. */
export function routineRequest(routine, answers = []) {
  const ticket = Crypto.randomUUID()
  tickets.clear()
  tickets.add(ticket)
  update((s) => (s.routines = list(s).map((r) => (r.id === routine.id ? { ...r, lastRunAt: Date.now() } : r))))
  return { input: routinePrompt(routine, answers), mode: 'agent', includePage: false, routine: { id: routine.id, name: routine.name, ticket }, nonce: Date.now() }
}

/**
 * For ask() in ai.js: the runAssistant options that make a run a routine run.
 * Throws the reason when it isn't allowed. Reads the saved routine again, so
 * only what the user saved counts. Returns null when this tap already ran.
 */
export function routineRunOptions(routine, browser) {
  if (!tickets.delete(routine?.ticket)) return null
  const saved = getRoutine(routine?.id)
  if (!saved) throw new Error('That routine was deleted.')
  const problem = whyNot(saved, browser)
  if (problem) throw new Error(problem)
  return {
    mode: 'agent',
    policy: routinePolicy(saved, { visible: () => AppState.currentState === 'active' && !!getState().aiEnabled && !isKidsMode() }),
    history: [],
    memory: undefined,
    includePage: false,
    search: false,
    video: false,
    tabIds: undefined,
    documents: undefined,
  }
}
