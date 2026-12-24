// Settings, laid out like Brave's: a searchable list of sections, each row
// opening its own page. Full screen, kept clear of the status bar and the
// gesture bar with safe-area insets.

import { useEffect, useMemo, useState } from 'react'
import { Modal, ScrollView, View, Text, TextInput, Pressable, StyleSheet, Alert, Platform, Linking, BackHandler, useWindowDimensions } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { CameraView, useCameraPermissions } from 'expo-camera'
import Constants from 'expo-constants'
import { PROVIDERS, SEARCH_ENGINES } from '@pixelbrowser/ai-core'
import { parseSyncQr } from '@pixelbrowser/sync-core'
import { useRecords, useSettings, useSlice } from './select'
import { useStore, update, memory, getState, setSearchEngine, liveRecords } from './store'
import { saveAISettings, setAIEnabled } from './ai'
import { createChain, joinChain, leaveChain, showCode, syncNow, remoteTabs } from './sync'
import { checkForAppUpdate } from './updates'
import * as pw from './passwords'
import { EVENT_TYPES, FAMILY_APPS, setShare, disconnectFamily } from './events'
import { IconButton, PButton, PText, Field, PSwitch, PHeader, PProgress, ScreenHead } from './ui'
import PixelFrame, { U } from './pixel/PixelFrame'
import { VoiceButton } from './voice'
import PixelIcon from './PixelIcon'
import { SearchSuggestionsRow } from './AddressSuggestions'
import { C, levelWord, setTheme, themeId, px, sys } from './theme'
import { hasGecko } from './GeckoWebView'
import { DARK_CHOICES, darkSitesSupported } from './dark-sites'
import { phoneFolderSupported } from './phone-downloads'
import { THEMES, SWATCHES, themeColors } from './themes'
import { BADGES, progressOf } from './xp'
import DataDashboard from './DataDashboard'
import Mascot from './Mascot'
import { resetSite, setSite } from './site-settings'
import { useForgetSites } from './site-tools'
import { BusinessProfileForm } from './formfill'
import { CrashLogView } from './crash'
import { chooseDownloadFolder, getDownloadFolder, clearDownloadFolder } from './downloads'
import { useQuests } from './quests'
import { OfflineAIForm } from './offline-ai'
import Family128Screen from './Family128Screen'
import KidsScreen from './KidsScreen'
import { resetHttpOnly } from './https-upgrade'
import { enableTor, disableTor, torOn, getOrbot, TOR_CHECK_URL } from './tor'
import { setBackgroundPlay } from './media'

const REPO_URL = 'https://github.com/Hootywhooo86/pixelbrowser'

// `keywords` feed the search box.
const SECTIONS = [
  {
    title: 'Protection',
    rows: [
      { id: 'shields', title: 'Shields and privacy', sub: 'Blocking, cookies, clear data', keywords: 'privacy tracker ads cookies https clear history data shields block blocker youtube phishing malware dns lock dashboard clean links utm tracking forget' },
      { id: 'protections', title: 'Privacy protections', sub: 'HTTPS upgrade, cookie banners, fingerprinting, Tor', keywords: 'https upgrade secure cookie banner consent reject fingerprint fingerprinting tor orbot proxy background play media' },
      { id: 'passwords', title: 'Bit Password Manager', sub: 'Saved logins', keywords: 'passwords logins manager autofill save' },
      { id: 'security', title: 'Password check', sub: 'Weak, reused and breached passwords', keywords: 'breach pwned leak weak reused password check security' },
      { id: 'authenticator', title: '2FA codes', sub: 'Bit Authenticator', keywords: '2fa two factor totp authenticator codes otp' },
      { id: 'aliases', title: 'Hide my email', sub: 'Email aliases (SimpleLogin, addy.io)', keywords: 'email alias hide simplelogin addy' },
      { id: 'sites', title: 'Site settings', sub: 'Camera, mic, location, desktop site', keywords: 'site permissions camera microphone location desktop translate zoom' },
      { id: 'kids', title: 'Kids mode', sub: 'Safe search, allowed sites, time limits', keywords: 'kids children parental controls safe search time limit pin' },
      { id: 'report', title: 'Privacy report', sub: 'What stays on this phone', keywords: 'privacy report stats' },
    ],
  },
  {
    title: 'Look and feel',
    rows: [
      { id: 'appearance', title: 'Themes and sounds', sub: 'Pixel themes, tab skins, sounds', keywords: 'appearance themes scenes dark light colors custom skin sound effects retro green pocket arcade' },
      { id: 'ntp', title: 'New tab page', sub: 'Shortcuts, stats, synced tabs', keywords: 'new tab page synced' },
      { id: 'homepage', title: 'Homepage', sub: 'Page for new tabs', keywords: 'home page start new tab' },
      { id: 'tabs', title: 'Tabs and tab groups', sub: 'Spaces, hide bars when scrolling', keywords: 'tabs groups grid list spaces workspaces work personal scroll hide bars smooth' },
      { id: 'media', title: 'Media', sub: 'Autoplay, full-screen video', keywords: 'media video fullscreen full screen rotate landscape autoplay' },
      { id: 'a11y', title: 'Accessibility', sub: 'Text size, less motion', keywords: 'accessibility text size zoom font reduce motion animation' },
      { id: 'languages', title: 'Languages', sub: 'For websites and Bitter', keywords: 'language translate' },
    ],
  },
  {
    title: 'Your devices',
    rows: [
      { id: 'sync', title: 'Sync', sub: 'Encrypted sync with your computer', keywords: 'sync qr code devices tabs encrypted' },
      { id: 'backup', title: 'Backup and restore', sub: 'One encrypted file with everything', keywords: 'backup restore export file encrypted drive new phone' },
      { id: 'import', title: 'Import', sub: 'Bookmarks and passwords from Chrome, Brave, Edge', keywords: 'import chrome brave edge firefox bitwarden 1password bookmarks passwords csv html' },
      { id: 'sharing', title: 'Family sharing', sub: 'Share bookmarks or passwords, encrypted', keywords: 'family share sharing bookmarks passwords space' },
    ],
  },
  {
    title: 'Bitter',
    rows: [
      { id: 'ai', title: 'Bitter AI', sub: 'AI slider, model, keys, memory', keywords: 'ai bitter model provider key api memory claude chatgpt gemini spending cap budget cost activity log' },
      { id: 'offlineai', title: 'AI on my computer', sub: 'Use Ollama or LM Studio over Wi-Fi', keywords: 'offline ai ollama lm studio local computer wifi' },
      { id: 'watchers', title: 'Watched pages', sub: 'Changes and price drops', keywords: 'watch page changes price tracking drop alert scheduled bitter tasks' },
    ],
  },
  {
    title: 'Your things',
    rows: [
      { id: 'reading', title: 'Reading list', sub: 'Saved to read later, offline', keywords: 'read later reading list offline articles' },
      { id: 'notes', title: 'Notes', sub: 'Clips and notes by Space', keywords: 'notes clip highlight' },
      { id: 'packages', title: 'Packages', sub: 'Tracking numbers you saved', keywords: 'packages tracking shipping ups fedex usps canada post dhl purolator shippo' },
      { id: 'downloads', title: 'Downloads', sub: 'Files, folder, printing labels', keywords: 'downloads files apk' },
    ],
  },
  {
    title: 'Filling in forms',
    rows: [
      { id: 'autofill', title: 'Autofill services', sub: 'Use another password app', keywords: 'autofill service android' },
      { id: 'addresses', title: 'Addresses', sub: 'Fill in shipping forms', keywords: 'addresses shipping address phone email' },
      { id: 'cards', title: 'Payment methods', sub: 'Saved cards', keywords: 'payment cards credit card' },
      { id: 'business', title: 'Business details', sub: 'Fill forms with your company info', keywords: 'business company shipping form fill autofill address phone' },
    ],
  },
  {
    title: 'Browser',
    rows: [
      { id: 'search', title: 'Search engines', sub: 'Address bar search', keywords: 'search engine duckduckgo brave google bing startpage' },
      { id: 'default', title: 'Default browser', sub: 'Open links in Bit Browser', keywords: 'default browser preferred links' },
      { id: 'notifications', title: 'Notifications', sub: 'From websites', keywords: 'notifications alerts' },
    ],
  },
  {
    title: '128bit family',
    rows: [
      { id: 'family', title: '128bit family', sub: 'Account, XP and streaks', keywords: '128bit family account xp streak quests events badges level bitcaller tracker' },
      { id: 'account128', title: '128bit account', sub: 'Coming soon', keywords: '128bit account sign in family xp sync' },
    ],
  },
  {
    title: 'About',
    rows: [
      { id: 'about', title: 'About Bit Browser', sub: 'Version, updates, licenses', keywords: 'about version update licenses help support' },
      { id: 'crash', title: 'Crash reports', sub: 'Off unless you turn it on', keywords: 'crash reports errors bugs log' },
    ],
  },
]

// Every row has its own picture.
const ROW_ICONS = {
  shields: 'shield', ai: 'bitter', sync: 'sync', family: 'trophy', import: 'import', backup: 'backup', authenticator: 'twofa',
  security: 'keycheck', packages: 'packages', notes: 'notes', reading: 'readinglist', watchers: 'eye', aliases: 'alias', sharing: 'people',
  protections: 'umbrella', offlineai: 'laptop', account128: 'account', kids: 'balloon', search: 'find', homepage: 'home', report: 'report',
  notifications: 'bell', sites: 'site', downloads: 'downloads', default: 'flag', tabs: 'tabs', media: 'video', appearance: 'palette',
  ntp: 'newtab', a11y: 'textsize', languages: 'translate', passwords: 'key', autofill: 'autofill', cards: 'card', addresses: 'mailbox',
  business: 'briefcase', about: 'info', crash: 'bug',
}

const TITLES = {
  ...Object.fromEntries(SECTIONS.flatMap((s) => s.rows.map((r) => [r.id, r.title]))),
  // pages opened from inside other pages
  data: 'Data on this phone',
  agentlog: 'Bitter activity log',
  spaces: 'Spaces',
}
// Where BACK goes from a sub-page.
const PARENT = { data: 'shields', agentlog: 'ai', spaces: 'tabs' }

// Rows that open their own full screen (from App) instead of a settings page.
const TOOL_IDS = new Set(['import', 'backup', 'authenticator', 'security', 'packages', 'notes', 'reading', 'watchers', 'aliases', 'sharing'])

