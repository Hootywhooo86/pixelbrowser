// Bitter panel: slides up over the bottom of the page (so you can watch
// the agent work above it), or sits beside the page on tablets (`side`).
// Chat with Ask/Agent modes, tab context, page and video summaries, source
// chips, and AI web apps (ChatGPT, Claude, Gemini…) with your own account.

import { useEffect, useMemo, useRef, useState } from 'react'
import { View, ScrollView, TextInput, Pressable, Text, StyleSheet, KeyboardAvoidingView, Platform } from 'react-native'
import { PageView } from './GeckoWebView'
import { WEB_APPS, EXTRACT_PAGE, isYouTubeWatch } from '@pixelbrowser/ai-core'
import { ask, session, answerConfirm } from './ai'
import { useStore } from './store'
import { runSince, draftFromRunId } from './routines'
import { track } from './quests'
import { IconButton, PButton, PText } from './ui'
import { Chip } from './ScreenFrame'
import PixelFrame, { U } from './pixel/PixelFrame'
import PixelIcon from './PixelIcon'
import Mascot from './Mascot'
import { Markdown } from './markdown'
import { C, px, sys } from './theme'

const TOOL_TEXT = {
  list_tabs: () => 'checking your tabs',
  read_tab: (i) => `reading tab ${i.tab_id ?? ''}`,
  web_search: (i) => `searching: ${i.query}`,
  open_tab: (i) => `opening ${i.url}`,
  remember: (i) => `remembering: ${i.fact}`,
  forget: (i) => `forgetting: ${i.fact}`,
  look: () => 'looking at the page',
  click: (i) => `tapping #${i.ref}`,
  type: (i) => `typing "${String(i.text || '').slice(0, 40)}"`,
  select_option: (i) => `choosing ${i.value}`,
  press_key: (i) => `pressing ${i.key}`,
  scroll: (i) => `scrolling ${i.direction}`,
  navigate: (i) => `going to ${i.url}`,
  go_back: () => 'going back',
  switch_tab: (i) => `switching to tab ${i.tab_id}`,
  wait: () => 'waiting',
}

const SUGGEST = {
  ask: ['Summarize this page in 5 bullet points.', 'What are the key facts on this page?', 'Compare all my open tabs.', 'Explain this page simply.'],
  agent: ['Search this site for pixel art lamps and open the top result.', 'Go through the results and tell me the 3 cheapest.'],
}

