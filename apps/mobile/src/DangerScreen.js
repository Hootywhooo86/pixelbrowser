// Full-screen warning for phishing and malware sites, like Chrome's red page.
// Shown over the tab before the site loads.

import { useState } from 'react'
import { View, Text, StyleSheet, ScrollView } from 'react-native'
import { PButton, PCard, PText } from './ui'
import Mascot from './Mascot'
import { C, px, sys } from './theme'

export default function DangerScreen({ host, list, url, onBack, onContinue }) {
  const [more, setMore] = useState(false)
  return (
    <View style={st.wrap} accessibilityViewIsModal>
      <ScrollView contentContainerStyle={st.body}>
        <Mascot state="error" size={128} />
        <PText style={st.title} accessibilityRole="header">Dangerous site ahead</PText>
        <Text style={st.host} numberOfLines={2}>{host}</Text>
        <Text style={st.text}>
          This site is on the {list} list of phishing and malware sites. It may pretend to be a site you trust to steal your passwords,
          card numbers or sign-ins, or try to install harmful apps.
        </Text>
        <Text style={st.text}>Bit Shields stopped it before anything loaded.</Text>
        <PButton hot label="Get me out of here" onPress={onBack} style={{ alignSelf: 'stretch', marginTop: 8 }} />
        <PButton label={more ? 'Hide details' : 'Details'} onPress={() => setMore((m) => !m)} style={{ alignSelf: 'stretch' }} />
        {more && (
          <PCard style={{ alignSelf: 'stretch' }}>
            <Text style={st.small} numberOfLines={4}>{url}</Text>
            <Text style={st.small}>
              The list is downloaded to your phone and checked here, so the sites you visit are never sent anywhere. If you're sure this site is
              safe, you can open it until you close Bit Browser.
            </Text>
            <PButton small tone="danger" label="Open anyway (unsafe)" onPress={onContinue} style={{ alignSelf: 'flex-start' }} />
          </PCard>
        )}
      </ScrollView>
    </View>
  )
}

const st = StyleSheet.create({
  wrap: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: C.dangerBg, zIndex: 50 },
  body: { flexGrow: 1, paddingHorizontal: 24, paddingVertical: 32, gap: 12, alignItems: 'center', justifyContent: 'center', width: '100%', maxWidth: 560, alignSelf: 'center' },
  title: { ...px(32), color: C.dangerInk, textAlign: 'center' },
  host: { ...sys(18, 25, '700'), color: C.ink, textAlign: 'center' },
  text: { ...sys(16, 24), color: C.ink, textAlign: 'center' },
  small: { ...sys(14, 20), color: C.muted },
})
