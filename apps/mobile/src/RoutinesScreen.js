// Routines: saved jobs for Bitter. Tap Run and it works in a tab you can
// see. It stops and asks before anything that pays, sends, deletes or shares
// your details, every time.

import { useEffect, useState } from 'react'
import { View, Text, Pressable, StyleSheet, Alert } from 'react-native'
import { ROUTINE_ICONS, ROUTINE_LIMITS, draftFromRun } from '@pixelbrowser/ai-core'
import ScreenFrame, { Note, Label, f } from './ScreenFrame'
import { PButton, Field } from './ui'
import PixelIcon from './PixelIcon'
import { C } from './theme'
import { useRoutines, saveRoutine, removeRoutine, recentRuns, whyNot, routineRequest } from './routines'

const BLANK = { name: '', icon: 'bitter', instructions: '', startUrl: '', questions: [] }
const hostOf = (url) => {
  try {
    return new URL(url).host
  } catch {
    return ''
  }
}
const labels = (qs) => (qs || []).map((q) => (typeof q === 'string' ? q : q.label))

/**
 * onRun(request) gets what to pass to setAiRequest, after which the app
 * should close this screen and open the Bitter panel.
 * draft: a draft from "Save as routine", shown for review. Never saved by itself.
 */
export default function RoutinesScreen({ visible, onClose, browser, onRun, draft }) {
  const routines = useRoutines()
  const [edit, setEdit] = useState(null) // draft being written
  const [asking, setAsking] = useState(null) // { routine, answers }
  const [error, setError] = useState('')

  const start = (d) => {
    setError('')
    setAsking(null)
    setEdit(d ? { ...BLANK, ...d, questions: labels(d.questions) } : null)
  }
  useEffect(() => {
    if (visible) start(draft || null)
  }, [visible, draft])
  if (!visible) return null

  const run = (routine, answers = []) => {
    const problem = whyNot(routine, browser)
    if (problem) return setError(problem)
    setError('')
    setAsking(null)
    onRun(routineRequest(routine, answers))
  }
  const tapRun = (routine) => {
    const problem = whyNot(routine, browser)
    if (problem) return setError(problem)
    if (!routine.questions.length) return run(routine)
    setError('')
    setAsking({ routine, answers: routine.questions.map(() => '') })
  }
  const save = () => {
    const res = saveRoutine({ ...edit, questions: edit.questions.filter((q) => q.trim()) })
    if (!res.ok) return setError(res.error)
    start(null)
  }
  const remove = (r) =>
    Alert.alert('Delete routine?', r.name, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => (removeRoutine(r.id), start(null)) },
    ])

  const back = edit || asking ? () => start(null) : onClose
  const problem = !!error && <Text style={st.error} accessibilityLiveRegion="polite">{error}</Text>

  return (
    <ScreenFrame visible={visible} onClose={back} title={edit ? (edit.id ? 'Edit routine' : 'New routine') : asking ? 'Before it starts' : 'Routines'} icon="routines">
        {edit ? (
          <Editor edit={edit} setEdit={setEdit} problem={problem} onSave={save} onCancel={() => start(null)} onDelete={edit.id ? () => remove(edit) : null} />
        ) : asking ? (
          <>
            <Text style={f.rowTitle}>{asking.routine.name}</Text>
            {asking.routine.questions.map((q, i) => (
              <View key={q.label} style={{ gap: 6 }}>
                <Text style={st.label}>{q.label}</Text>
                <Field
                  value={asking.answers[i]}
                  onChangeText={(t) => setAsking({ ...asking, answers: asking.answers.map((a, n) => (n === i ? t : a)) })}
                  maxLength={ROUTINE_LIMITS.answer}
                  accessibilityLabel={q.label}
                />
              </View>
            ))}
            <Note>Your answers go to your AI provider for this run only and aren't saved with the routine. Don't type passwords, codes or card numbers.</Note>
            {problem}
            <View style={f.actions}>
              <PButton hot label="Run" disabled={asking.answers.some((a) => !a.trim())} onPress={() => run(asking.routine, asking.answers)} style={st.tall} />
              <PButton label="Cancel" onPress={() => start(null)} style={st.tall} />
            </View>
          </>
        ) : (
          <>
            <Note>Jobs Bitter can repeat for you with one tap. It works in a tab you can see, and always stops to ask before paying, sending, deleting, changing an account or handing over your details.</Note>
            {problem}
            <PButton hot icon="plus" label="New routine" onPress={() => start(BLANK)} style={[st.tall, { alignSelf: 'flex-start' }]} />
            {routines.map((r) => (
              <View key={r.id} style={st.card}>
                <View style={st.head}>
                  <PixelIcon name={r.icon} size={20} color={C.orange} />
                  <View style={st.grow}>
                    <Text style={f.rowTitle} numberOfLines={2}>{r.name}</Text>
                    <Text style={f.rowSub} numberOfLines={1}>{[hostOf(r.startUrl) || 'The page you have open', r.lastRunAt && `last run ${new Date(r.lastRunAt).toLocaleDateString()}`].filter(Boolean).join(' · ')}</Text>
                  </View>
                </View>
                <View style={f.actions}>
                  <PButton hot label="Run" onPress={() => tapRun(r)} style={st.tall} accessibilityLabel={`Run ${r.name}`} />
                  <PButton label="Edit" onPress={() => start(r)} style={st.tall} accessibilityLabel={`Edit ${r.name}`} />
                </View>
              </View>
            ))}
            <RecentRuns onPick={(entries) => start(draftFromRun({ entries }))} />
          </>
        )}
    </ScreenFrame>
  )
}