export default function AIPanel({ browser, visible, side = false, request, onClose, onOpenSettings, onAgent, onStep, openUrl, onSaveRoutine }) {
  const provider = useStore((s) => s.ai.provider)
  const space = useStore((s) => s.activeSpace)
  const spaceName = useStore((s) => (s.spaces || []).find((x) => x.id === s.activeSpace)?.name)
  const [talking, setTalking] = useState(false)
  const talkTimer = useRef(null)
  const model = useStore((s) => s.ai.providers[s.ai.provider]?.model)
  const [items, setItems] = useState([])
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('')
  const [mode, setMode] = useState('ask')
  const [input, setInput] = useState('')
  const [includePage, setIncludePage] = useState(true)
  const [picked, setPicked] = useState([])
  const [showPicker, setShowPicker] = useState(false)
  const [view, setView] = useState('chat')
  const [app, setApp] = useState(null)
  const [tall, setTall] = useState(false)
  const scroller = useRef(null)
  const appView = useRef(null)
  const appSource = useMemo(() => ({ uri: WEB_APPS[app]?.url }), [app])

  const onEvent = (e) => {
    switch (e.type) {
      case 'user':
        return setItems((x) => [...x, { kind: 'user', text: e.text, mode: e.mode }])
      case 'text':
        clearTimeout(talkTimer.current)
        setTalking(true)
        talkTimer.current = setTimeout(() => setTalking(false), 1600)
        return setItems((x) => [...x, { kind: 'ai', text: e.text, sources: e.sources }])
      case 'tool': {
        const text = (TOOL_TEXT[e.name] || (() => e.name))(e.input || {})
        onStep?.(text)
        return setItems((x) => [...x, { kind: 'tool', text }])
      }
      case 'tool_done':
        return setItems((x) => {
          const copy = [...x]
          for (let i = copy.length - 1; i >= 0; i--) if (copy[i].kind === 'tool' && copy[i].ok === undefined) {
            copy[i] = { ...copy[i], ok: e.ok }
            break
          }
          return copy
        })
      case 'confirm':
        return setItems((x) => [...x, { kind: 'confirm', id: e.id, reason: e.reason, url: e.url, read: e.kind === 'read', budget: e.kind === 'budget' }])
      case 'error':
        return setItems((x) => [...x, { kind: 'error', text: e.message, openSettings: e.openSettings }])
      case 'notice':
        return setItems((x) => [...x, { kind: 'notice', text: e.text }])
      case 'status':
        return setStatus(e.text)
      case 'busy':
        setBusy(e.busy)
        if (!e.busy) setStatus('')
        return
      case 'agent':
        return onAgent?.(e.active)
    }
  }

  const send = (text, extra = {}) => {
    const q = (text ?? input).trim()
    if (!q) return
    setInput('')
    setView('chat')
    const started = Date.now()
    ask({ browser, input: q, mode: extra.mode || mode, tabIds: picked.length ? picked : undefined, includePage, ...extra, onEvent }).then(() => {
      const runId = !extra.routine && (extra.mode || mode) === 'agent' && runSince(started)
      if (runId) setItems((x) => [...x, { kind: 'save-routine', runId, request: q }])
    })
  }

  // Questions typed in the address bar arrive here.
  useEffect(() => {
    if (!request) return
    // "Let Bitter take over" switches to Agent mode and waits for the task.
    if (request.mode === 'agent' && !request.input) return setMode('agent')
    send(request.input, { search: request.search, includePage: request.includePage, video: request.video, documents: request.documents, routine: request.routine, mode: request.mode || 'ask' })
  }, [request?.nonce])

  // Each Space has its own chat.
  useEffect(() => {
    setItems([])
  }, [space])

  useEffect(() => {
    if (items.length) setTimeout(() => scroller.current?.scrollToEnd({ animated: true }), 50)
  }, [items.length])

  const answer = (item, ok) => {
    answerConfirm(item.id, ok)
    setItems((x) => x.map((i) => (i === item ? { ...i, answered: ok ? 'Allowed' : 'Declined' } : i)))
  }

  const sharePage = async () => {
    const page = await browser.run(browser.activeId(), EXTRACT_PAGE).catch(() => null)
    if (!page || !appView.current) return
    const text = `Here is the page I'm looking at.\nTitle: ${page.title}\nURL: ${page.url}\n\n${(page.selection || page.text).slice(0, 8000)}\n\n`
    appView.current.injectJavaScript(`(function(){var t=${JSON.stringify(text)};var el=document.querySelector('textarea,[contenteditable="true"],[contenteditable=""],input[type=text]');if(!el)return;el.focus();if(el.isContentEditable){document.execCommand('insertText',false,t)}else{var p=el.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(p,'value').set.call(el,(el.value||'')+t);el.dispatchEvent(new Event('input',{bubbles:true}))}})();true;`)
  }

  const tabs = browser.tabs().filter((t) => !t.private)
  const active = browser.tabs().find((t) => t.id === browser.activeId())
  const privateTab = !!active?.private
  const onVideo = !!active && isYouTubeWatch(active.url)
  const summarizePage = () => send('Summarize this page in 5 short bullet points, then one line on why it matters.', { mode: 'ask', includePage: true, tabIds: undefined })
  const summarizeVideo = () => send('Summarize this video: the main points in order, then a one-line takeaway.', { mode: 'ask', includePage: false, tabIds: undefined, video: true })
  const selectTab = (id) => {
    if (browser.tabs().some((t) => t.id === id)) browser.selectTab(id)
  }

  const failed = items[items.length - 1]?.kind === 'error'
  const face = privateTab ? 'sleep' : talking ? 'talking' : busy ? 'thinking' : failed ? 'error' : 'idle'
  const agent = mode === 'agent'

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={[side ? st.side : [st.panel, { height: tall || app ? '88%' : '62%' }], !visible && { display: 'none' }]}
    >
      {!side && (
        <Pressable onPress={() => setTall(!tall)} style={st.gripArea} accessibilityRole="button" accessibilityLabel={tall ? 'Make the panel smaller' : 'Make the panel taller'} hitSlop={{ top: 8, bottom: 8 }}>
          <View style={st.grip} />
        </Pressable>
      )}
      {/* header */}
      <View style={[st.head, side && { paddingTop: 8 }]}>
        {app ? (
          <>
            <IconButton icon="back" label="Back to Bitter" onPress={() => setApp(null)} />
            <PText style={st.title} numberOfLines={1}>{WEB_APPS[app]?.label}</PText>
            <PButton small hot icon="share" label="Share page" onPress={sharePage} />
          </>
        ) : (
          <>
            <Mascot state={face} size={32} paused={!visible} style={{ marginHorizontal: 6 }} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <PText style={st.title} numberOfLines={1}>Bitter</PText>
              {!!space && space !== 'personal' && <Text style={st.sub} numberOfLines={1}>{spaceName || space}</Text>}
            </View>
            <PButton small label={view === 'apps' ? 'Chat' : 'Apps'} onPress={() => setView(view === 'apps' ? 'chat' : 'apps')} />
            <PButton small icon="plus" label="New" accessibilityLabel="New chat" onPress={() => { session.newChat(); setItems([]) }} />
          </>
        )}
        <IconButton icon="close" label="Close Bitter" onPress={onClose} />
      </View>

      {app ? (
        <PageView ref={appView} source={appSource} active={visible} style={{ flex: 1, backgroundColor: C.bg }} />
      ) : view === 'apps' ? (
        <ScrollView contentContainerStyle={st.apps}>
          <Text style={st.muted}>Use any AI with your own account. Tap Share page to paste the page into it.</Text>
          <View style={st.grid}>
            {Object.entries(WEB_APPS).map(([id, a]) => (
              <PButton key={id} label={a.label} onPress={() => setApp(id)} style={{ width: '47%', flexGrow: 1 }} />
            ))}
          </View>
        </ScrollView>
      ) : privateTab ? (
        <View style={st.asleep}>
          <Mascot state="sleep" size={128} />
          <PText style={{ fontSize: 26 }}>Bitter is asleep</PText>
          <Text style={[st.muted, { textAlign: 'center' }]}>Bitter is off in private tabs, so nothing you do there leaves this phone.</Text>
        </View>
      ) : (
        <>
          <ScrollView ref={scroller} style={{ flex: 1 }} contentContainerStyle={st.list} keyboardShouldPersistTaps="handled">
            {items.length === 0 && (
              <View style={{ gap: 8 }}>
                <PixelFrame variant="panel" style={st.hello}>
                  <Mascot state="happy" size={64} />
                  <Text style={[st.text, { flex: 1 }]}>Hi! I'm Bitter. I can read this page, compare tabs and search the web. In Agent mode I can tap and type for you.</Text>
                </PixelFrame>
                {SUGGEST[mode].map((q) => (
                  <Pressable key={q} accessibilityRole="button" onPress={() => send(q, q.includes('open tabs') ? { tabIds: tabs.map((t) => t.id) } : {})}>
                    {({ pressed }) => (
                      <PixelFrame variant="button" pressed={pressed} style={st.suggest}>
                        <Text style={[st.text, { flex: 1 }]}>{q}</Text>
                        <PixelIcon name="send" size={24} />
                      </PixelFrame>
                    )}
                  </Pressable>
                ))}
              </View>
            )}
            {items.map((item, i) => (
              <Item key={i} item={item} onAnswer={answer} onLink={openUrl} onTab={selectTab} onOpenSettings={onOpenSettings} onSaveRoutine={(i) => onSaveRoutine?.(draftFromRunId(i.runId, i.request))} />
            ))}
          </ScrollView>
          {!!status && (
            <Text style={st.status} numberOfLines={2} accessibilityLiveRegion="polite">
              {status[0].toUpperCase() + status.slice(1)}
            </Text>
          )}

          {/* composer */}
          <View style={[st.composer, side && { paddingBottom: 10 }]}>
            <ScrollView horizontal style={{ flexGrow: 0 }} contentContainerStyle={st.chips} showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              <Chip label="Summarize page" onPress={() => !busy && (track('summarized'), summarizePage())} />
              {onVideo && <Chip icon="video" label="Summarize video" onPress={() => !busy && (track('summarized'), summarizeVideo())} />}
              {picked.length ? (
                <Chip on label={`${picked.length} tab${picked.length > 1 ? 's' : ''} picked`} accessibilityLabel={`${picked.length} tabs picked. Tap to use only this tab.`} onPress={() => setPicked([])} />
              ) : (
                <Chip on={includePage} icon={includePage ? 'check' : undefined} label={includePage ? `This tab: ${(active?.title || 'New tab').slice(0, 18)}` : 'No page'} onPress={() => setIncludePage(!includePage)} />
              )}
              <Chip icon="tabs" label="Pick tabs" on={showPicker} onPress={() => setShowPicker(!showPicker)} />
            </ScrollView>
            {showPicker && (
              <PixelFrame variant="input" style={st.picker}>
                <ScrollView nestedScrollEnabled keyboardShouldPersistTaps="handled">
                  {tabs.map((t) => {
                    const on = picked.includes(t.id)
                    return (
                      <Pressable key={t.id} onPress={() => setPicked(on ? picked.filter((x) => x !== t.id) : [...picked, t.id])} style={({ pressed }) => [st.pick, pressed && { backgroundColor: C.hover }]} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={t.title}>
                        <View style={{ width: 24, height: 24 }}>{on ? <PixelIcon name="check" size={24} /> : null}</View>
                        <Text style={[st.text, { flex: 1 }]} numberOfLines={1}>{t.title}</Text>
                      </Pressable>
                    )
                  })}
                </ScrollView>
              </PixelFrame>
            )}
            <View style={st.row}>
              {['ask', 'agent'].map((m) => (
                <PButton key={m} small hot={mode === m} tone={mode === m && m === 'agent' ? 'danger' : undefined} label={m === 'agent' ? 'Agent' : 'Ask'} accessibilityLabel={`${m === 'agent' ? 'Agent' : 'Ask'} mode${mode === m ? ', on' : ''}`} onPress={() => setMode(m)} />
              ))}
              <Text style={[st.sub, { flex: 1, textAlign: 'right' }]} numberOfLines={1}>{`${provider} · ${model || 'default'}`}</Text>
            </View>
            <View style={[st.row, { alignItems: 'flex-end' }]}>
              <PixelFrame variant={input ? 'focus' : 'input'} style={{ flex: 1 }}>
                <TextInput
                  style={st.input}
                  value={input}
                  onChangeText={setInput}
                  placeholder={agent ? 'Tell Bitter what to do…' : 'Ask about this page…'}
                  placeholderTextColor={C.muted}
                  accessibilityLabel={agent ? 'Tell Bitter what to do on this page' : 'Ask Bitter'}
                  multiline
                />
              </PixelFrame>
              <PButton hot={!busy} icon={busy ? 'stop' : 'send'} accessibilityLabel={busy ? 'Stop' : 'Send'} onPress={() => (busy ? session.stop() : send())} />
            </View>
          </View>
        </>
      )}
    </KeyboardAvoidingView>
  )
}