export default function SettingsScreen({ visible, onClose, openUrl, downloadsScreen, onOpenTool }) {
  const insets = useSafeAreaInsets()
  const [page, setPage] = useState(null)
  const [query, setQuery] = useState('')
  const [scanning, setScanning] = useState(null) // onCode callback while the QR scanner is open

  useEffect(() => {
    if (!visible) {
      setPage(null)
      setQuery('')
      setScanning(null)
    }
  }, [visible])

  const { width } = useWindowDimensions()
  const wide = width >= 700 // tablets and Chromebooks: list on the left, page on the right

  const back = () => {
    if (scanning) return setScanning(null)
    if (page) return setPage(PARENT[page] || null)
    onClose()
  }

  const go = (url) => {
    onClose()
    openUrl(url)
  }

  const sections = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return SECTIONS
    return SECTIONS.map((s) => ({ ...s, rows: s.rows.filter((r) => `${r.title} ${r.sub || ''} ${r.keywords}`.toLowerCase().includes(q)) })).filter((s) => s.rows.length)
  }, [query])

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={back} statusBarTranslucent navigationBarTranslucent>
      <View style={[st.wrap, { paddingTop: insets.top, paddingLeft: insets.left, paddingRight: insets.right }]}>
        <ScreenHead title={page && !wide ? TITLES[page] || '' : 'Settings'} onBack={wide && page && !PARENT[page] ? onClose : back} />
        {wide ? (
          <View style={{ flex: 1, flexDirection: 'row' }}>
            <ScrollView style={st.pane} contentContainerStyle={[st.body, { paddingBottom: insets.bottom + 40 }]} keyboardShouldPersistTaps="handled">
              <SettingsList sections={sections} query={query} setQuery={setQuery} page={page} setPage={setPage} onOpenTool={onOpenTool} />
            </ScrollView>
            <ScrollView style={{ flex: 1 }} contentContainerStyle={[st.body, { paddingBottom: insets.bottom + 40 }]} keyboardShouldPersistTaps="handled">
              {page ? <Text style={st.pageTitle} accessibilityRole="header">{TITLES[page]}</Text> : null}
              {page ? <Page id={page} go={go} open={setPage} downloadsScreen={downloadsScreen} onScan={setScanning} /> : <Text style={[st.muted, { marginTop: 24 }]}>Pick a setting on the left.</Text>}
            </ScrollView>
          </View>
        ) : (
          <ScrollView contentContainerStyle={[st.body, { paddingBottom: insets.bottom + 40 }]} keyboardShouldPersistTaps="handled">
            {!page ? (
              <SettingsList sections={sections} query={query} setQuery={setQuery} page={page} setPage={setPage} onOpenTool={onOpenTool} />
            ) : (
              <Page id={page} go={go} open={setPage} downloadsScreen={downloadsScreen} onScan={setScanning} />
            )}
          </ScrollView>
        )}
      </View>
      {!!scanning && (
        <Scanner
          insets={insets}
          onClose={() => setScanning(null)}
          onCode={(text) => {
            const cb = scanning
            setScanning(null)
            cb(text)
          }}
        />
      )}
    </Modal>
  )
}

function SettingsList({ sections, query, setQuery, page, setPage, onOpenTool }) {
  const aiEnabled = useStore((s) => s.aiEnabled)
  const shieldsOn = useStore((s) => s.shields?.enabled !== false)
  const blocked = useStore((s) => (s.shields?.totals?.ads || 0) + (s.shields?.totals?.trackers || 0))
  const logins = useStore((s) => (s.passwordIndex || []).length)
  const syncOn = useStore((s) => !!s.sync?.enabled)
  const layout = useStore((s) => s.tabLayout)
  const lastBackupAt = useStore((s) => s.lastBackupAt || 0)
  // Rows that can say how things are right now.
  const live = {
    shields: !shieldsOn ? 'Off' : blocked ? `${fmt(blocked)} blocked` : undefined,
    passwords: logins ? `${logins} saved` : undefined,
    appearance: themeId() === 'custom' ? 'Your own theme' : THEMES[themeId()]?.label,
    sync: syncOn ? 'On, encrypted' : undefined,
    tabs: `Shown as a ${layout === 'list' ? 'list' : 'grid'}`,
    backup: lastBackupAt ? `Last saved ${new Date(lastBackupAt).toLocaleDateString()}` : undefined,
  }
  return (
    <>
      <PixelFrame variant="input" style={st.search}>
        <PixelIcon name="search" size={24} />
        <TextInput style={st.searchInput} value={query} onChangeText={setQuery} placeholder="Search settings" placeholderTextColor={C.muted} autoCapitalize="none" autoCorrect={false} accessibilityLabel="Search settings" />
        {query ? <IconButton icon="close" label="Clear" onPress={() => setQuery('')} /> : <VoiceButton onText={(t) => setQuery(t.replace(/[.?!]+$/, ''))} />}
      </PixelFrame>
      {!query && (
        <PixelFrame variant="panel" style={st.bitter}>
          <Pressable onPress={() => setPage('ai')} accessibilityRole="button" accessibilityLabel="Bitter settings" style={st.bitterText}>
            <Mascot state={aiEnabled ? 'happy' : 'sleep'} size={64} />
            <View style={{ flex: 1 }}>
              <PText style={{ fontSize: 24 }}>{aiEnabled ? 'Bitter is on' : 'Bitter is off'}</PText>
              <Text style={st.muted}>{aiEnabled ? 'Reads a page only when you ask' : 'Nothing is sent to any AI'}</Text>
            </View>
          </Pressable>
          <PSwitch value={!!aiEnabled} onChange={setAIEnabled} accessibilityLabel="Bitter" />
        </PixelFrame>
      )}
      {sections.map((s) => (
        <View key={s.title}>
          <PHeader style={{ marginTop: 12 }}>{s.title}</PHeader>
          <PixelFrame variant="panel" style={st.group}>
            {s.rows.map((r, i) => {
              const sub = live[r.id] ?? r.sub
              return (
                <View key={r.id}>
                  {i > 0 ? <View style={st.navDivider} /> : null}
                  <View style={[st.navRow, page === r.id && { backgroundColor: C.hover }]}>
                    <Pressable onPress={() => (TOOL_IDS.has(r.id) ? onOpenTool?.(r.id) : setPage(r.id))} accessibilityRole="button" accessibilityLabel={sub ? `${r.title}, ${sub}` : r.title} style={({ pressed }) => [st.navPress, pressed && { backgroundColor: C.hover }]}>
                      <PixelIcon name={ROW_ICONS[r.id] || 'settings'} size={32} />
                      <View style={{ flex: 1 }}>
                        <Text style={st.rowTitle} numberOfLines={1}>{r.title}</Text>
                        {!!sub && <Text style={st.muted} numberOfLines={1}>{sub}</Text>}
                      </View>
                    </Pressable>
                    {r.id === 'shields' ? <PSwitch value={shieldsOn} onChange={setShieldsEnabled} accessibilityLabel="Shields" /> : null}
                  </View>
                </View>
              )
            })}
          </PixelFrame>
        </View>
      ))}
      {!sections.length && <Text style={[st.muted, { marginTop: 16 }]}>No settings match “{query}”.</Text>}
    </>
  )
}

function Page({ id, go, open, downloadsScreen, onScan }) {
  switch (id) {
    case 'shields':
      return <ShieldsPage open={open} />
    case 'data':
      return <DataDashboard />
    case 'ai':
      return <AIPage go={go} open={open} />
    case 'agentlog':
      return <AgentLogPage />
    case 'spaces':
      return <SpacesPage />
    case 'sync':
      return <SyncPage go={go} onScan={onScan} />
    case 'family':
      return <FamilyPage />
    case 'search':
      return <SearchPage />
    case 'homepage':
      return <HomepagePage />
    case 'report':
      return <ReportPage />
    case 'notifications':
      return <Info text="Websites can't send you notifications in Bit Browser yet. When they can, you'll choose site by site, and it will be off by default." />
    case 'sites':
      return <SitesPage />
    case 'downloads':
      return (
        <>
          <DownloadSettings />
          {downloadsScreen}
        </>
      )
    case 'business':
      return <BusinessProfileForm />
    case 'protections':
      return <ProtectionsPage go={go} />
    case 'offlineai':
      return <OfflineAIForm />
    case 'account128':
      return <Family128Screen modal={false} />
    case 'kids':
      return <KidsScreen modal={false} />
    case 'crash':
      return <CrashPage />
    case 'default':
      return <DefaultBrowserPage />
    case 'tabs':
      return <TabsPage open={open} />
    case 'media':
      return <MediaPage />
    case 'appearance':
      return <AppearancePage />
    case 'ntp':
      return <NtpPage />
    case 'a11y':
      return <A11yPage />
    case 'languages':
      return <Info text="Bit Browser follows your phone's language for websites. Change it in your phone's Settings → System → Languages." />
    case 'passwords':
      return <PasswordsPage />
    case 'autofill':
      return <AutofillPage />
    case 'cards':
      return <CardsPage />
    case 'addresses':
      return <AddressesPage />
    case 'about':
      return <AboutPage go={go} />
    default:
      return null
  }
}

// ---------- small building blocks ----------

function Info({ text }) {
  return <Text style={st.body2}>{text}</Text>
}

function Toggle({ value, onChange, label, note, disabled }) {
  return (
    <View style={[st.toggle, disabled && { opacity: 0.5 }]}>
      <View style={{ flex: 1 }}>
        <Text style={st.rowTitle}>{label}</Text>
        {!!note && <Text style={st.muted}>{note}</Text>}
      </View>
      <PSwitch value={!!value} onChange={onChange} disabled={disabled} accessibilityLabel={label} />
    </View>
  )
}

function ErrorText({ error }) {
  return error ? <Text style={{ color: C.pink, marginTop: 8 }}>{error}</Text> : null
}

function useRun() {
  const [error, setError] = useState('')
  const run = async (fn) => {
    setError('')
    try {
      await fn()
    } catch (err) {
      setError(String(err?.message || err))
    }
  }
  return [error, run, setError]
}

// ---------- features ----------

import { LIST_INFO, setShieldsEnabled, setListEnabled, updateListsNow, setSiteShields, useShieldsStatus } from './shields'

// Filter lists the phone can use, from the Shields engine.
const SHIELD_LISTS = LIST_INFO.filter((l) => !l.regional)

const fmt = (n) => Number(n || 0).toLocaleString()

async function openPrivateDnsSettings() {
  if (Platform.OS !== 'android') return Linking.openSettings()
  try {
    // Android has no direct link to Private DNS; it lives under Network & internet.
    await Linking.sendIntent('android.settings.WIRELESS_SETTINGS')
  } catch {
    await Linking.openSettings()
  }
}

