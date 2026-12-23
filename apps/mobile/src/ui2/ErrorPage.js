// Shown over the page when it couldn't load. Plain words, one clear thing to
// try, and Bitter by the lake at night.
import { useState } from 'react'
import { ScrollView, StyleSheet, Text, View } from 'react-native'
import Scene from '../pixel/Scene'
import { PButton } from '../ui'
import { C, px, sys } from '../theme'

const WORDS = {
  offline: ["You're offline", () => "Bit Browser can't reach the internet. Check Wi-Fi or mobile data, then try again."],
  notfound: ["Can't find that site", (h) => `There's no site at ${h}. Check the spelling, or search for it.`],
  timeout: ['That took too long', (h) => `${h} didn't answer in time. It may be busy. Try again in a moment.`],
  certificate: ["This site isn't safe to open", (h) => `${h} couldn't prove who it is, so someone could be pretending to be it. It's best to go back.`],
  crashed: ['This page stopped', () => 'The page used too much memory and had to close. Your other tabs are fine.'],
  tor: ["The Tor network isn't ready", () => "Bit Browser couldn't connect through Tor. Wait a moment and try again."],
  server: ['The site has a problem', (h) => `${h} is having trouble. It's not your phone. Try again in a few minutes.`],
  other: ["This page didn't load", (h) => `Something went wrong opening ${h}. Try again.`],
}

/** The two buttons for each kind, best first. */
const actions = (kind, { onRetry, onBack, onHome, onSearch, extraAction }) => {
  const retry = onRetry && ['Try again', onRetry]
  const back = onBack && ['Go back', onBack]
  const home = onHome && ['Go home', onHome]
  const search = onSearch && ['Search for it', onSearch]
  const order = kind === 'certificate' ? [back, home] : kind === 'notfound' ? [search, retry, back, home] : [retry, extraAction, back, home]
  return order.filter(Boolean).slice(0, 2)
}

/** extraAction: ['Open reading list', fn], shown second on most pages. detail: small technical line. */
export default function ErrorPage({ kind = 'other', host = '', detail, onRetry, onBack, onHome, onSearch, extraAction, style }) {
  const [box, setBox] = useState(null)
  const [title, text] = WORDS[kind] || WORDS.other
  const list = actions(kind, { onRetry, onBack, onHome, onSearch, extraAction })
  // Short windows show less sky.
  const scene = box ? (box.height < 380 ? 0 : box.height < 560 ? 236 : 312) : 0
  return (
    <View style={[st.wrap, style]} onLayout={(e) => setBox(e.nativeEvent.layout)}>
      {box ? (
        <ScrollView contentContainerStyle={{ flexGrow: 1 }} bounces={false}>
          {scene ? <Scene time="night" width={box.width} height={scene} cut={scene === 312 ? 30 : 66} globe={false} bitter="error" bigBitter /> : null}
          <View style={st.body}>
            <Text style={st.title} accessibilityRole="header">{title}</Text>
            <Text style={st.text}>{text(host || 'this site')}</Text>
            {detail ? <Text style={st.detail} numberOfLines={2}>{detail}</Text> : null}
            <View style={st.actions}>
              {list.map(([label, fn], i) => (
                <PButton key={label} hot={i === 0} label={label} onPress={fn} />
              ))}
            </View>
          </View>
        </ScrollView>
      ) : null}
    </View>
  )
}

const st = StyleSheet.create({
  wrap: { ...StyleSheet.absoluteFillObject, backgroundColor: C.bg },
  body: { paddingHorizontal: 28, paddingTop: 12, paddingBottom: 48, width: '100%', maxWidth: 520, alignSelf: 'center' },
  title: { ...px(32), color: C.ink, textAlign: 'center' },
  text: { ...sys(16, 24), color: C.inkSoft, textAlign: 'center', marginTop: 12 },
  detail: { ...sys(13, 18), color: C.muted, textAlign: 'center', marginTop: 8 },
  actions: { gap: 12, marginTop: 24 },
})