/** Source chips under an answer: a link opens in a new tab; "Tab 3" switches to that tab. */
function Sources({ sources, onLink, onTab }) {
  if (!sources?.length) return null
  return (
    <View style={st.sources}>
      <PText style={{ color: C.muted }}>Sources</PText>
      <View style={st.grid}>
        {sources.map((s, i) =>
          s.type === 'tab' ? (
            <Chip key={i} icon="tabs" label={`Tab ${s.tabId}`} onPress={() => onTab(s.tabId)} accessibilityLabel={`Switch to tab ${s.tabId}`} />
          ) : (
            <Chip key={i} label={(s.host || s.title).slice(0, 26)} onPress={() => onLink(s.url)} accessibilityLabel={`Open ${s.title}`} />
          )
        )}
      </View>
    </View>
  )
}

function Item({ item, onAnswer, onLink, onTab, onOpenSettings, onSaveRoutine }) {
  switch (item.kind) {
    case 'save-routine':
      return <PButton icon="plus" label="Save as routine" onPress={() => onSaveRoutine(item)} style={{ alignSelf: 'flex-start' }} />
    case 'user':
      return (
        <PixelFrame variant="primary" style={st.user}>
          {item.mode === 'agent' ? <PText style={{ color: C.onTeal }}>Agent</PText> : null}
          <Text style={[st.text, { color: C.onTeal }]}>{item.text}</Text>
        </PixelFrame>
      )
    case 'ai':
      return (
        <PixelFrame variant="panel" style={st.ai}>
          <Markdown text={item.text} onLink={onLink} onTab={onTab} />
          <Sources sources={item.sources} onLink={onLink} onTab={onTab} />
        </PixelFrame>
      )
    case 'tool':
      return (
        <View style={st.tool}>
          <PixelIcon name={item.ok === undefined ? 'more' : item.ok ? 'check' : 'warning'} size={24} />
          <Text style={[st.sub, { flex: 1 }]}>{item.text[0]?.toUpperCase() + item.text.slice(1)}</Text>
        </View>
      )
    case 'confirm':
      return (
        <PixelFrame variant="panel" color={C.warnBg} style={st.ai}>
          <View style={st.row}>
            <PixelIcon name={item.budget ? 'coin' : item.read ? 'eye' : 'warning'} size={32} />
            <PText style={{ color: C.warnInk, fontSize: 24, flex: 1 }}>{item.answered || (item.budget ? 'Spending cap reached' : item.read ? 'Share this page?' : 'Allow this step?')}</PText>
          </View>
          <Text style={st.text}>{item.reason}</Text>
          {!!item.url && <Text style={st.sub} numberOfLines={2}>{item.url}</Text>}
          {!item.answered && (
            <View style={st.row}>
              <PButton tone="amber" label={item.budget ? 'Continue' : 'Allow'} onPress={() => onAnswer(item, true)} />
              <PButton label={item.budget ? 'Stop' : 'No'} onPress={() => onAnswer(item, false)} />
            </View>
          )}
        </PixelFrame>
      )
    case 'error':
      return (
        <PixelFrame variant="panel" color={C.dangerBg} style={st.ai}>
          <Text style={st.text}>{item.text}</Text>
          {item.openSettings && <PButton hot label="Open settings" onPress={onOpenSettings} style={{ alignSelf: 'flex-start' }} />}
        </PixelFrame>
      )
    case 'notice':
      return <Text style={[st.muted, { textAlign: 'center' }]}>{item.text}</Text>
    default:
      return null
  }
}