function ShieldsPage({ open }) {
  const sh = useSlice('shields')
  const phishing = useStore((s) => s.phishing?.enabled !== false)
  const privateLock = useStore((s) => !!s.privateLock)
  const cleanLinks = useStore((s) => s.cleanLinks !== false)
  const linksCleaned = useStore((s) => s.linksCleaned || 0)
  const forgetSites = useForgetSites()
  const history = useStore((s) => Object.keys(s.records.history).length)
  const siteOff = Object.keys(sh?.siteOff || {}).filter((h) => sh.siteOff[h]).sort()
  const totals = sh?.totals || {}
  const status = useShieldsStatus() || {}
  return (
    <>
      <PixelFrame variant="panel" style={st.card}>
        <Toggle value={sh?.enabled} onChange={(v) => setShieldsEnabled(v)} label="Bit Shields" note="Block ads, trackers and YouTube ads on every site" />
        <View style={[st.row, { marginTop: 4 }]}>
          <Stat value={fmt(totals.ads)} label="Ads blocked" color={C.orange} />
          <Stat value={fmt(totals.trackers)} label="Trackers" color={C.teal} />
        </View>
        <Text style={[st.muted, { marginTop: 8 }]}>Counted on this phone only. Nothing about what you browse is sent anywhere.</Text>
      </PixelFrame>

      <PHeader>Filter lists</PHeader>
      <Text style={st.muted}>Lists download straight from the people who make them and update on their own.</Text>
      {SHIELD_LISTS.map((l) => (
        <Toggle key={l.id} value={sh?.lists?.[l.id]} onChange={(v) => setListEnabled(l.id, v)} label={l.name} note={l.description} disabled={!sh?.enabled} />
      ))}
      <View style={st.row}>
        <PButton label={status.updating ? 'Updating…' : 'Update lists now'} onPress={() => updateListsNow()} disabled={!sh?.enabled || status.updating} />
        <Text style={[st.muted, { flex: 1 }]}>{status.error ? `Couldn't update: ${status.error}` : sh?.lastUpdate ? `Updated ${new Date(sh.lastUpdate).toLocaleString()}${status.rules ? ` · ${fmt(status.rules)} rules` : ''}` : 'Not downloaded yet'}</Text>
      </View>

      <PHeader>Shields down for</PHeader>
      {!siteOff.length && <Text style={st.muted}>No sites. Turn Shields off for one site from the shield button in the address bar.</Text>}
      {siteOff.map((host) => (
        <View key={host} style={st.itemRow}>
          <Text style={[st.rowTitle, { flex: 1 }]} numberOfLines={1}>{host}</Text>
          <PButton small label="Shields up" onPress={() => setSiteShields(`https://${host}/`, true)} />
        </View>
      ))}

      <PHeader>Forget when closed</PHeader>
      {!forgetSites.length && <Text style={st.muted}>No sites. Turn it on for a site from Menu → This site: it signs you out and deletes the site's cookies once its last tab closes.</Text>}
      {forgetSites.map((host) => (
        <View key={host} style={st.itemRow}>
          <Text style={[st.rowTitle, { flex: 1 }]} numberOfLines={1}>{host}</Text>
          <PButton small label="Keep signed in" onPress={() => setSite(host, { forget: false })} />
        </View>
      ))}

      <PHeader>Safety</PHeader>
      <Toggle value={phishing} onChange={(v) => update((s) => (s.phishing = { ...s.phishing, enabled: v }))} label="Warn me about phishing and malware sites" note="Checked on this phone against free blocklists. The sites you visit are never sent anywhere." />
      <Toggle value={cleanLinks} onChange={(v) => update((s) => (s.cleanLinks = v))} label="Clean links" note={`Removes tracking tags (utm_, fbclid, gclid…) from links, skips Google AMP copies and redirect trackers.${linksCleaned ? ` ${fmt(linksCleaned)} links cleaned so far.` : ''}`} />
      <Toggle value={privateLock} onChange={(v) => update((s) => (s.privateLock = v))} label="Lock private tabs with fingerprint or face" note="Asks before showing private tabs when you come back to the app" />
      <Text style={st.label}>Secure DNS (DNS over HTTPS)</Text>
      <Text style={st.body2}>
        {Platform.OS === 'android'
          ? 'On Android, secure DNS is set for the whole phone. Open Settings → Network & internet → Private DNS, then pick "Private DNS provider hostname" and type one of: one.one.one.one (Cloudflare), dns.quad9.net (Quad9) or your NextDNS address.'
          : 'iPhone uses secure DNS through a DNS profile or app from your provider (Cloudflare 1.1.1.1, Quad9, NextDNS).'}
      </Text>
      <PButton label="Open network settings" style={{ alignSelf: 'flex-start', marginTop: 8 }} onPress={openPrivateDnsSettings} />

      <PHeader>Your data</PHeader>
      <NavRow icon="database" title="Data on this phone" sub="What's stored, what's synced, delete it" onPress={() => open('data')} />
      <Text style={[st.muted, { marginTop: 10 }]}>{history} pages in your history.</Text>
      <PButton
        hot
        color={C.pink}
        label="Clear history"
        style={{ alignSelf: 'flex-start', marginTop: 8 }}
        onPress={() =>
          Alert.alert('Clear history?', 'This removes your browsing history from this phone (and from your synced devices if sync is on).', [
            { text: 'Cancel', style: 'cancel' },
            {
              text: 'Clear',
              style: 'destructive',
              onPress: () =>
                update((s) => {
                  const now = Date.now()
                  for (const id of Object.keys(s.records.history)) s.records.history[id] = { id, updatedAt: now, deviceId: s.deviceId, deleted: true, data: null }
                }),
            },
          ])
        }
      />
      <PHeader>Always on</PHeader>
      <Text style={st.body2}>• Third-party cookies blocked</Text>
      <Text style={st.body2}>• Private tabs keep no history or cookies</Text>
      <Text style={st.body2}>• Sites load over HTTPS when they support it</Text>
    </>
  )
}

function Stat({ value, label, color }) {
  return (
    <PixelFrame variant="panel" style={st.stat}>
      <Text style={[st.statValue, { color }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>{value}</Text>
      <Text style={[st.muted, { textAlign: 'center' }]} numberOfLines={2}>{label}</Text>
    </PixelFrame>
  )
}

function NavRow({ title, sub, icon, onPress }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={{ marginTop: 8 }}>
      {({ pressed }) => (
        <PixelFrame variant="card" pressed={pressed} style={[st.navPress, { paddingHorizontal: 12, paddingBottom: 6 + U }]}>
          {icon ? <PixelIcon name={icon} size={32} /> : null}
          <View style={{ flex: 1 }}>
            <Text style={st.rowTitle} numberOfLines={1}>{title}</Text>
            {!!sub && <Text style={st.muted} numberOfLines={2}>{sub}</Text>}
          </View>
          <PixelIcon name="forward" size={24} />
        </PixelFrame>
      )}
    </Pressable>
  )
}

/** One of several choices: a framed row that lights up when it's the one. */
function Choice({ on, title, note, tag, tagColor, onPress }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="radio" accessibilityState={{ checked: !!on }} accessibilityLabel={title}>
      {({ pressed }) => (
        <PixelFrame variant={on ? 'focus' : 'card'} pressed={pressed} style={st.choice}>
          <View style={{ flex: 1 }}>
            <Text style={st.rowTitle}>{title}</Text>
            {note ? <Text style={st.muted}>{note}</Text> : null}
          </View>
          {tag ? <Text style={[st.tag, { color: tagColor || C.teal }]}>{tag}</Text> : null}
          <View style={{ width: 24 }}>{on ? <PixelIcon name="check" size={24} /> : null}</View>
        </PixelFrame>
      )}
    </Pressable>
  )
}

function AIPage({ go, open }) {
  useRecords('memory')
  const state = useSettings()
  const [provider, setProvider] = useState(state.ai.provider)
  const [model, setModel] = useState('')
  const [baseUrl, setBaseUrl] = useState('')
  const [apiKey, setApiKey] = useState('')
  const [saved, setSaved] = useState(false)
  const [memInput, setMemInput] = useState('')
  const [error, run] = useRun()
  const p = PROVIDERS[provider]

  useEffect(() => {
    const o = state.ai.providers[provider] || {}
    setModel(o.model || p.model || '')
    setBaseUrl(o.baseUrl || p.baseUrl || '')
    setApiKey('')
  }, [provider])

  const save = () =>
    run(async () => {
      await saveAISettings({ provider, model, baseUrl, ...(apiKey ? { apiKey } : {}) })
      setApiKey('')
      setSaved(true)
      setTimeout(() => setSaved(false), 1500)
    })

  return (
    <>
      <PixelFrame variant="panel" style={[st.bitter, { marginTop: 0 }]}>
        <Mascot state={state.aiEnabled ? 'happy' : 'sleep'} size={64} />
        <View style={{ flex: 1 }}>
          <PText style={{ fontSize: 24 }}>{state.aiEnabled ? 'Bitter is on' : 'Bitter is off'}</PText>
          <Text style={st.muted}>{state.aiEnabled ? 'Reads a page only when you ask' : 'Nothing is sent to any AI'}</Text>
        </View>
        <PSwitch value={state.aiEnabled} onChange={setAIEnabled} accessibilityLabel="Bitter" />
      </PixelFrame>
      <Text style={st.muted}>Turn AI off any time to browse privately. Your AI settings and memory stay saved on this phone.</Text>

      <PHeader>AI model</PHeader>
      <Text style={st.muted}>Pick any AI for Bitter. Bring your own key, or point it at a model running on your own computer.</Text>
      <View style={st.list}>
        {Object.entries(PROVIDERS).map(([pid, info]) => (
          <Choice key={pid} on={provider === pid} title={info.label} tag={state.keysPresent[pid] ? 'Key saved' : ''} onPress={() => setProvider(pid)} />
        ))}
      </View>
      <Text style={st.label}>Model</Text>
      <Field value={model} onChangeText={setModel} placeholder="model name" />
      {!!p.models && <Text style={st.muted}>Try: {p.models.join(', ')}</Text>}
      {p.kind !== 'anthropic' && (
        <>
          <Text style={st.label}>API address</Text>
          <Field value={baseUrl} onChangeText={setBaseUrl} placeholder="https://…/v1" />
        </>
      )}
      {!p.noKey && (
        <>
          <Text style={st.label}>API key</Text>
          <Field value={apiKey} onChangeText={setApiKey} secureTextEntry placeholder={state.keysPresent[provider] ? 'Saved (type to replace)' : p.keyOptional ? 'Optional' : 'Paste your API key'} />
        </>
      )}
      <View style={st.row}>
        <PButton hot label={saved ? 'Saved' : 'Save'} onPress={save} />
        {!!p.keyUrl && <PButton label="Get a key" onPress={() => go(p.keyUrl)} />}
      </View>

      <PHeader>Memory</PHeader>
      <Toggle value={state.memoryEnabled} onChange={(v) => update((s) => (s.memoryEnabled = v))} label="Let Bitter remember things you tell it" />
      {memory.items().map((m) => (
        <View key={m} style={st.itemRow}>
          <Text style={{ color: C.ink, flex: 1 }}>{m}</Text>
          <PButton small label="X" accessibilityLabel="Forget this" onPress={() => memory.remove(m)} />
        </View>
      ))}
      <View style={st.row}>
        <Field style={{ flex: 1 }} value={memInput} onChangeText={setMemInput} placeholder="e.g. I'm vegetarian" />
        <PButton label="Add" onPress={() => { memory.add(memInput); setMemInput('') }} />
      </View>

      <PHeader>Spending cap</PHeader>
      <SpendingCaps />

      <PHeader>Activity</PHeader>
      <NavRow icon="log" title="Bitter activity log" sub="Everything Bitter clicked, typed or opened" onPress={() => open('agentlog')} />
      <ErrorText error={error} />
    </>
  )
}

function SyncPage({ go, onScan }) {
  useRecords('tabs')
  const state = useSettings()
  const [server, setServer] = useState(state.sync.server)
  const [code, setCode] = useState('')
  const [shownCode, setShownCode] = useState('')
  const [error, run, setError] = useRun()

  const scan = () =>
    onScan(() => (text) => {
      const parsed = parseSyncQr(text)
      if (!parsed) return setError("That QR code isn't a Bit Browser sync code.")
      setServer(parsed.server)
      run(() => joinChain(parsed.server || getState().sync.server, parsed.code))
    })

  return (
    <>
      <Text style={st.muted}>Memory, history, open tabs and AI settings sync with your computer. Everything is encrypted on this phone first, so the sync server can't read it.</Text>
      {!state.sync.enabled ? (
        <>
          <Text style={st.label}>Sync server</Text>
          <Field value={server} onChangeText={setServer} placeholder="https://sync.example.com" keyboardType="url" />
          <View style={st.row}>
            <PButton hot label="Scan QR" onPress={scan} />
            <PButton label="Start new" onPress={() => run(async () => setShownCode(await createChain(server)))} />
          </View>
          <Text style={st.label}>…or type the 24-word code from your computer</Text>
          <Field value={code} onChangeText={setCode} multiline style={{ minHeight: 80 }} />
          <PButton label="Join" onPress={() => run(() => joinChain(server, code))} style={{ alignSelf: 'flex-start', marginTop: 8 }} />
        </>
      ) : (
        <>
          <Text style={{ color: C.ink, marginTop: 8 }}>
            {state.sync.lastSyncAt ? `Synced ${new Date(state.sync.lastSyncAt).toLocaleString()}` : 'Syncing…'} with {state.sync.server}
          </Text>
          <Text style={st.label}>This device's name</Text>
          <Field value={state.deviceName} onChangeText={(v) => update((s) => (s.deviceName = v.slice(0, 40)))} />
          <Toggle value={state.sync.syncKeys} onChange={(v) => update((s) => (s.sync.syncKeys = v))} label="Also sync my AI keys (encrypted)" />
          <Toggle
            value={state.syncPasswords}
            onChange={(v) => {
              update((s) => (s.syncPasswords = v))
              if (v) pw.pushAllForSync()
            }}
            label="Sync passwords and addresses (encrypted)"
          />
          <View style={st.row}>
            <PButton hot label="Sync now" onPress={() => run(syncNow)} />
            <PButton label="Show code" onPress={() => run(async () => setShownCode(await showCode()))} />
            <PButton
              label="Stop"
              onPress={() =>
                Alert.alert('Stop syncing?', 'You can also delete the encrypted copy from the server.', [
                  { text: 'Cancel', style: 'cancel' },
                  { text: 'This phone only', onPress: () => run(() => leaveChain()) },
                  { text: 'Delete from server', style: 'destructive', onPress: () => run(() => leaveChain({ wipe: true })) },
                ])
              }
            />
          </View>
          <PHeader>Tabs on your other devices</PHeader>
          {remoteTabs().map((d) => (
            <View key={d.deviceName} style={{ marginBottom: 8 }}>
              <Text style={{ color: C.ink, fontWeight: '700' }}>{d.deviceName}</Text>
              {d.tabs.map((t, i) => (
                <Text key={i} style={{ color: C.teal, fontSize: 15, lineHeight: 22, paddingVertical: 13 }} numberOfLines={1} onPress={() => go(t.url)}>
                  {t.title || t.url}
                </Text>
              ))}
            </View>
          ))}
        </>
      )}
      {!!shownCode && (
        <PixelFrame variant="panel" style={st.codeBox}>
          <Text style={st.muted}>Your sync code. Keep it secret: anyone with it can read your synced data.</Text>
          <Text selectable style={{ color: C.ink, fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace', marginTop: 6 }}>{shownCode}</Text>
        </PixelFrame>
      )}
      <ErrorText error={error || (state.sync.error ? `Sync problem: ${state.sync.error}` : '')} />
    </>
  )
}

function QuestList() {
  const quests = useQuests()
  if (!quests.length) return null
  return (
    <>
      <PText style={st.h}>This week's quests</PText>
      {quests.map((q) => (
        <PixelFrame variant="panel" key={q.id} style={[st.card, { gap: 6 }]}>
          <View style={st.row}>
            <PixelIcon name={q.done ? 'check' : 'trophy'} size={32} />
            <Text style={[st.rowTitle, { flex: 1 }]} numberOfLines={2}>{q.title}</Text>
            <PText style={{ color: C.orange }}>+{q.xp} XP</PText>
          </View>
          <PProgress value={Math.min(1, q.progress / q.goal)} color={q.done ? C.orange : C.teal} />
          <Text style={st.muted}>{q.done ? 'Done!' : `${Math.min(q.progress, q.goal).toLocaleString()} / ${q.goal.toLocaleString()}`}</Text>
        </PixelFrame>
      ))}
    </>
  )
}

function FamilyPage() {
  const f = useSlice('family')
  const xp = useSlice('xp') || {}
  const links = useSlice('familyLinks') || {}
  const callWith = useStore((s) => s.callWith || 'phone')
  const prog = progressOf(xp.total || 0)
  const earned = BADGES.filter((b) => xp.badges?.[b.id]).length
  return (
    <>
      <PixelFrame variant="panel" style={[st.card, { flexDirection: 'row', alignItems: 'center', gap: 14 }]}>
        <Mascot size={64} />
        <View style={{ flex: 1 }}>
          <PText style={{ color: C.orangeText, fontSize: 26 }}>{levelWord()} {prog.level}</PText>
          <PProgress value={prog.pct} color={C.orange} style={{ marginVertical: 8 }} />
          <Text style={st.muted}>
            {fmt(xp.total)} XP · {fmt(prog.needed - prog.into)} to {levelWord().toLowerCase()} {prog.level + 1}
          </Text>
        </View>
      </PixelFrame>
      <View style={st.row}>
        <Stat value={fmt(xp.streak)} label="Day streak" color={C.orange} />
        <Stat value={`${earned}/${BADGES.length}`} label="Badges" color={C.teal} />
      </View>
      <Text style={[st.muted, { marginTop: 8 }]}>XP is kept on this phone and synced (encrypted) to your other devices. It joins your 128bit account when accounts arrive.</Text>

      <PHeader>Badges</PHeader>
      <View style={st.badges}>
        {BADGES.map((b) => {
          const got = !!xp.badges?.[b.id]
          return (
            <PixelFrame key={b.id} variant={got ? 'card' : 'input'} style={st.badge} accessible accessibilityLabel={`${b.label}: ${got ? 'earned' : 'not earned yet'}. ${b.note}`}>
              <View style={!got && { opacity: 0.6 }}>
                <PixelIcon name={got ? 'trophy' : 'lock'} size={32} />
              </View>
              <Text style={st.badgeTitle} numberOfLines={2}>{b.label}</Text>
              <Text style={[st.muted, { textAlign: 'center' }]} numberOfLines={3}>{b.note}</Text>
            </PixelFrame>
          )
        })}
      </View>

      <PHeader>Family apps</PHeader>
      <Toggle value={callWith === 'bitcaller'} onChange={(v) => update((s) => (s.callWith = v ? 'bitcaller' : 'phone'))} label="Call phone numbers with BitCaller" note="Off: tapping a phone number on a page opens your phone app with the number filled in. On: it opens BitCaller instead (or the phone app if BitCaller isn't installed)." />
      <Toggle value={links.tracker !== false} onChange={(v) => update((s) => (s.familyLinks = { ...s.familyLinks, tracker: v }))} label='Show "Add to 128bittracker"' note="On TV show and movie pages (IMDb, TMDB and streaming sites)" />
      {FAMILY_APPS.map((a) => (
        <View key={a.id} style={st.itemRow}>
          <View style={{ flex: 1 }}>
            <Text style={st.rowTitle}>{a.label}</Text>
            <Text style={st.muted}>{a.note}</Text>
          </View>
        </View>
      ))}

      <PixelFrame variant="panel" style={[st.card, { marginTop: 18 }]}>
        <PText style={{ color: C.teal }}>128bit account</PText>
        <Text style={[st.body2, { marginTop: 8 }]}>
          {f.connected ? `Signed in as ${f.account?.name || 'you'}.` : 'Connect a 128bit account to share XP and streaks with the family and get quests from 128bitlife.'}
        </Text>
        <View style={st.row}>
          {f.connected ? (
            <PButton label="Disconnect" onPress={disconnectFamily} />
          ) : (
            <PButton hot label="Connect" onPress={() => Alert.alert('Coming soon', '128bit accounts are coming soon. Everything here stays off until you connect.')} />
          )}
          {!f.connected && <Text style={st.muted}>Coming soon</Text>}
        </View>
      </PixelFrame>
      <PHeader>What Bit Browser shares</PHeader>
      <Text style={st.muted}>All off by default. Nothing is shared until you connect and turn an item on. Never the pages you visit.</Text>
      {Object.entries(EVENT_TYPES).map(([type, e]) => (
        <Toggle key={type} value={f.share?.[type]} onChange={(v) => setShare(type, v)} label={e.label} note={e.note} disabled={!f.connected} />
      ))}
      <QuestList />
    </>
  )
}

// ---------- general ----------

function SearchPage() {
  const state = useSettings()
  const [customUrl, setCustomUrl] = useState(state.customSearchUrl)
  const [pickCustom, setPickCustom] = useState(false)
  const [error, , setError] = useRun()
  return (
    <>
      <Text style={st.muted}>Used when you type words in the address bar.</Text>
      <View style={st.list}>
        {Object.entries(SEARCH_ENGINES).map(([id, e]) => {
          const on = id === 'custom' ? pickCustom || state.searchEngine === 'custom' : state.searchEngine === id && !pickCustom
          return (
            <Choice key={id} on={on} title={e.label} note={e.note} tag={e.custom ? '' : e.private ? 'Private' : 'Tracks you'} tagColor={e.private ? C.teal : C.orange} onPress={() => (id === 'custom' ? setPickCustom(true) : (setPickCustom(false), setSearchEngine(id)))} />
          )
        })}
      </View>
      {(pickCustom || state.searchEngine === 'custom') && (
        <>
          <Text style={st.label}>Search address (put %s where the words go)</Text>
          <Field value={customUrl} onChangeText={setCustomUrl} placeholder="https://search.example.com/?q=%s" keyboardType="url" />
          <PButton
            label="Save"
            hot
            style={{ alignSelf: 'flex-start', marginTop: 8 }}
            onPress={() => {
              if (!/^https?:\/\/\S+$/.test(customUrl.trim()) || !customUrl.includes('%s')) return setError('Use a full https:// address with %s in it.')
              setError('')
              setPickCustom(false)
              setSearchEngine('custom', customUrl)
            }}
          />
        </>
      )}
      <ErrorText error={error} />
      <SearchSuggestionsRow />
    </>
  )
}

function HomepagePage() {
  const homepage = useStore((s) => s.homepage)
  const [value, setValue] = useState(homepage)
  const [error, , setError] = useRun()
  return (
    <>
      <Text style={st.muted}>New tabs open this page. Leave it empty to use your search engine's home page.</Text>
      <Field value={value} onChangeText={setValue} placeholder="https://example.com" keyboardType="url" style={{ marginTop: 8 }} />
      <View style={st.row}>
        <PButton
          hot
          label="Save"
          onPress={() => {
            const v = value.trim()
            if (v && !/^https?:\/\/\S+$/.test(v)) return setError('Use a full https:// address.')
            setError('')
            update((s) => (s.homepage = v))
          }}
        />
        <PButton label="Use search home" onPress={() => { setValue(''); update((s) => (s.homepage = '')) }} />
      </View>
      <ErrorText error={error} />
    </>
  )
}

function ReportPage() {
  const s = useSettings()
  const history = liveRecords('history').length
  const memories = liveRecords('memory').length
  const logins = (s.passwordIndex || []).length
  return (
    <>
      <Text style={st.body2}>Everything below lives on this phone. Sync (if on) is end-to-end encrypted, so the server can't read it.</Text>
      {[
        ['Pages in history', history],
        ['Things Bitter remembers', memories],
        ['Saved logins', logins],
        ['Sync', s.sync.enabled ? 'On (encrypted)' : 'Off'],
        ['AI', s.aiEnabled ? `On (${PROVIDERS[s.ai.provider]?.label || s.ai.provider})` : 'Off: nothing is sent to any AI'],
        ['128bit sharing', s.family.connected ? 'Connected' : 'Off'],
      ].map(([k, v]) => (
        <View key={k} style={st.itemRow}>
          <Text style={[st.rowTitle, { flex: 1 }]}>{k}</Text>
          <Text style={{ color: C.teal }}>{String(v)}</Text>
        </View>
      ))}
      <Text style={[st.muted, { marginTop: 8 }]}>When the AI slider is off, Bit Browser sends zero requests to any AI.</Text>
    </>
  )
}

async function openDefaultAppsSettings() {
  if (Platform.OS === 'android') {
    try {
      await Linking.sendIntent('android.settings.MANAGE_DEFAULT_APPS_SETTINGS')
    } catch {
      await Linking.openSettings()
    }
  } else {
    await Linking.openURL('app-settings:').catch(() => Linking.openSettings())
  }
}

function DefaultBrowserPage() {
  return (
    <>
      <Text style={st.body2}>Make Bit Browser open the links you tap in other apps.</Text>
      <PButton hot label="Make Bit Browser your default browser" style={{ marginTop: 12 }} onPress={openDefaultAppsSettings} />
      <Text style={[st.muted, { marginTop: 10 }]}>
        {Platform.OS === 'android'
          ? 'Android opens Default apps. Tap "Browser app" and pick Bit Browser.'
          : 'iPhone opens Settings. Tap "Default Browser App" and pick Bit Browser.'}
      </Text>
    </>
  )
}

// ---------- display ----------

function TabsPage({ open }) {
  const s = useSettings()
  return (
    <>
      <Toggle
        value={!!s.hideBarsOnScroll}
        onChange={(v) => update((x) => (x.hideBarsOnScroll = v))}
        label="Hide bars when scrolling"
        note="Off is smoothest. On: the address bar and buttons slide away when you scroll down."
      />
      <Toggle
        value={s.pullToRefresh !== false}
        onChange={(v) => update((x) => (x.pullToRefresh = v))}
        label="Pull down to refresh"
        note="Pull down from the very top of a page and hold for a moment to reload. Applies to pages you open after changing it."
      />
      <Toggle
        value={s.startOnHome !== false}
        onChange={(v) => update((x) => (x.startOnHome = v))}
        label="Start on a new homepage"
        note="Every time you open Bit Browser it shows a fresh homepage. Your other tabs are still there in Tabs."
      />
      <Toggle
        value={s.restoreTabs !== false}
        onChange={(v) => update((x) => (x.restoreTabs = v))}
        label="Reopen my tabs when Bit Browser starts"
        note="Pinned tabs always come back, even when this is off. Private tabs never do."
      />
      <NavRow icon="spaces" title="Spaces" sub={`${(s.spaces || []).length} spaces: keep work, personal and 128bit tabs apart`} onPress={() => open('spaces')} />
      <Text style={st.label}>Tab switcher layout</Text>
      <View style={st.row}>
        {['grid', 'list'].map((v) => (
          <PButton key={v} label={v === 'grid' ? 'Grid' : 'List'} hot={s.tabLayout === v} onPress={() => update((x) => (x.tabLayout = v))} />
        ))}
      </View>
      <Toggle value={s.closeTabsOnExit} onChange={(v) => update((x) => (x.closeTabsOnExit = v))} label="Close tabs when I leave the app" />
    </>
  )
}

function SpacesPage() {
  const spaces = useSlice('spaces') || []
  const activeSpace = useStore((s) => s.activeSpace || 'personal')
  const [name, setName] = useState('')
  const [editing, setEditing] = useState(null) // { id, name }
  const add = () => {
    const n = name.trim().slice(0, 24)
    if (!n) return
    const id = `${n.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'space'}-${Date.now().toString(36)}`
    update((s) => (s.spaces = [...(s.spaces || []), { id, name: n }]))
    setName('')
  }
  const remove = (sp) =>
    Alert.alert(`Delete ${sp.name}?`, 'Its tabs move to your current space. Bitter forgets what it remembered for this space.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => update((s) => (s.spaces = s.spaces.filter((x) => x.id !== sp.id))) },
    ])
  return (
    <>
      <Text style={st.body2}>Each space has its own tabs and its own Bitter memory. Switch spaces from Tabs, with the Groups button.</Text>
      {spaces.map((sp) => (
        <View key={sp.id} style={st.itemRow}>
          {editing?.id === sp.id ? (
            <>
              <Field style={{ flex: 1 }} value={editing.name} onChangeText={(v) => setEditing({ ...editing, name: v })} autoFocus />
              <PButton
                small
                hot
                label="Save"
                onPress={() => {
                  const n = editing.name.trim().slice(0, 24)
                  if (n) update((s) => (s.spaces = s.spaces.map((x) => (x.id === sp.id ? { ...x, name: n } : x))))
                  setEditing(null)
                }}
              />
            </>
          ) : (
            <>
              <Text style={[st.rowTitle, { flex: 1 }]} numberOfLines={1}>
                {sp.name}
                {sp.id === activeSpace ? '  (current)' : ''}
              </Text>
              <PButton small label="Rename" onPress={() => setEditing({ id: sp.id, name: sp.name })} />
              <PButton small label="X" accessibilityLabel={`Delete ${sp.name}`} disabled={sp.id === activeSpace || spaces.length <= 1} onPress={() => remove(sp)} />
            </>
          )}
        </View>
      ))}
      <View style={st.row}>
        <Field style={{ flex: 1 }} value={name} onChangeText={setName} placeholder="New space, e.g. School" onSubmitEditing={add} returnKeyType="done" />
        <PButton hot label="Add" onPress={add} />
      </View>
      <Text style={[st.muted, { marginTop: 8 }]}>You can't delete the space you're in or your last space.</Text>
    </>
  )
}

function MediaPage() {
  const s = useSettings()
  const autoplay = s.autoplay || 'muted'
  const choices = [
    ['off', 'Off', "Videos never start on their own"],
    ['muted', 'Muted only', 'Silent previews can play; sound waits for a tap (smoothest)'],
    ['on', 'On', 'Videos can start with sound'],
  ]
  return (
    <>
      <Text style={st.label}>Autoplay</Text>
      <View style={st.list}>
        {choices.map(([id, label, note]) => (
          <Choice key={id} on={autoplay === id} title={label} note={note} onPress={() => update((x) => (x.autoplay = id))} />
        ))}
      </View>
      <PHeader>Full screen</PHeader>
      <Toggle value={s.fullscreenVideo} onChange={(v) => update((x) => (x.fullscreenVideo = v))} label="Full-screen videos" note="Let videos (YouTube and others) fill the screen" />
      <Toggle value={s.rotateFullscreen} onChange={(v) => update((x) => (x.rotateFullscreen = v))} label="Turn sideways in full screen" note="Rotate to landscape while a video is full screen" disabled={!s.fullscreenVideo} />
    </>
  )
}

function AppearancePage() {
  const s = useSettings()
  const current = themeId()
  const [custom, setCustom] = useState(() => s.customTheme || { accent: C.teal, bg: C.bg, panel: C.panel, ink: C.ink })
  const [slot, setSlot] = useState('accent')
  const [msg, setMsg] = useState('')
  const apply = async (choice) => {
    setMsg('Applying…')
    const reloaded = await setTheme(choice)
    if (!reloaded) setMsg('Saved. Close and reopen Bit Browser to see the new theme.')
  }
  const preview = themeColors({ id: 'custom', custom }).colors
  return (
    <>
      <Text style={st.label}>Pixel themes</Text>
      <View style={st.themeGrid}>
        {Object.values(THEMES).map((t) => (
          <ThemeCard key={t.id} name={t.label} colors={t.colors} on={current === t.id} onPress={() => apply({ id: t.id })} />
        ))}
      </View>

      <PHeader>Build your own</PHeader>
      <View style={st.row}>
        {[
          ['accent', 'Accent'],
          ['bg', 'Background'],
          ['panel', 'Panels'],
          ['ink', 'Text'],
        ].map(([id, label]) => (
          <Pressable key={id} onPress={() => setSlot(id)} accessibilityRole="radio" accessibilityState={{ checked: slot === id }} accessibilityLabel={label}>
            <PixelFrame variant={slot === id ? 'focus' : 'button'} style={st.slot}>
              <View style={[st.slotDot, { backgroundColor: custom[id] }]} />
              <Text style={st.slotText}>{label}</Text>
            </PixelFrame>
          </Pressable>
        ))}
      </View>
      <View style={st.swatches}>
        {SWATCHES.map((hex) => (
          <Pressable
            key={hex}
            onPress={() => setCustom({ ...custom, [slot]: hex })}
            accessibilityLabel={`Color ${hex}`}
            style={[st.swatch, { backgroundColor: hex }, custom[slot] === hex && { borderColor: C.ink }]}
          />
        ))}
      </View>
      <ThemeCard name="Your theme" colors={preview} on={current === 'custom'} wide />
      <PButton hot label="Use my theme" style={{ alignSelf: 'flex-start', marginTop: 10 }} onPress={() => apply({ id: 'custom', custom })} />
      {!!msg && <Text style={[st.muted, { marginTop: 6 }]}>{msg}</Text>}

      <PHeader>Dark websites</PHeader>
      {darkSitesSupported() ? (
        <View style={{ gap: 8 }}>
          {DARK_CHOICES.map(([id, title, note]) => (
            <Choice key={id} on={(s.darkSites || 'off') === id} title={title} note={note} onPress={() => update((x) => (x.darkSites = id))} />
          ))}
          <Text style={st.muted}>If a site looks wrong, turn it off just there: Menu, This site.</Text>
        </View>
      ) : (
        <Text style={st.muted}>{Platform.OS === 'android' ? 'Not in this build of Bit Browser. Sites with their own dark version still use it when your phone is in dark mode.' : 'Not on iPhone yet. Sites with their own dark version use it when your phone is in dark mode.'}</Text>
      )}

      <PHeader>Tab cards</PHeader>
      <View style={st.row}>
        {[
          ['classic', 'Classic'],
          ['chunky', 'Chunky'],
        ].map(([id, label]) => (
          <PButton key={id} label={label} hot={(s.tabSkin || 'classic') === id} onPress={() => update((x) => (x.tabSkin = id))} />
        ))}
      </View>
      <PHeader>Sound</PHeader>
      <Toggle value={!!s.sounds} onChange={(v) => update((x) => (x.sounds = v))} label="Retro sound effects" note="Bleeps for new tabs, blocked ads and level-ups" />
    </>
  )
}

function ThemeCard({ name, colors, on, onPress, wide }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'radio' : undefined}
      accessibilityState={onPress ? { checked: on } : undefined}
      accessibilityLabel={name}
      style={({ pressed }) => [st.themeCard, wide && { width: '100%', marginTop: 10 }, { backgroundColor: colors.bg, borderColor: on ? C.teal : C.outline }, pressed && { opacity: 0.85 }]}
    >
      <View style={[st.themeBar, { backgroundColor: colors.panel, borderBottomColor: colors.edge }]}>
        <View style={[st.themeUrl, { backgroundColor: colors.bg, borderColor: colors.edge }]} />
        <View style={[st.themeLogo, { backgroundColor: colors.teal, borderColor: colors.tealHi }]} />
      </View>
      <View style={{ padding: 10, gap: 8 }}>
        <Text style={[st.themeName, { color: colors.ink }]} numberOfLines={2}>{name}</Text>
        <View style={{ flexDirection: 'row', gap: 4, alignItems: 'center', minHeight: 24 }}>
          {[colors.teal, colors.orange, colors.pink, colors.muted].map((c, i) => (
            <View key={i} style={{ width: 16, height: 16, backgroundColor: c }} />
          ))}
          <View style={{ flex: 1 }} />
          {on ? <PixelIcon name="check" size={24} /> : null}
        </View>
      </View>
    </Pressable>
  )
}

