// For a new tab that has nothing to show yet. It waits a moment before
// appearing, so fast pages never flash it.
import { useEffect, useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import Mascot from '../Mascot'
import { C, px, sys } from '../theme'

export default function LoadingPage({ host = '', blocked = 0, shieldsOn = true, delay = 600, style }) {
  const [show, setShow] = useState(delay <= 0)
  useEffect(() => {
    if (delay <= 0) return
    const t = setTimeout(() => setShow(true), delay)
    return () => clearTimeout(t)
  }, [delay])
  return (
    <View style={[st.wrap, style]} pointerEvents="none">
      {show ? (
        <>
          <Mascot state="thinking" size={128} />
          <Text style={st.title}>{host ? 'Opening' : 'Opening the page'}</Text>
          {host ? <Text style={st.host} numberOfLines={2}>{host}</Text> : null}
          <Text style={st.sub}>{!shieldsOn ? 'Shields are down for this site.' : blocked ? `Shields up. ${blocked} ${blocked === 1 ? 'tracker' : 'trackers'} stopped so far.` : 'Shields up.'}</Text>
        </>
      ) : null}
    </View>
  )
}

const st = StyleSheet.create({
  wrap: { ...StyleSheet.absoluteFillObject, backgroundColor: C.bg, alignItems: 'center', justifyContent: 'center', padding: 24 },
  title: { ...px(26), color: C.ink, marginTop: 20 },
  host: { ...sys(17, 24, '500'), color: C.ink, textAlign: 'center' },
  sub: { ...sys(15, 21), color: C.muted, textAlign: 'center', marginTop: 6 },
})