const st = StyleSheet.create({
  panel: { position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: C.bg, borderTopWidth: U, borderTopColor: C.outline },
  side: { flex: 1, backgroundColor: C.bg, borderLeftWidth: U, borderLeftColor: C.outline },
  gripArea: { height: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: C.panel, borderTopWidth: U, borderTopColor: C.panelHi },
  grip: { width: 48, height: 4, backgroundColor: C.panelHi },
  head: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 56, paddingHorizontal: 6, paddingBottom: 6, backgroundColor: C.panel, borderBottomWidth: U, borderBottomColor: C.outline },
  title: { ...px(26), color: C.ink, flexShrink: 1, flexGrow: 1 },
  sub: { ...sys(13, 18), color: C.muted },
  sources: { gap: 6, marginTop: 4, paddingTop: 8, borderTopWidth: U, borderTopColor: C.hover },
  list: { padding: 12, gap: 10 },
  hello: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingTop: 12, paddingBottom: 14 },
  apps: { padding: 12, gap: 12 },
  asleep: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  muted: { ...sys(15, 22), color: C.muted },
  text: { ...sys(15, 21), color: C.ink },
  suggest: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 52, paddingHorizontal: 14, paddingTop: 8, paddingBottom: 10 },
  user: { alignSelf: 'flex-end', maxWidth: '88%', paddingHorizontal: 14, paddingTop: 10, paddingBottom: 12 },
  ai: { gap: 8, paddingHorizontal: 14, paddingTop: 12, paddingBottom: 14 },
  tool: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 6 },
  status: { ...px(20), color: C.orangeText, paddingHorizontal: 14, paddingVertical: 6 },
  composer: { gap: 8, paddingTop: 8, paddingHorizontal: 10, paddingBottom: 26, backgroundColor: C.panel, borderTopWidth: U, borderTopColor: C.outline },
  chips: { gap: 6, paddingRight: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  picker: { maxHeight: 176, paddingVertical: 4, paddingHorizontal: 4 },
  pick: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48, paddingHorizontal: 8 },
  input: { minHeight: 52, maxHeight: 120, color: C.ink, paddingHorizontal: 14, paddingVertical: 14, fontSize: 16, lineHeight: 21, textAlignVertical: 'top', includeFontPadding: false, outlineStyle: 'none' },
})