function SpendingCaps() {
  const sp = useSlice('spending') || {}
  const [day, setDay] = useState(sp.capDay ? String(sp.capDay) : '')
  const [month, setMonth] = useState(sp.capMonth ? String(sp.capMonth) : '')
  const [saved, setSaved] = useState(false)
  const now = new Date()
  const p = (n) => String(n).padStart(2, '0')
  const today = `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`
  const monthKey = today.slice(0, 7)
  const spent = sp.spent || {}
  const spentToday = Number(spent[today] || 0)
  const spentMonth = Object.entries(spent).reduce((sum, [k, v]) => (k.startsWith(monthKey) ? sum + Number(v || 0) : sum), 0)
  const money = (v) => `$${Number(v || 0).toFixed(2)}`
  const save = () => {
    const toCap = (v) => Math.max(0, Math.round((parseFloat(String(v).replace(/[^0-9.]/g, '')) || 0) * 100) / 100)
    update((s) => (s.spending = { ...s.spending, capDay: toCap(day), capMonth: toCap(month) }))
    setSaved(true)
    setTimeout(() => setSaved(false), 1500)
  }
  return (
    <>
      <Text style={st.muted}>Bitter stops and asks you before going over these. Costs are estimates from your AI provider's prices. Leave empty for no cap.</Text>
      <View style={st.row}>
        <Stat value={money(spentToday)} label={sp.capDay ? `Today, cap ${money(sp.capDay)}` : 'Today'} color={sp.capDay && spentToday >= sp.capDay ? C.pink : C.teal} />
        <Stat value={money(spentMonth)} label={sp.capMonth ? `This month, cap ${money(sp.capMonth)}` : 'This month'} color={sp.capMonth && spentMonth >= sp.capMonth ? C.pink : C.teal} />
      </View>
      <View style={st.row}>
        <View style={{ flex: 1 }}>
          <Text style={st.label}>Per day ($)</Text>
          <Field value={day} onChangeText={setDay} keyboardType="decimal-pad" placeholder="No cap" />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={st.label}>Per month ($)</Text>
          <Field value={month} onChangeText={setMonth} keyboardType="decimal-pad" placeholder="No cap" />
        </View>
      </View>
      <PButton hot label={saved ? 'Saved' : 'Save caps'} style={{ alignSelf: 'flex-start', marginTop: 8 }} onPress={save} />
    </>
  )
}

