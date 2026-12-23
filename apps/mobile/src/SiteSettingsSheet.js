// "This site" sheet: Shields, desktop site, camera/microphone/location,
// text size and always-translate for the page you're on.

import { useEffect, useState } from 'react'
import { View, Text, StyleSheet, Alert } from 'react-native'
import { siteShieldsOn, setSiteShields } from './shields'
import { useSite, setSite, resetSite, hostKey } from './site-settings'
import { useStore } from './store'
import { useHidden, removeHidden, forgetSupported, forgetScope, forgetSiteNow } from './site-tools'
import { useSlice } from './select'
import { PButton, PSwitch, PText } from './ui'
import { BottomSheet, Chip, Label, Note, f } from './ScreenFrame'
import PixelIcon from './PixelIcon'
import { darkWith } from './dark-sites'

const CHOICES = [
  ['ask', 'Ask'],
  ['allow', 'Allow'],
  ['block', 'Block'],
]

/**
 * onChanged(what): 'shields' | 'desktop' | 'permissions' | 'textZoom' | 'translate' | 'forget' | 'forgotten' | 'hidden'
 * so the app can reload the page or re-apply settings.
 */
export default function SiteSettingsSheet({ visible, url, onClose, onChanged }) {
  const host = hostKey(url)
  const site = useSite(host)
  useSlice('shields') // re-render when Shields change
  const baseZoom = useStore((s) => s.textZoom || 100)
  const hidden = useHidden(url)
  const darkOn = useStore((s) => darkWith(s.darkSites))
  const [cleared, setCleared] = useState('')
  useEffect(() => setCleared(''), [visible, host])
  if (!visible) return null
  const shieldsUp = siteShieldsOn(url)
  const zoom = site.textZoom || baseZoom
  const change = (patch, what) => {
    setSite(host, patch)
    onChanged?.(what)
  }

  return (
    <BottomSheet visible onClose={onClose} title={host || 'This page'} site={!!host} icon="site">
      {!host ? (
        <Note>Site settings are for web pages. Open a website first.</Note>
      ) : (
        <>
          <Row icon={shieldsUp ? 'shield' : 'shield-off'} label="Bit Shields" note={shieldsUp ? 'Ads and trackers blocked here' : 'Shields are down for this site'}>
            <PSwitch accessibilityLabel="Bit Shields" value={shieldsUp} onChange={(on) => setSiteShields(url, on).then(() => onChanged?.('shields'))} />
          </Row>
          <Row icon="desktop" label="Desktop site" note="Ask for the computer version of this site">
            <PSwitch accessibilityLabel="Desktop site" value={!!site.desktop} onChange={(v) => change({ desktop: v }, 'desktop')} />
          </Row>
          <Row icon="translate" label="Always translate" note="Translate this site into your language when it opens">
            <PSwitch accessibilityLabel="Always translate" value={!!site.translate} onChange={(v) => change({ translate: v }, 'translate')} />
          </Row>

          {darkOn && (
            <Row icon="moon" label="Dark page" note="Turn off if this site looks wrong in the dark">
              <PSwitch accessibilityLabel="Dark page" value={!site.noDark} onChange={(v) => change({ noDark: !v }, 'dark')} />
            </Row>
          )}

          <Label>Permissions</Label>
          {[
            ['camera', 'Camera'],
            ['microphone', 'Microphone'],
            ['location', 'Location'],
          ].map(([key, label]) => (
            <View key={key} style={st.perm}>
              <Text style={[f.rowTitle, { width: 96 }]}>{label}</Text>
              <View style={{ flex: 1, flexDirection: 'row', gap: 6 }}>
                {CHOICES.map(([value, text]) => (
                  <Chip key={value} role="radio" style={{ flex: 1 }} label={text} on={site[key] === value} variant={value === 'block' ? 'danger' : 'primary'} accessibilityLabel={`${label}: ${text.toLowerCase()}`} onPress={() => change({ [key]: value }, 'permissions')} />
                ))}
              </View>
            </View>
          ))}
          <Note>Notifications: websites can't send notifications in the phone app yet.</Note>

          <Label>Text size</Label>
          <View style={f.actions}>
            <PButton label="A-" accessibilityLabel="Smaller text" onPress={() => change({ textZoom: Math.max(50, zoom - 10) }, 'textZoom')} />
            <PText style={{ fontSize: 26, minWidth: 72, textAlign: 'center' }}>{zoom}%</PText>
            <PButton label="A+" accessibilityLabel="Bigger text" onPress={() => change({ textZoom: Math.min(250, zoom + 10) }, 'textZoom')} />
            {!!site.textZoom && <PButton label="Reset" onPress={() => change({ textZoom: 0 }, 'textZoom')} />}
          </View>

          {forgetSupported() && (
            <>
              <Label>Cookies and sign-in</Label>
              <Row icon="cookie" label="Forget this site when I close it" note="Signs you out and deletes its cookies and saved data once its last tab closes">
                <PSwitch accessibilityLabel="Forget this site when I close it" value={!!site.forget} onChange={(v) => change({ forget: v }, 'forget')} />
              </Row>
              <PButton
                icon="trash"
                label="Clear its cookies now"
                style={{ alignSelf: 'flex-start' }}
                onPress={() => {
                  const host = forgetScope(url)[0] || hostKey(url)
                  Alert.alert(`Sign out of ${host}?`, `This clears cookies for everything on ${host}, so its other pages and apps are signed out too.`, [
                    { text: 'Cancel', style: 'cancel' },
                    {
                      text: 'Clear',
                      style: 'destructive',
                      onPress: () => {
                        const n = forgetSiteNow(url)
                        onChanged?.('forgotten')
                        setCleared(n < 0 ? "Couldn't clear this site" : `Cleared ${host}. Other sites stay signed in.`)
                      },
                    },
                  ])
                }}
              />
              {!!cleared && <Note>{cleared}</Note>}
            </>
          )}

          {hidden.length > 0 && (
            <>
              <Label>Hidden on this site</Label>
              {hidden.map((sel) => (
                <View key={sel} style={st.row}>
                  <Text style={[f.rowSub, { flex: 1 }]} numberOfLines={2}>{sel}</Text>
                  <PButton small icon="eye" label="Show" onPress={() => (removeHidden(host, sel), onChanged?.('hidden'))} />
                </View>
              ))}
            </>
          )}

          <PButton icon="undo" label="Reset this site" onPress={() => (resetSite(host), onChanged?.('permissions'))} style={{ alignSelf: 'flex-start', marginTop: 6 }} />
        </>
      )}
    </BottomSheet>
  )
}

function Row({ icon, label, note, children }) {
  return (
    <View style={st.row}>
      <PixelIcon name={icon} size={32} />
      <View style={{ flex: 1 }}>
        <Text style={f.rowTitle}>{label}</Text>
        {!!note && <Text style={f.rowSub}>{note}</Text>}
      </View>
      {children}
    </View>
  )
}

const st = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56 },
  perm: { flexDirection: 'row', alignItems: 'center', gap: 8 },
})