function RecentRuns({ onPick }) {
  const runs = recentRuns()
  if (!runs.length) return null
  return (
    <>
      <Label>From something Bitter did</Label>
      {runs.map((r) => (
        <Pressable key={r.runId} onPress={() => onPick(r.entries)} style={({ pressed }) => [f.row, pressed && { backgroundColor: C.edge }]} accessibilityRole="button" accessibilityHint="Makes a routine from this run for you to check">
          <View style={st.grow}>
            <Text style={f.rowTitle} numberOfLines={1}>{hostOf(r.entries.find((e) => e.site)?.site) || r.entries.find((e) => e.site)?.site || 'Agent run'}</Text>
            <Text style={f.rowSub} numberOfLines={1}>{new Date(r.at).toLocaleString()} · {r.entries.length} {r.entries.length === 1 ? 'step' : 'steps'}</Text>
          </View>
          <PixelIcon name="plus" size={14} color={C.teal} />
        </Pressable>
      ))}
    </>
  )
}

function Editor({ edit, setEdit, problem, onSave, onCancel, onDelete }) {
  const set = (patch) => setEdit({ ...edit, ...patch })
  return (
    <>
      <Text style={st.label}>Name</Text>
      <Field value={edit.name} onChangeText={(name) => set({ name })} maxLength={ROUTINE_LIMITS.name} placeholder="Check my orders" autoCapitalize="sentences" accessibilityLabel="Name" />
      <Text style={st.label}>Icon</Text>
      <View style={st.icons}>
        {ROUTINE_ICONS.map((name) => (
          <Pressable key={name} onPress={() => set({ icon: name })} style={[st.icon, edit.icon === name && { borderColor: C.teal }]} accessibilityRole="radio" accessibilityState={{ checked: edit.icon === name }} accessibilityLabel={`Icon: ${name}`}>
            <PixelIcon name={name} size={20} color={edit.icon === name ? C.teal : C.muted} />
          </Pressable>
        ))}
      </View>
      <Text style={st.label}>Start address (optional)</Text>
      <Field value={edit.startUrl} onChangeText={(startUrl) => set({ startUrl })} placeholder="shop.example.com/orders" keyboardType="url" accessibilityLabel="Start address" />
      <Note>Opens in a new tab. Leave it empty to use the page you have open. Bitter asks before going on to any other site.</Note>
      <Text style={st.label}>What should Bitter do?</Text>
      <Field value={edit.instructions} onChangeText={(instructions) => set({ instructions })} multiline maxLength={ROUTINE_LIMITS.instructions} placeholder={'1. Open my newest order\n2. Tell me when it arrives'} autoCapitalize="sentences" autoCorrect style={st.steps} accessibilityLabel="What should Bitter do?" />
      <Text style={st.label}>Ask me each time (optional)</Text>
      {edit.questions.map((q, i) => (
        <View key={i} style={st.question}>
          <Field value={q} onChangeText={(t) => set({ questions: edit.questions.map((x, n) => (n === i ? t : x)) })} maxLength={ROUTINE_LIMITS.question} placeholder="Which size?" autoCapitalize="sentences" style={st.grow} accessibilityLabel={`Question ${i + 1}`} />
          <Pressable onPress={() => set({ questions: edit.questions.filter((_, n) => n !== i) })} style={st.x} accessibilityRole="button" accessibilityLabel={`Remove question ${i + 1}`}>
            <PixelIcon name="close" size={14} color={C.muted} />
          </Pressable>
        </View>
      ))}
      {edit.questions.length < ROUTINE_LIMITS.questions && <PButton icon="plus" label="Add question" onPress={() => set({ questions: [...edit.questions, ''] })} style={[st.tall, { alignSelf: 'flex-start' }]} />}
      <Note>Never put passwords, codes or card numbers in a routine. Bitter stops so you can fill those in yourself.</Note>
      {problem}
      <View style={f.actions}>
        <PButton hot label="Save" onPress={onSave} style={st.tall} />
        <PButton label="Cancel" onPress={onCancel} style={st.tall} />
        {onDelete && <PButton label="Delete" onPress={onDelete} style={st.tall} />}
      </View>
    </>
  )
}

const st = StyleSheet.create({
  tall: { minHeight: 51 },
  grow: { flex: 1, minWidth: 0 },
  label: { color: C.ink, fontSize: 14, lineHeight: 20, marginTop: 4 },
  card: { borderWidth: 2, borderColor: C.edge, backgroundColor: C.panel, padding: 10, gap: 10 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  icons: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  icon: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center', borderWidth: 3, borderColor: C.edge, backgroundColor: C.panel },
  steps: { minHeight: 150, textAlignVertical: 'top', paddingTop: 10 },
  question: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  x: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  error: { color: C.pink, fontSize: 14, lineHeight: 20 },
})