const LOG_COLORS = { click: 'teal', type: 'orange', navigate: 'teal', confirm: 'pink', open: 'teal' }

function AgentLogPage() {
  const log = useSlice('agentLog') || []
  const items = useMemo(() => [...log].reverse(), [log])
  return (
    <>
      <Text style={st.body2}>Every click, typed text, page and confirmation from Bitter's agent mode, newest first. Kept on this phone only.</Text>
      <PButton
        label="Clear log"
        disabled={!log.length}
        style={{ alignSelf: 'flex-start', marginTop: 8 }}
        onPress={() => Alert.alert('Clear the activity log?', '', [{ text: 'Cancel', style: 'cancel' }, { text: 'Clear', style: 'destructive', onPress: () => update((s) => (s.agentLog = [])) }])}
      />
      {!items.length && <Text style={[st.muted, { marginTop: 12 }]}>Nothing yet. Use "Let Bitter take over" and its steps show up here.</Text>}
      {items.map((e, i) => (
        <View key={e.id || i} style={[st.logRow, { borderLeftColor: C[LOG_COLORS[e.kind]] || C.edge }]}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
            <Text style={st.logKind}>{({ click: 'Tapped', type: 'Typed', navigate: 'Went to', confirm: 'Asked you', open: 'Opened' })[e.kind] || 'Step'}</Text>
            <Text style={st.muted} numberOfLines={1}>{e.at ? new Date(e.at).toLocaleString() : ''}</Text>
          </View>
          <Text style={st.body2}>{e.text}</Text>
          {!!e.site && <Text style={st.muted} numberOfLines={1}>{e.site}</Text>}
        </View>
      ))}
    </>
  )
}

function NtpPage() {
  const s = useSettings()
  return (
    <>
      <Toggle value={s.ntpShowSynced} onChange={(v) => update((x) => (x.ntpShowSynced = v))} label="Show tabs from my other devices" />
      <Toggle value={s.ntp?.showStats !== false} onChange={(v) => update((x) => (x.ntp = { ...x.ntp, showStats: v }))} label="Show blocked count, XP and quests" />
      <Text style={st.muted}>Shortcuts: long-press a tile on the new tab page to remove it, or tap + to add one.</Text>
    </>
  )
}

// Sites you've given their own settings (permissions, desktop site, text size, translate).
function SitesPage() {
  const sites = useSlice('siteSettings') || {}
  const hosts = Object.keys(sites).sort()
  const label = (v) => (v === 'allow' ? 'Allowed' : v === 'block' ? 'Blocked' : 'Ask')
  return (
    <>
      <Text style={st.muted}>When a site asks for your camera, microphone or location, Bit Browser asks you first. Change one site from Menu → This site while you're on it. Websites can't send notifications in the phone app.</Text>
      <PText style={st.h}>Sites</PText>
      {!hosts.length && <Text style={st.muted}>No sites have their own settings yet.</Text>}
      {hosts.map((h) => {
        const x = sites[h] || {}
        const bits = [`Camera ${label(x.camera)}`, `Mic ${label(x.microphone)}`, `Location ${label(x.location)}`, x.desktop && 'Desktop site', x.translate && 'Always translate', x.textZoom && `Text ${x.textZoom}%`].filter(Boolean)
        return (
          <View key={h} style={st.itemRow}>
            <View style={{ flex: 1 }}>
              <Text style={st.rowTitle} numberOfLines={1}>{h}</Text>
              <Text style={st.muted} numberOfLines={2}>{bits.join(' · ')}</Text>
            </View>
            <PButton small label="Reset" onPress={() => resetSite(h)} />
          </View>
        )
      })}
    </>
  )
}

function DownloadSettings() {
  const autoPrint = useStore((s) => !!s.autoPrintLabels)
  const phoneDownloads = useStore((s) => s.phoneDownloads !== false)
  const [folder, setFolder] = useState(null)
  useEffect(() => {
    Promise.resolve(getDownloadFolder()).then(setFolder).catch(() => {})
  }, [])
  return (
    <>
      <Toggle value={autoPrint} onChange={(v) => update((s) => (s.autoPrintLabels = v))} label="Print labels right away" note="PDF labels and invoices open the print screen as soon as they download." />
      {Platform.OS === 'android' && (
        <>
          {phoneFolderSupported() && <Toggle value={phoneDownloads} onChange={(v) => update((s) => (s.phoneDownloads = v))} label="Show in the phone's Downloads" note={folder ? 'Your own folder below is used instead.' : 'Finished downloads also go to your phone\'s Downloads folder. Private tabs and app files (APK) never do.'} />}
          <Text style={st.label}>Save a copy to a folder</Text>
          <Text style={st.muted}>{folder?.name ? `Every download is also saved to: ${folder.name}` : 'Pick a folder, like Downloads, and every download also lands there.'}</Text>
          <View style={st.row}>
            <PButton small hot label="Choose folder" onPress={() => chooseDownloadFolder().then(() => Promise.resolve(getDownloadFolder()).then(setFolder)).catch(() => {})} />
            {folder && <PButton small label="Clear" onPress={() => Promise.resolve(clearDownloadFolder()).then(() => setFolder(null))} />}
          </View>
        </>
      )}
      <PText style={st.h}>Your downloads</PText>
    </>
  )
}

function ProtectionsPage({ go }) {
  const s = useSettings()
  const [torStatus, setTorStatus] = useState('')
  const [needsOrbot, setNeedsOrbot] = useState(false)
  const tor = torOn()
  return (
    <>
      <Toggle value={s.httpsUpgrade !== false} onChange={(v) => update((x) => (x.httpsUpgrade = v))} label="HTTPS upgrade" note="Open the secure version of sites when there is one. Falls back if a site doesn't have it." />
      <PButton small label="Forget HTTP-only sites" onPress={() => (resetHttpOnly(), Alert.alert('Done', 'Bit Browser will try the secure version of every site again.'))} />
      <Toggle value={s.autoconsent !== false} onChange={(v) => update((x) => (x.autoconsent = v))} label="Reject cookie banners" note={'Clicks "Reject all" for you. Turn it off for one site from Menu → This site.'} />
      <Toggle value={s.fingerprintProtection !== false} onChange={(v) => update((x) => (x.fingerprintProtection = v))} label="Fingerprinting protection" note="Stops sites recognising your phone from small details like your screen and graphics chip." />
      <Toggle
        value={s.backgroundPlay !== false}
        onChange={(v) => {
          update((x) => (x.backgroundPlay = v))
          setBackgroundPlay(v)
        }}
        label="Keep playing in the background"
        note="Videos and podcasts keep playing when you leave the app or turn the screen off."
      />
      <PText style={st.h}>Tor</PText>
      <Text style={st.muted}>Sends every tab through Tor using the free Orbot app. Slower, but sites can't see where you are. While it's on it covers all tabs, not just private ones.</Text>
      <Toggle
        value={tor}
        label="Use Tor (through Orbot)"
        onChange={async (on) => {
          setTorStatus('')
          if (!on) return disableTor().then(() => setTorStatus('Tor is off.'))
          const r = await enableTor(setTorStatus)
          if (!r?.ok) {
            setTorStatus(r?.why || "Couldn't turn on Tor.")
            setNeedsOrbot(!!r?.needsOrbot)
          } else setTorStatus('Tor is on.')
        }}
      />
      {!!torStatus && <Text style={st.muted}>{torStatus}</Text>}
      <View style={st.row}>
        {needsOrbot && <PButton small hot label="Get Orbot" onPress={getOrbot} />}
        {tor && <PButton small label="Check" onPress={() => go(TOR_CHECK_URL)} />}
      </View>
    </>
  )
}

function CrashPage() {
  const on = useStore((s) => !!s.crashReports)
  return (
    <>
      <Toggle value={on} onChange={(v) => update((s) => (s.crashReports = v))} label="Keep crash reports" note="Saved on this phone only. Nothing is sent anywhere. You can share a report yourself if something breaks." />
      <CrashLogView />
    </>
  )
}

function A11yPage() {
  const zoom = useStore((s) => s.textZoom || 100)
  const lessMotion = useStore((s) => !!s.reduceMotion)
  const set = (v) => update((s) => (s.textZoom = Math.max(80, Math.min(200, v))))
  return (
    <>
      <Text style={st.label}>Text size on web pages</Text>
      <View style={st.row}>
        <PButton label="-" accessibilityLabel="Smaller text" onPress={() => set(zoom - 10)} disabled={zoom <= 80} />
        <PText style={{ minWidth: 70, textAlign: 'center' }}>{zoom}%</PText>
        <PButton label="+" accessibilityLabel="Bigger text" onPress={() => set(zoom + 10)} disabled={zoom >= 200} />
        <PButton small label="Reset" onPress={() => set(100)} />
      </View>
      <Text style={{ color: C.ink, fontSize: 16 * (zoom / 100), marginTop: 12 }}>Preview: the quick pixel fox jumps.</Text>
      <PHeader>Motion</PHeader>
      <Toggle value={lessMotion} onChange={(v) => update((s) => (s.reduceMotion = v))} label="Less motion" note="Stops the moving clouds, stars and Bitter. It's always on when your phone asks apps to remove animations." />
    </>
  )
}

// ---------- passwords and autofill ----------

function PasswordsPage() {
  const s = useSettings()
  const [unlocked, setUnlocked] = useState(false)
  const [logins, setLogins] = useState([])
  const [query, setQuery] = useState('')
  const [edit, setEdit] = useState(null) // { id?, url, username, password }
  const [reveal, setReveal] = useState({})
  const [error, run, setError] = useRun()

  const refresh = async () => setLogins(await pw.listLogins())
  useEffect(() => {
    if (unlocked) refresh()
  }, [unlocked, s.passwordIndex])

  const doUnlock = async () => {
    if (await pw.unlock()) setUnlocked(true)
    else setError("Couldn't unlock. Try again.")
  }

  const shown = logins
    .filter((l) => `${l.origin} ${l.username}`.toLowerCase().includes(query.trim().toLowerCase()))
    .sort((a, b) => a.origin.localeCompare(b.origin))

  return (
    <>
      <Toggle value={s.offerToSavePasswords} onChange={(v) => update((x) => (x.offerToSavePasswords = v))} label="Offer to save passwords" note="Bit Browser asks after you log in, and fills them in next time" />
      <Toggle
        value={s.syncPasswords}
        onChange={(v) => {
          update((x) => (x.syncPasswords = v))
          if (v) pw.pushAllForSync()
        }}
        label="Sync passwords (end-to-end encrypted)"
        note={s.sync.enabled ? 'Only your devices can read them' : 'Turn on Sync first'}
        disabled={!s.sync.enabled && !s.syncPasswords}
      />
      <Text style={st.muted}>Passwords are encrypted in your phone's secure storage (Keychain / Keystore).</Text>
      <PHeader>Saved logins ({(s.passwordIndex || []).length})</PHeader>
      {!unlocked ? (
        <PButton hot label="Unlock" style={{ alignSelf: 'flex-start' }} onPress={doUnlock} />
      ) : edit ? (
        <PixelFrame variant="panel" style={st.card}>
          <Text style={st.label}>Website</Text>
          <Field value={edit.url} onChangeText={(v) => setEdit({ ...edit, url: v })} placeholder="https://example.com" keyboardType="url" />
          <Text style={st.label}>Username</Text>
          <Field value={edit.username} onChangeText={(v) => setEdit({ ...edit, username: v })} />
          <Text style={st.label}>Password</Text>
          <Field value={edit.password} onChangeText={(v) => setEdit({ ...edit, password: v })} secureTextEntry={!reveal.edit} />
          <View style={st.row}>
            <PButton
              hot
              label="Save"
              onPress={() =>
                run(async () => {
                  if (!pw.originOf(edit.url)) throw new Error('Use a full https:// address.')
                  if (!edit.password) throw new Error('Type a password.')
                  if (edit.id) await pw.updateLogin(edit.id, { url: edit.url, username: edit.username, password: edit.password })
                  else await pw.saveLogin(edit)
                  setEdit(null)
                  refresh()
                })
              }
            />
            <PButton label={reveal.edit ? 'Hide' : 'Show'} onPress={() => setReveal({ ...reveal, edit: !reveal.edit })} />
            <PButton label="Cancel" onPress={() => setEdit(null)} />
          </View>
        </PixelFrame>
      ) : (
        <>
          <View style={st.row}>
            <Field style={{ flex: 1 }} value={query} onChangeText={setQuery} placeholder="Search passwords" />
            <PButton hot icon="plus" label="Add" onPress={() => setEdit({ url: 'https://', username: '', password: '' })} />
          </View>
          {shown.map((l) => (
            <View key={l.id} style={st.itemRow}>
              <View style={{ flex: 1 }}>
                <Text style={st.rowTitle} numberOfLines={1}>{l.origin.replace(/^https?:\/\//, '')}</Text>
                <Text style={st.muted} numberOfLines={1}>{l.username || '(no username)'}</Text>
                <Text selectable style={{ color: C.ink, fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace' }}>{reveal[l.id] ? l.password : '••••••••'}</Text>
              </View>
              <PButton small label={reveal[l.id] ? 'Hide' : 'Show'} onPress={() => setReveal({ ...reveal, [l.id]: !reveal[l.id] })} />
              <PButton small label="Edit" onPress={() => setEdit({ id: l.id, url: l.origin, username: l.username, password: l.password })} />
              <PButton
                small
                label="X"
                accessibilityLabel="Delete"
                onPress={() =>
                  Alert.alert('Delete this password?', l.origin, [
                    { text: 'Cancel', style: 'cancel' },
                    { text: 'Delete', style: 'destructive', onPress: () => run(async () => { await pw.deleteLogin(l.id); refresh() }) },
                  ])
                }
              />
            </View>
          ))}
          {!shown.length && <Text style={st.muted}>No saved passwords yet.</Text>}
        </>
      )}
      <ErrorText error={error} />
    </>
  )
}

async function openAutofillSettings() {
  if (Platform.OS !== 'android') return Linking.openSettings()
  try {
    // Android's "Autofill service" picker, pre-selecting nothing.
    await Linking.sendIntent('android.settings.REQUEST_SET_AUTOFILL_SERVICE', [{ key: 'android.intent.extra.PACKAGE_NAME', value: Constants.expoConfig?.android?.package || 'com.pixelbrowser.app' }])
  } catch {
    try {
      await Linking.sendIntent('android.settings.SETTINGS')
    } catch {
      await Linking.openSettings()
    }
  }
}

function AutofillPage() {
  return (
    <>
      <Text style={st.body2}>Bit Browser fills in passwords you saved with Bit Password Manager on web pages.</Text>
      <Text style={[st.body2, { marginTop: 8 }]}>
        {Platform.OS === 'android'
          ? 'To use another password manager (Bitwarden, 1Password, Google) across your phone, pick it in Android\'s autofill settings: Settings → Passwords & accounts → Autofill service.'
          : 'To use another password manager across your phone, pick it in Settings → Passwords → Password Options.'}
      </Text>
      <PButton hot label="Open autofill settings" style={{ alignSelf: 'flex-start', marginTop: 12 }} onPress={openAutofillSettings} />
    </>
  )
}

function CardsPage() {
  const s = useSettings()
  const [edit, setEdit] = useState(null)
  const [error, run] = useRun()
  return (
    <>
      <Text style={st.muted}>Card numbers are encrypted in your phone's secure storage. Only the last 4 digits are shown.</Text>
      <Toggle
        value={s.syncCards}
        onChange={(v) => {
          update((x) => (x.syncCards = v))
          if (v) pw.pushAllForSync()
        }}
        label="Sync card numbers (end-to-end encrypted)"
        note="Off by default. Card numbers never leave this phone unless you turn this on."
        disabled={!s.sync.enabled && !s.syncCards}
      />
      {edit ? (
        <PixelFrame variant="panel" style={st.card}>
          <Text style={st.label}>Name on card</Text>
          <Field value={edit.holder} onChangeText={(v) => setEdit({ ...edit, holder: v })} />
          <Text style={st.label}>Card number</Text>
          <Field value={edit.number} onChangeText={(v) => setEdit({ ...edit, number: v.replace(/[^\d ]/g, '') })} keyboardType="number-pad" secureTextEntry />
          <Text style={st.label}>Expires (MM/YY)</Text>
          <Field value={edit.exp} onChangeText={(v) => setEdit({ ...edit, exp: v.slice(0, 5) })} placeholder="08/29" keyboardType="numbers-and-punctuation" />
          <View style={st.row}>
            <PButton
              hot
              label="Save"
              onPress={() =>
                run(async () => {
                  const digits = edit.number.replace(/\D/g, '')
                  if (digits.length < 12) throw new Error('That card number looks too short.')
                  await pw.saveCard(edit)
                  setEdit(null)
                })
              }
            />
            <PButton label="Cancel" onPress={() => setEdit(null)} />
          </View>
        </PixelFrame>
      ) : (
        <PButton hot icon="plus" label="Add card" style={{ alignSelf: 'flex-start', marginTop: 10 }} onPress={async () => (await pw.unlock()) && setEdit({ holder: '', number: '', exp: '' })} />
      )}
      {(s.cardIndex || []).map((c) => (
        <View key={c.id} style={st.itemRow}>
          <View style={{ flex: 1 }}>
            <Text style={st.rowTitle}>•••• {c.last4}</Text>
            <Text style={st.muted}>{[c.holder, c.exp].filter(Boolean).join(' · ')}</Text>
          </View>
          <PButton small label="X" accessibilityLabel="Delete" onPress={() => Alert.alert('Delete this card?', `•••• ${c.last4}`, [{ text: 'Cancel', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: () => run(() => pw.deleteCard(c.id)) }])} />
        </View>
      ))}
      <ErrorText error={error} />
    </>
  )
}

const ADDRESS_FIELDS = [
  ['name', 'Full name'],
  ['street', 'Street address'],
  ['city', 'City'],
  ['region', 'Province / state'],
  ['postal', 'Postal / ZIP code'],
  ['country', 'Country'],
  ['phone', 'Phone'],
  ['email', 'Email'],
]

function AddressesPage() {
  const s = useSettings()
  const [edit, setEdit] = useState(null)
  const [error, run] = useRun()
  const startEdit = async (id) => {
    if (!id) return setEdit(Object.fromEntries(ADDRESS_FIELDS.map(([k]) => [k, ''])))
    const all = await pw.listAddresses()
    setEdit(all.find((a) => a.id === id) || null)
  }
  return (
    <>
      <Text style={st.muted}>Saved on this phone in secure storage. Synced (encrypted) only if "Sync passwords" is on.</Text>
      {edit ? (
        <PixelFrame variant="panel" style={st.card}>
          {ADDRESS_FIELDS.map(([k, label]) => (
            <View key={k}>
              <Text style={st.label}>{label}</Text>
              <Field
                value={edit[k] || ''}
                onChangeText={(v) => setEdit({ ...edit, [k]: v })}
                keyboardType={k === 'phone' ? 'phone-pad' : k === 'email' ? 'email-address' : 'default'}
                autoCapitalize={k === 'email' ? 'none' : 'words'}
              />
            </View>
          ))}
          <View style={st.row}>
            <PButton hot label="Save" onPress={() => run(async () => { await pw.saveAddress(edit); setEdit(null) })} />
            <PButton label="Cancel" onPress={() => setEdit(null)} />
          </View>
        </PixelFrame>
      ) : (
        <PButton hot icon="plus" label="Add address" style={{ alignSelf: 'flex-start', marginTop: 10 }} onPress={() => startEdit(null)} />
      )}
      {(s.addressIndex || []).map((a) => (
        <View key={a.id} style={st.itemRow}>
          <Text style={[st.rowTitle, { flex: 1 }]} numberOfLines={2}>{a.label}</Text>
          <PButton small label="Edit" onPress={() => startEdit(a.id)} />
          <PButton small label="X" accessibilityLabel="Delete" onPress={() => Alert.alert('Delete this address?', a.label, [{ text: 'Cancel', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: () => run(() => pw.deleteAddress(a.id)) }])} />
        </View>
      ))}
      <ErrorText error={error} />
    </>
  )
}

// ---------- about ----------

const LICENSES = [
  ['Jersey 10 font', 'SIL Open Font License 1.1'],
  ['React Native', 'MIT'],
  ['Expo', 'MIT'],
  ['react-native-webview', 'MIT'],
  ...(hasGecko ? [['GeckoView, the Firefox engine by Mozilla. Source: searchfox.org/mozilla-release', 'Mozilla Public License 2.0']] : []),
  ['@noble/ciphers, @noble/hashes, @scure/bip39', 'MIT'],
  ['Anthropic SDK', 'MIT'],
]

function AboutPage({ go }) {
  const checkUpdates = useStore((s) => s.checkUpdates)
  const [status, setStatus] = useState('')
  const version = Constants.expoConfig?.version || '?'
  return (
    <>
      <PixelFrame variant="panel" style={st.card}>
        <PText style={{ color: C.teal }}>Bit Browser</PText>
        <Text style={[st.body2, { marginTop: 6 }]}>Version {version}</Text>
        <Text style={st.muted}>Part of the 128bit family.</Text>
      </PixelFrame>
      {Platform.OS === 'android' && (
        <>
          <PHeader>Updates</PHeader>
          <Toggle value={checkUpdates} onChange={(v) => update((s) => (s.checkUpdates = v))} label="Tell me when a new version is out" note="For the app installed from GitHub. Google Play updates it for you." />
          <View style={st.row}>
            <PButton
              label="Check now"
              onPress={async () => {
                setStatus('Checking…')
                const u = await checkForAppUpdate()
                if (!u) return setStatus("You're on the newest version.")
                setStatus(`Bit Browser ${u.version} is out.`)
                Alert.alert(`Bit Browser ${u.version} is out`, 'Download it now?', [
                  { text: 'Later', style: 'cancel' },
                  { text: 'Get it', onPress: () => Linking.openURL(u.url) },
                ])
              }}
            />
          </View>
          {!!status && <Text style={st.muted}>{status}</Text>}
        </>
      )}
      <PHeader>Licenses</PHeader>
      {LICENSES.map(([name, lic]) => (
        <View key={name} style={st.itemRow}>
          <Text style={[st.rowTitle, { flex: 1 }]}>{name}</Text>
          <Text style={st.muted}>{lic}</Text>
        </View>
      ))}
      <PButton label="Source code on GitHub" style={{ alignSelf: 'flex-start', marginTop: 12 }} onPress={() => go(REPO_URL)} />
    </>
  )
}

// ---------- QR scanner ----------

function Scanner({ onCode, onClose, insets }) {
  const [permission, requestPermission] = useCameraPermissions()
  const [done, setDone] = useState(false)
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => (onClose(), true))
    return () => sub.remove()
  }, [])
  return (
    <View style={StyleSheet.absoluteFill}>
      <View style={[StyleSheet.absoluteFill, { backgroundColor: C.bg, justifyContent: 'center', alignItems: 'center', gap: 12, paddingTop: insets.top, paddingBottom: insets.bottom }]}>
        {!permission?.granted && (
          <>
            <Text style={{ color: C.ink, textAlign: 'center', paddingHorizontal: 24 }}>Bit Browser needs the camera to scan the sync QR code on your computer.</Text>
            <PButton hot label="Allow camera" onPress={requestPermission} />
          </>
        )}
      </View>
      {permission?.granted && (
        <CameraView
          style={StyleSheet.absoluteFill}
          facing="back"
          barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
          onBarcodeScanned={done ? undefined : ({ data }) => { setDone(true); onCode(data) }}
        />
      )}
      <PText style={{ position: 'absolute', top: insets.top + 16, alignSelf: 'center', color: C.ink, backgroundColor: C.bg, padding: 8 }}>Scan the sync QR code</PText>
      <PButton label="Cancel" onPress={onClose} style={{ position: 'absolute', bottom: insets.bottom + 24, alignSelf: 'center' }} />
    </View>
  )
}

const st = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: C.bg },
  body: { paddingHorizontal: 12, paddingTop: 2, gap: 6, width: '100%', maxWidth: 720, alignSelf: 'center' },
  pane: { width: 340, maxWidth: '45%', flexGrow: 0, borderRightWidth: U, borderRightColor: C.edge },
  pageTitle: { ...px(26), color: C.ink, marginTop: 6, marginBottom: 8 },
  h: { fontSize: 20, color: C.muted, marginTop: 20, marginBottom: 8 },
  search: { height: 60, flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: 18, paddingRight: 10 },
  searchInput: { flex: 1, height: 52, color: C.ink, fontSize: 16, paddingVertical: 0, includeFontPadding: false, textAlignVertical: 'center', outlineStyle: 'none' },
  bitter: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 104, marginTop: 8, paddingHorizontal: 12, paddingVertical: 12 },
  bitterText: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 64 },
  group: { paddingHorizontal: 8, paddingTop: 4, paddingBottom: 4 + U },
  navRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  navPress: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 58, paddingVertical: 6, paddingHorizontal: 2 },
  navDivider: { height: U, backgroundColor: C.hover },
  rowTitle: { ...sys(16, 21, '500'), color: C.ink },
  muted: { ...sys(13, 18), color: C.muted },
  body2: { ...sys(15, 21), color: C.ink },
  label: { ...sys(14, 19, '500'), color: C.muted, marginTop: 10, marginBottom: 4 },
  list: { gap: 8, marginTop: 8 },
  choice: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 56, paddingHorizontal: 16, paddingTop: 10, paddingBottom: 10 + U },
  tag: { ...sys(13, 17, '500') },
  row: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginTop: 10 },
  toggle: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 12, paddingHorizontal: 4, minHeight: 60, borderBottomWidth: U, borderBottomColor: C.hover },
  itemRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8, paddingHorizontal: 4, minHeight: 56, borderBottomWidth: U, borderBottomColor: C.hover },
  codeBox: { marginTop: 12, padding: 16 },
  card: { paddingHorizontal: 16, paddingTop: 14, paddingBottom: 14 + U, marginTop: 8 },
  stat: { flex: 1, minWidth: 130, paddingHorizontal: 12, paddingTop: 12, paddingBottom: 12 + U, alignItems: 'center', gap: 2 },
  statValue: { ...px(26) },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  badge: { width: '30%', minWidth: 104, flexGrow: 1, paddingHorizontal: 10, paddingTop: 12, paddingBottom: 12 + U, alignItems: 'center', gap: 4 },
  badgeTitle: { ...sys(14, 18, '500'), color: C.ink, textAlign: 'center' },
  themeGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 4 },
  themeCard: { width: '45%', flexGrow: 1, minWidth: 140, borderWidth: 2 * U },
  themeBar: { flexDirection: 'row', alignItems: 'center', gap: 6, padding: 8, borderBottomWidth: U },
  themeLogo: { width: 20, height: 20, borderWidth: U },
  themeUrl: { flex: 1, height: 20, borderWidth: U },
  themeName: { ...sys(15, 20, '500') },
  slot: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingBottom: U, height: 48 },
  slotDot: { width: 20, height: 20, borderWidth: U, borderColor: C.outline },
  slotText: { ...sys(14, 18, '500'), color: C.ink },
  swatches: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10 },
  swatch: { width: 48, height: 48, borderWidth: 2 * U, borderColor: C.outline },
  logRow: { borderLeftWidth: 2 * U, backgroundColor: C.panel, padding: 12, marginTop: 8, gap: 4 },
  logKind: { ...px(18), color: C.muted },
})
