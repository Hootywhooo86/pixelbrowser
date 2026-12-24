// Bit Browser for iPhone and Android.
// Real web engine (WKWebView / Android WebView) inside the pixel shell, with
// the same Comet-style AI and encrypted sync as the desktop app.

import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { View, Text, Pressable, StyleSheet, Platform, Linking, Alert, ToastAndroid, ScrollView, AppState, BackHandler, Keyboard, Dimensions, Share, useWindowDimensions } from 'react-native'
import { StatusBar } from 'expo-status-bar'
import * as Clipboard from 'expo-clipboard'
import { useFonts } from 'expo-font'
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context'
import * as ScreenOrientation from 'expo-screen-orientation'
import * as NavigationBar from 'expo-navigation-bar'
import { captureRef } from 'react-native-view-shot'
import * as Crypto from 'expo-crypto'
import { requireOptionalNativeModule } from 'expo'
import { looksLikeQuestion, isAllowedUrl, searchUrlFor } from '@pixelbrowser/ai-core'
import { loadStore, getState, putRecord, putRecords, addHistory, useStore, update, flushStore, storeProblem, storeReadOnly, startFreshStore, onStoreChange } from './src/store'
import { setAIEnabled, session } from './src/ai'
import { checkForAppUpdate } from './src/updates'
import { startSync } from './src/sync'
import { startDownload, looksLikeDownload, guessFilename, receiveChunk, isPdf, openPdf, onOpenPdf, openDownload, findDownload, isAppFile, logDownloadEvent } from './src/downloads'
import { CAPTURE_DOWNLOADS_JS, fetchInPageJS } from './src/download-capture'
import PdfViewer from './src/PdfViewer'
import { addBookmark, removeBookmark, isBookmarked } from './src/bookmarks'
import { rememberClosed, popClosed } from './src/closed-tabs'
import BookmarksScreen from './src/BookmarksScreen'
import HistoryScreen from './src/HistoryScreen'
import NewTabPage, { NEW_TAB_URL } from './src/NewTabPage'
import ReaderView from './src/ReaderView'
import { READER_JS, isReadable } from './src/reader'
import FindBar from './src/FindBar'
import { findJS, clearFindJS } from './src/find'
import SiteSettingsSheet from './src/SiteSettingsSheet'
import { getSite, setSite, DESKTOP_UA, DESKTOP_FIT_JS, permissionsJS, permissionReplyJS, PULL_REFRESH_JS } from './src/site-settings'
import { translateRequest, translateUrl, savePageAsPdf, printPage, GET_HTML_SCRIPT } from './src/page-tools'
import { fillBusinessJS } from './src/formfill'
import { installCrashHandler } from './src/crash'
import { CAPTURE_LOGIN_JS, autofillJS, HAS_LOGIN_FIELD_JS, findLogins, saveLogin, hasLogin, startPasswordSync, unlock } from './src/passwords'
import { emit } from './src/events'
import { initShields, useShieldsScript, siteScript, isBlocked, handleShieldsMessage, useBlockedCount, notePageLoaded, siteShieldsOn } from './src/shields'
import { initPhishing, isDangerous, allowOnce } from './src/phishing'
import AIPanel from './src/AIPanel'
import RoutinesScreen from './src/RoutinesScreen'
import { SendSheet, ReceivedBar, DevicesScreen, canSend } from './src/SendToDevice'
import { startDeviceLink } from './src/device-link'
import SettingsScreen from './src/SettingsScreen'
import TabsScreen from './src/TabsScreen'
import DownloadsScreen from './src/DownloadsScreen'
import { PButton } from './src/ui'
import { C, PIXEL_FONTS, isDungeon, isLightTheme, px } from './src/theme'
import { AddressBar, Banner, BottomBar, ErrorPage, LoadingPage, MenuSheet, ProgressBar } from './src/ui2'
import LootCard from './src/ui2/LootCard'
import { FullPage } from './src/ScreenFrame'
import PixelIcon from './src/PixelIcon'
import { award, onXpEvent } from './src/xp'
import { track, useQuests } from './src/quests'
import { play } from './src/sounds'
import './src/totp' // registers 2FA codes with the password manager's sync (before startPasswordSync)
import ImportScreen from './src/ImportScreen'
import BackupScreen from './src/BackupScreen'
import AuthenticatorScreen from './src/AuthenticatorScreen'
import SecurityCheckScreen from './src/SecurityCheckScreen'
import { downloadAndInstallUpdate } from './src/app-update'
import { findTotpFor, currentCode, otpFillJS } from './src/totp'
import { maybeWeeklyCheck } from './src/breach'
import PackagesScreen from './src/PackagesScreen'
import { addPackage, foundOnPage, DETECT_TRACKING_JS } from './src/packages'
import NotesScreen from './src/NotesScreen'
import { addNote, CLIP_JS } from './src/notes'
import ReadingListScreen from './src/ReadingListScreen'
import { saveForLater } from './src/readlater'
import CommandBar, { firstResult } from './src/CommandBar'
import AddressSuggestions, { warmSuggestions } from './src/AddressSuggestions'
import ShippingDeskScreen from './src/ShippingDeskScreen'
import { useBottomBarGestures, neighbourTab } from './src/gestures'
import { VoiceButton } from './src/voice'
import MediaSheet from './src/MediaSheet'
import { mediaPageJS, siteSpeedJS, setSpeed, reportMedia, setBackgroundPlay, onMediaControl, onPipChanged, setAutoPip, enterPip, setSleepTimer, sleepEnded, saveMedia, MEDIA_LIST_JS, PAUSE_ALL_JS, RESUME_JS } from './src/media'
import { restoreTor } from './src/tor'
import { upgradeUrl, noteUpgrade, fallbackFor, clearUpgrade } from './src/https-upgrade'
import { autoconsentFor } from './src/autoconsent'
import { PageView, hasGecko } from './src/GeckoWebView'
import { setPageScripts, configureEngine, DARK_JS } from './src/page-scripts'
import { fingerprintFor } from './src/fingerprint'
import { kidsCheck, isKidsMode, KIDS_YOUTUBE_JS, KidsLock, useKids, startScreenTime } from './src/kids'
import WatchersScreen from './src/WatchersScreen'
import { startWatchers, onWatcherNotificationTap } from './src/watchers'
import AliasesScreen from './src/AliasesScreen'
import { fillAliasJS } from './src/aliases'
import SharingScreen from './src/SharingScreen'
import DangerScreen from './src/DangerScreen'
import QrSheet from './src/QrSheet'
import LinkMenu, { readLongPress, imageSearchUrl } from './src/LinkMenu'
import VoiceSheet from './src/VoiceSheet'
import { newTabKey, isTabKey, tabName, forgetTabState, keepTabStates, clearTabStates, onTabStatesCleared } from './src/tab-state'
import { darkWith, DARK_PAGE } from './src/dark-sites'
import { readAppLink } from './src/app-links'
import { cleanUrl, DE_AMP_JS } from '@pixelbrowser/shields-core'
import { hostOf, isWeb, originOf, sameAddress, typedAddress } from './src/browser/address'
import { decide } from './src/browser/navigation-policy'
import { checkMessage } from './src/browser/messages'
import { classifyError } from './src/browser/load-errors'
import { setProgress, useProgress } from './src/browser/progress'
import { noteVisit, forgetsOnClose, forgetClosedSites, CLEAR_PAGE_STORAGE_JS, hiddenElementsJS, addHidden, PICKER_JS, addToHomeScreen, homeScreenSupported, isHomeShortcut } from './src/site-tools'


let nextTabId = 1
let warnedPrivate = false

// New tabs open the pixel new tab page unless a homepage is set.
const homeUrl = () => getState().homepage || NEW_TAB_URL
const httpOnlyHost = (url) => (getState().httpOnlyHosts || []).includes(hostOf(url).replace(/^www\./, ''))

/** Search with the engine chosen in Settings (its no-AI version when the AI slider is off). */
const searchFor = (query, aiEnabled) => searchUrlFor(getState().searchEngine, query, { aiEnabled, customUrl: getState().customSearchUrl })

function normalizeInput(input, aiEnabled = true) {
  const text = String(input || '').trim()
  if (!text) return homeUrl()
  return typedAddress(text)?.url || searchFor(text, aiEnabled)
}

// nav is the last address the app sent the tab to. Its number goes up every
// time, so asking for the same address twice still loads it.
// opener: the tab that opened this one (Back returns to it).
// key: names the tab's saved Back history (src/tab-state.js), also after a restart.
const newTab = (url = homeUrl(), opts = {}) => ({ id: nextTabId++, key: newTabKey(), url, nav: { uri: url, n: 0 }, gen: 0, opener: opts.opener ?? null, title: 'New tab', loading: url !== NEW_TAB_URL, error: null, canGoBack: false, canGoForward: false, private: !!opts.private, space: opts.space || getState().activeSpace || 'personal' })

// Tabs from last time: everything (Settings → Tabs → Reopen my tabs, on by
// default) or just the pinned ones. Private tabs are never saved.
function restoredTabs() {
  const s = getState()
  const saved = (s.savedTabs || []).filter((t) => t?.url && ((s.restoreTabs !== false && !s.closeTabsOnExit) || t.pinned))
  if (!saved.length) return [newTab()]
  const list = saved.map((t) => ({ ...newTab(t.url, { space: t.space }), title: t.title || t.url, pinned: !!t.pinned, group: t.group || null, loading: false, ...(isTabKey(t.key) ? { key: t.key } : {}) }))
  // Every launch starts on a fresh homepage; the old tabs wait in the tab grid.
  if (s.startOnHome !== false) list.push(newTab())
  return list
}

// Phones stay upright; tablets and Chromebooks turn freely.
const lockForDevice = () => {
  const { width, height } = Dimensions.get('screen')
  return Math.min(width, height) < 600
    ? ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP)
    : ScreenOrientation.unlockAsync()
}

// Sign-ins that stick.
// - Android WebView marks itself "; wv" in its user agent, and Google and others
//   then treat Bit Browser as an embedded app (shorter or refused sign-ins).
//   Use the same engine's user agent without that marker, like other browsers do.
// - Cookies are written to disk right after pages load and when the app goes to
//   the background, so a fresh login survives closing the app.
const nativeWeb = Platform.OS === 'android' ? requireOptionalNativeModule('BitShields') : null
const BROWSER_UA = (() => {
  try {
    const ua = nativeWeb?.defaultUserAgent?.() || ''
    return ua ? ua.replace('; wv)', ')').replace(/ Version\/[\d.]+/, '') : undefined
  } catch {
    return undefined
  }
})()
// Private tabs keep their own cookie jar (cleared here) where the phone supports it.
const clearPrivateData = async () => {
  try {
    return !!(await nativeWeb?.clearPrivateData?.())
  } catch {
    return false
  }
}
// Camera, microphone and location questions asked by Android itself, by the
// site that really wants them (older builds ask from a page script instead).
const nativePermissions = (() => {
  try {
    return !!nativeWeb?.nativePermissions?.()
  } catch {
    return false
  }
})()
const privateJarSupported = (() => {
  try {
    return Platform.OS !== 'android' || !!nativeWeb?.privateProfileSupported?.()
  } catch {
    return false
  }
})()
// Does this build route Android downloads to the app (plugins/with-shields.js)?
const nativeDownloads = !!nativeWeb?.addListener
let flushTimer = null
const flushCookies = (now) => {
  clearTimeout(flushTimer)
  const run = () => {
    try {
      nativeWeb?.flushCookies?.()
    } catch {}
  }
  if (now) run()
  else flushTimer = setTimeout(run, 1500)
}

// Sign-in sites that need their sister domains' cookies (Google ↔ YouTube,
// Microsoft, Apple, Amazon…). Elsewhere third-party cookies stay blocked.
const SIGN_IN_HOSTS = /(^|\.)(google\.[a-z.]+|youtube\.com|gmail\.com|googleusercontent\.com|microsoftonline\.com|live\.com|microsoft\.com|office\.com|apple\.com|icloud\.com|amazon\.[a-z.]+|facebook\.com|instagram\.com|github\.com|okta\.com|auth0\.com|goshippo\.com|claude\.ai|anthropic\.com|appleid\.apple\.com)$/i

const toast = (text) => (Platform.OS === 'android' ? ToastAndroid.show(text, ToastAndroid.SHORT) : Alert.alert(text))

// Tells the app when a page's video goes full screen.
const FULLSCREEN_JS = `(function(){
  if (window.__bitFs) return; window.__bitFs = true;
  function post(on){ try{ window.ReactNativeWebView.postMessage(JSON.stringify({__bitFullscreen:on})) }catch(e){} }
  function check(){ post(!!(document.fullscreenElement || document.webkitFullscreenElement)) }
  document.addEventListener('fullscreenchange', check);
  document.addEventListener('webkitfullscreenchange', check);
  document.addEventListener('webkitbeginfullscreen', function(){ post(true) }, true);
  document.addEventListener('webkitendfullscreen', function(){ post(false) }, true);
  // Tell the app while a video is playing, so the bars don't move under it.
  var playing = 0;
  function vid(){ try{ var n=0; document.querySelectorAll('video').forEach(function(v){ if(!v.paused && !v.ended && v.readyState>2 && v.offsetHeight>80) n++ }); if((n>0)!==(playing>0)){ playing=n; window.ReactNativeWebView.postMessage(JSON.stringify({__bitVideo:n>0})) } playing=n }catch(e){} }
  ['playing','pause','ended','emptied'].forEach(function(t){ document.addEventListener(t, vid, true) });
})();`

// Autoplay control (Settings → Media): 'off' pauses videos that start on
// their own, 'muted' lets them play without sound, 'on' leaves them alone.
const autoplayJS = (mode) => `(function(){
  if (window.__bitAutoplay) return; window.__bitAutoplay = true;
  var mode = ${JSON.stringify(mode)}, lastTouch = 0;
  ['touchstart','pointerdown','keydown','click'].forEach(function(t){ document.addEventListener(t, function(){ lastTouch = Date.now() }, true) });
  document.addEventListener('play', function(e){
    var v = e.target; if (!v || v.tagName !== 'VIDEO' && v.tagName !== 'AUDIO') return;
    if (Date.now() - lastTouch < 1500) return;
    if (mode === 'off') { try { v.pause() } catch(_){} }
    else if (mode === 'muted' && !v.muted) { v.muted = true }
  }, true);
})();`

const injectedJS = (autoplay) => `${FULLSCREEN_JS}\n${mediaPageJS()}\n${CAPTURE_DOWNLOADS_JS}\n${autoplay === 'on' ? '' : autoplayJS(autoplay)}\n${CAPTURE_LOGIN_JS}\ntrue;`

// Taps on phone, text, email and app links go straight to the app, whatever
// the page does with them (new window, frames, script navigation).
const EXTERNAL_LINKS_JS = `(function(){if(window.__bitExt)return;window.__bitExt=1;
document.addEventListener('click',function(e){try{var a=e.target&&e.target.closest&&e.target.closest('a[href]');if(!a)return;
var h=a.getAttribute('href')||'';if(!/^(tel|sms|smsto|mailto|geo|intent):/i.test(h)||!window.ReactNativeWebView)return;
e.preventDefault();e.stopImmediatePropagation();window.ReactNativeWebView.postMessage(JSON.stringify({__bitExternal:a.href||h}))}catch(_){}},true)})();`

const ORIGIN_ALL = ['*']

const PAUSE_MEDIA_JS = `document.querySelectorAll('video,audio').forEach(function(m){try{m.pause()}catch(e){}});true;`

const TRACKER_PAGE = /^https?:\/\/(www\.|m\.)?(imdb\.com\/title\/tt\d+|themoviedb\.org\/(movie|tv)\/\d+)/i

export default function App() {
  const [ready, setReady] = useState(false)
  const [fontsLoaded, fontError] = useFonts(PIXEL_FONTS)

  useEffect(() => {
    loadStore().then(() => {
      setReady(true)
      startSync()
      startDeviceLink()
      startPasswordSync()
      clearPrivateData() // private tabs from last time are forgotten
      setTimeout(warmSuggestions, 3000)
      installCrashHandler()
      initShields().catch(() => {})
      initPhishing().catch(() => {})
      setBackgroundPlay(getState().backgroundPlay !== false)
      restoreTor()
      startWatchers()
      startScreenTime()
    })
  }, [])

  return (
    <SafeAreaProvider style={{ backgroundColor: C.bg }}>
      {!ready || !(fontsLoaded || fontError) ? <View style={{ flex: 1, backgroundColor: C.bg }} /> : <Browser />}
    </SafeAreaProvider>
  )
}

function Browser() {
  useStore((s) => s.siteSettings)
  useStore((s) => s.kids)
  useStore((s) => s.shields?.siteOff)
  const aiEnabled = useStore((s) => s.aiEnabled)
  const textZoom = useStore((s) => s.textZoom || 100)
  const autoplay = useStore((s) => s.autoplay || 'muted')
  const activeSpace = useStore((s) => s.activeSpace || 'personal')
  const familyLinks = useStore((s) => s.familyLinks || {})
  const hideBarsOnScroll = useStore((s) => !!s.hideBarsOnScroll)
  const darkSites = useStore((s) => darkWith(s.darkSites))
  const shieldsJS = useShieldsScript()
  const shieldsOn = useStore((s) => s.shields?.enabled !== false)
  const insets = useSafeAreaInsets()
  const { width } = useWindowDimensions()
  const wide = width >= 700 // tablets and Chromebooks
  const [locked, setLocked] = useState(false) // private tabs hidden until fingerprint/face
  const [tabs, setTabs] = useState(restoredTabs)
  const [activeId, setActiveId] = useState(() => {
    const space = getState().activeSpace || 'personal'
    if (getState().startOnHome !== false) return tabs[tabs.length - 1].id
    const saved = tabs[getState().savedActive]
    if (saved && (saved.space || 'personal') === space) return saved.id
    const mine = tabs.filter((t) => (t.space || 'personal') === space)
    return (mine.length ? mine[mine.length - 1] : tabs[tabs.length - 1]).id
  })
  const [address, setAddress] = useState('')
  const [editing, setEditing] = useState(false)
  const [aiOpen, setAiOpen] = useState(false)
  const [aiRequest, setAiRequest] = useState(null)
  const [agentActive, setAgentActive] = useState(false)
  const [agentSteps, setAgentSteps] = useState([])
  const [tabsOpen, setTabsOpen] = useState(false)
  const [thumbs, setThumbs] = useState({})
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [downloadsOpen, setDownloadsOpen] = useState(false)
  const [appUpdate, setAppUpdate] = useState(null)
  const [barsHidden, setBarsHidden] = useState(false)
  const [fullscreen, setFullscreen] = useState(false)
  const fullscreenRef = useRef(false)
  fullscreenRef.current = fullscreen
  const [fillOffer, setFillOffer] = useState(null) // { tabId, login }
  const [otpOffer, setOtpOffer] = useState(null) // { tabId, id, issuer }
  const [trackOffer, setTrackOffer] = useState(null) // { tabId, found }
  const [updating, setUpdating] = useState(null) // update download progress 0–1
  const [tool, setTool] = useState(null) // which tool screen is open (import, backup, packages…)
  const [sendItem, setSendItem] = useState(null) // { tab } or { file } for the Send to… sheet
  const [routineDraft, setRoutineDraft] = useState(null)
  const [mediaOpen, setMediaOpen] = useState(false)
  const [pip, setPip] = useState(false)
  const mediaTab = useRef(null)
  const [kidsBlocked, setKidsBlocked] = useState(null)
  const [danger, setDanger] = useState(null) // { tabId, url, host, list }: phishing warning over the tab
  const [qr, setQr] = useState(null) // 'show' | 'scan'
  const [pressed, setPressed] = useState(null) // the link or image that was long-pressed
  const [voiceOpen, setVoiceOpen] = useState(false) // voice search from the home screen widget
  const [popup, setPopup] = useState(null) // { tabId, url }: a pop-up that opened without a tap
  const lastLoad = useRef({}) // tab id -> { url, at }: the last address asked for, so rewrites can't loop
  const crashes = useRef({}) // tab id -> when its page last crashed
  const stuckTimers = useRef({}) // tab id -> timer that ends a load nobody is answering
  const kids = useKids()
  useEffect(() => onPipChanged(setPip), [])
  useEffect(() => onMediaControl((a) => mediaTab.current && views.current[mediaTab.current]?.injectJavaScript(a === 'play' ? RESUME_JS : PAUSE_ALL_JS)), [])
  useEffect(() => onWatcherNotificationTap((url) => openTab(url)), [])
  // Saved Back histories: drop the ones of tabs that aren't open any more, and
  // when history is cleared (Android empties the open pages' lists itself).
  useEffect(() => {
    keepTabStates(tabsRef.current.filter((t) => !t.private).map((t) => t.key))
    return onTabStatesCleared(() => setTabs((list) => list.map((t) => (t.private ? t : { ...t, canGoBack: false, canGoForward: false }))))
  }, [])
  const [pdf, setPdf] = useState(null) // downloaded PDF open in the viewer
  // Android hands files it can't show (PDFs, attachments) to the app here,
  // with the page's sign-in cookies, instead of its own download manager.
  useEffect(() => {
    const tabSub = nativeWeb?.addListener?.('onOpenTab', (e) => {
      if (!e?.url) return
      // A pop-up for a phone number, email or app link (Google's Call button): open that app.
      if (!/^(https?|about|blob|data|javascript):/i.test(e.url)) return openExternal(e.url)
      logDownloadEvent('new window → tab', e.url)
      if (e.window) return openWindow(e)
      const from = tabsRef.current.find((t) => t.id === activeRef.current)
      openTab(e.url, { private: e.private ?? !!from?.private, opener: from?.id })
    })
    const pressSub = nativeWeb?.addListener?.('onLongPress', (e) => {
      if (String(e?.tab) === String(activeRef.current)) longPressed(e)
    })
    const popSub = nativeWeb?.addListener?.('onPopupBlocked', (e) => {
      if (/^https?:/i.test(e?.url || '')) setPopup({ tabId: activeRef.current, url: e.url })
    })
    const permSub = nativeWeb?.addListener?.('onSitePermission', ({ host, ...answers } = {}) => {
      const patch = Object.fromEntries(Object.entries(answers).filter(([k, v]) => ['camera', 'microphone', 'location'].includes(k) && ['allow', 'block'].includes(v)))
      if (host && Object.keys(patch).length) setSite(host, patch)
    })
    const sub = nativeWeb?.addListener?.('onDownload', (e) => {
      logDownloadEvent(`file from site (${e.mimetype || 'unknown type'})`, e.url)
      let filename = guessFilename(e.url, e.contentDisposition)
      if (/pdf/i.test(e.mimetype || '') && !/\.pdf$/i.test(filename)) filename += '.pdf'
      toast(`Opening ${filename}`)
      // The page isn't coming: this address was a file. A tab opened just for
      // it closes again, so you don't end up on an empty white page.
      const t = tabsRef.current.find((x) => e.tab && String(x.id) === e.tab) || tabsRef.current.find((x) => x.loading && (sameAddress(x.nav.uri, e.url) || sameAddress(x.url, e.url))) || tabsRef.current.find((x) => x.id === activeRef.current && x.loading)
      if (t) {
        stopWaiting(t.id)
        if (!t.shown && t.opener != null) closeTab(t.id)
      }
      startDownload({ url: e.url, token: e.token, filename, mimeType: e.mimetype || undefined, cookie: e.cookie, userAgent: e.userAgent, referer: e.pageUrl, private: !!e.private }).then(downloaded).catch(downloadFailed)
    })
    return () => {
      sub?.remove?.()
      tabSub?.remove?.()
      pressSub?.remove?.()
      popSub?.remove?.()
      permSub?.remove?.()
    }
  }, [])
  const [find, setFind] = useState(null) // { index, total } while the find bar is open
  const findQuery = useRef('')
  const [siteSheet, setSiteSheet] = useState(false)
  const [bookmarksOpen, setBookmarksOpen] = useState(false)
  const [historyOpen, setHistoryOpen] = useState(false)
  const [reader, setReader] = useState(null) // article shown in reader mode
  const quests = useQuests()
  useStore((s) => s.records.bookmarks) // so the menu's bookmark label updates
  useEffect(
    () =>
      onOpenPdf((item) => {
        setDownloadsOpen(false) // iPhone can't show a modal over another one
        setPdf(item)
      }),
    []
  )

  useEffect(() => {
    if (getState().checkUpdates) checkForAppUpdate().then(setAppUpdate)
    lockForDevice().catch(() => {})
    award('dailyVisit')
    track('streakDay')
    maybeWeeklyCheck()
      .then((r) => r?.newlyBreached?.length && Alert.alert('Password alert', `${r.newlyBreached.length} saved password(s) showed up in a data breach. Open Settings → Passwords and autofill → Password check.`))
      .catch(() => {})
    return onXpEvent(({ levelUp, level, newBadges, unlocked }) => {
      if (isDungeon()) return // LootCard announces it
      if (levelUp) toast(unlocked ? `Level ${level}! New in your world: ${unlocked.name}` : `Level up! You're level ${level}.`)
      else if (newBadges?.length) toast(`Badge unlocked: ${newBadges.map((b) => b.name || b.label || b.id || b).join(', ')}`)
    })
  }, [])

  const tabsRef = useRef(tabs)
  tabsRef.current = tabs
  const activeRef = useRef(activeId)
  activeRef.current = activeId
  const views = useRef({}) // tab id -> WebView
  const pageArea = useRef(null)
  const pending = useRef(new Map()) // script id -> { resolve, reject }
  const lastScrollY = useRef(0)

  const active = tabs.find((t) => t.id === activeId) || tabs[0]
  const patchTab = (id, patch) =>
    setTabs((list) => {
      const i = list.findIndex((t) => t.id === id)
      if (i < 0 || Object.keys(patch).every((k) => Object.is(list[i][k], patch[k]))) return list // nothing changed: don't redraw
      const next = [...list]
      next[i] = { ...list[i], ...patch }
      return next
    })

  // ---------- loading pages ----------

  // The page finished, failed or turned out to be a file.
  const stopWaiting = (id) => {
    clearTimeout(stuckTimers.current[id])
    delete stuckTimers.current[id]
    setProgress(id, null)
    patchTab(id, { loading: false })
  }
  // Something is happening. If nothing more is heard for a while, the bar
  // stops by itself, so the Reload button always comes back.
  const keepWaiting = (id) => {
    clearTimeout(stuckTimers.current[id])
    stuckTimers.current[id] = setTimeout(() => stopWaiting(id), 30000)
  }
  // Every page the app opens goes through here, also the one you're on already.
  const loadInTab = (id, url) => {
    const t = tabsRef.current.find((x) => x.id === id)
    if (!t) return
    lastLoad.current[id] = { url, at: Date.now() }
    delete historyWait.current[id]
    if (url === NEW_TAB_URL) {
      stopWaiting(id)
      forgetTabState(t.key) // starting over: the old pages don't come back
      return setTabs((list) => list.map((x) => (x.id === id ? { ...x, url, title: 'New tab', key: newTabKey(), nav: { uri: url, n: x.nav.n + 1 }, loading: false, error: null, canGoBack: false, canGoForward: false } : x)))
    }
    setProgress(id, 0.05)
    keepWaiting(id)
    const again = !!views.current[id] && t.url !== NEW_TAB_URL && sameAddress(t.url, url)
    setTabs((list) => list.map((x) => (x.id === id ? { ...x, url, loading: true, error: null, nav: again && !x.error ? x.nav : { uri: url, n: x.nav.n + 1 } } : x)))
    if (again && !t.error) return views.current[id].reload()
    // Android ignores an address the web view thinks it already shows (for
    // example after an error). If nothing starts, reload.
    if (again) {
      const n = (heard.current[id] = (heard.current[id] || 0) + 1)
      setTimeout(() => heard.current[id] === n && views.current[id]?.reload(), 1200)
    }
  }
  const heard = useRef({}) // tab id -> counter, bumped by every sign of life from its page
  const historyWait = useRef({}) // tab id -> { url, title } waiting to be saved once the page really loaded
  const reloadTab = (id) => {
    const t = tabsRef.current.find((x) => x.id === id)
    if (!t || t.url === NEW_TAB_URL) return
    loadInTab(id, t.error?.url || t.url)
  }
  const stopTab = (id) => {
    views.current[id]?.stopLoading()
    stopWaiting(id)
  }
  // Back: the previous page, then the tab that opened this one, then home.
  // Returns false when there's nowhere left to go.
  const goBackIn = (id) => {
    const t = tabsRef.current.find((x) => x.id === id)
    if (!t || t.url === NEW_TAB_URL) return false
    if (t.canGoBack && views.current[id]) {
      patchTab(id, { error: null })
      views.current[id].goBack()
      return true
    }
    if (t.opener != null && tabsRef.current.some((x) => x.id === t.opener) && !t.pinned) {
      closeTab(id) // lands on the opener
      return true
    }
    if (t.pinned || t.outside) return false
    loadInTab(id, homeUrl() === t.url ? NEW_TAB_URL : homeUrl())
    return true
  }

  const downloadFailed = (e) => Alert.alert('Download failed', e?.message || 'The file could not be saved.')
  const downloaded = (item) => {
    if (item?.status === 'failed') return downloadFailed({ message: item.error })
    if (item?.status !== 'done') return
    if (isPdf(item)) openPdf(item)
    else toast(`Downloaded ${item.filename}. Open it from Menu > Downloads.`)
  }

  // Kids mode and phishing checks for addresses the app opens itself.
  const checkUrl = (url) => {
    if (!isWeb(url)) return { url }
    const k = kidsCheck(url)
    if (k.blocked) return { kids: true }
    const next = k.redirect || url
    const risky = isDangerous(next)
    return risky ? { risky } : { url: cleanLink(next) }
  }

  const openTab = (url, opts) => {
    const ok = url ? checkUrl(url) : { url }
    const tab = newTab(ok.url || homeUrl(), opts)
    if (opts?.outside) tab.outside = true
    if (tab.loading) keepWaiting(tab.id)
    if (ok.risky) setTimeout(() => setDanger({ tabId: tab.id, url, ...ok.risky }), 0)
    if (ok.kids) setTimeout(() => setKidsBlocked({ tabId: tab.id, host: hostOf(url) }), 0)
    setTabs((list) => [...list, tab])
    // In the background it still loads: awake keeps its page alive.
    if (opts?.background) setAwake((a) => [...a.slice(-2), tab.id])
    else setActiveId(tab.id)
    if (!tab.private) emit('tab.opened')
    else if (!privateJarSupported && !warnedPrivate) {
      warnedPrivate = true
      Alert.alert('Private tab', "This phone's Android WebView is too old to give private tabs their own sign-ins, so they share sign-ins with your normal tabs. They still don't save history. Updating Android System WebView (Play Store) fixes this.")
    }
    play('tab')
    return tab.id
  }

  // A window a page opened (Android). It's already loading and keeps its link to
  // that page, so sign-in windows can report back; it only needs a tab.
  const openWindow = ({ url, window, private: priv, opener }) => {
    const from = tabsRef.current.find((t) => String(t.id) === String(opener)) || tabsRef.current.find((t) => t.id === activeRef.current)
    const ok = checkUrl(url)
    if (ok.risky || ok.kids) {
      nativeWeb.dropWindow(window)
      return openTab(url, { private: priv, opener: from?.id })
    }
    const tab = { ...newTab(url, { private: priv, opener: from?.id }), window, loading: isWeb(url) }
    if (tab.loading) keepWaiting(tab.id)
    if (!opener) setAiOpen(false) // from an AI app in the panel, which covers the tabs
    setTabs((list) => [...list, tab])
    setActiveId(tab.id)
    play('tab')
  }

  // Everything remembered about a tab goes with it.
  const dropTab = (id) => {
    clearTimeout(stuckTimers.current[id])
    setProgress(id, null)
    forgetTabState(tabsRef.current.find((t) => t.id === id)?.key)
    for (const m of [views, stuckTimers, lastLoad, crashes, heard, historyWait]) delete m.current[id]
    setThumbs(({ [id]: _gone, ...rest }) => rest)
  }

  const closeTab = (id) => {
    if (!tabsRef.current.find((t) => t.id === id)?.pinned) rememberClosed(tabsRef.current.find((t) => t.id === id))
    if (tabsRef.current.find((t) => t.id === id)?.pinned) return toast('Pinned tab: unpin it first to close it')
    const list = tabsRef.current.filter((t) => t.id !== id)
    if (tabsRef.current.find((t) => t.id === id)?.private && !list.some((t) => t.private)) setTimeout(clearPrivateData, 300)
    forgetAfterClose(id, list)
    dropTab(id)
    if (!list.length) {
      const t = newTab()
      setTabs([t])
      setActiveId(t.id)
      return
    }
    setTabs(list)
    const opener = tabsRef.current.find((t) => t.id === id)?.opener
    if (activeRef.current === id && list.some((t) => t.id === opener)) return setActiveId(opener)
    if (activeRef.current === id) {
      const space = getState().activeSpace || 'personal'
      const same = list.filter((t) => (t.space || 'personal') === space)
      setActiveId((same.length ? same : list)[(same.length ? same : list).length - 1].id)
    }
  }

  // Closes every private tab, or every normal tab in one Space, from the tab grid.
  const closeAllTabs = ({ private: priv = false, space } = {}) => {
    const goes = (t) => !t.pinned && !!t.private === priv && (priv || !space || (t.space || 'personal') === space)
    const closing = tabsRef.current.filter(goes)
    const keep = tabsRef.current.filter((t) => !goes(t))
    for (const t of closing) {
      if (!t.private && forgetsOnClose(t.url)) views.current[t.id]?.injectJavaScript(CLEAR_PAGE_STORAGE_JS)
      dropTab(t.id)
      rememberClosed(t)
    }
    if (!priv) setTimeout(() => announceForgotten(forgetClosedSites(keepUrls(keep))), 300)
    if (priv) setTimeout(clearPrivateData, 300)
    if (!priv && closing.length) {
      award('tabCleaned', closing.length)
      track('tabCleaned', closing.length)
    }
    if (!keep.length) keep.push(newTab())
    setTabs(keep)
    if (!keep.some((t) => t.id === activeRef.current)) setActiveId(keep[keep.length - 1].id)
  }

  // Clean links: drop tracking tags and skip AMP and redirect trackers
  // (Settings → Shields & privacy). Off where Shields are down.
  const cleanLink = (url) => {
    if (getState().cleanLinks === false || !/^https?:/i.test(url || '') || !siteShieldsOn(url)) return url
    const out = cleanUrl(url)
    if (out !== url) update((s) => (s.linksCleaned = (s.linksCleaned || 0) + 1))
    return out
  }

  const navigate = (id, url) => {
    const ok = checkUrl(url)
    if (ok.risky) return setDanger({ tabId: id, url, ...ok.risky })
    if (ok.kids) return setKidsBlocked({ tabId: id, host: hostOf(url) })
    loadInTab(id, ok.url)
  }

  // "Forget this site when I close it": once no open tab shows the site, its
  // cookies and storage are wiped (the page clears its own storage first).
  const keepUrls = (list) => list.filter((t) => !t.private).map((t) => t.url)
  const announceForgotten = (gone) => gone.length && toast(`Forgot ${gone.join(', ')}: signed out and cookies cleared`)
  const forgetAfterClose = (id, remaining) => {
    const t = tabsRef.current.find((x) => x.id === id)
    if (!t || t.private) return
    if (forgetsOnClose(t.url)) views.current[id]?.injectJavaScript(CLEAR_PAGE_STORAGE_JS)
    setTimeout(() => announceForgotten(forgetClosedSites(keepUrls(remaining))), 300)
  }
  useEffect(() => {
    // Sites left over from last time (the app was swiped away with them open).
    forgetClosedSites(keepUrls(tabsRef.current))
  }, [])

  // Pinned tabs stay put: they reopen every time and can't be closed by accident.
  const togglePin = (id) => {
    const t = tabsRef.current.find((x) => x.id === id)
    if (!t || t.private) return
    patchTab(id, { pinned: !t.pinned })
    if (!t.pinned) track('pinned')
    toast(t.pinned ? 'Unpinned' : 'Pinned: this tab stays open, even after closing the app')
  }

  // Save open tabs (not private ones) so they come back next time.
  const saveTabs = () => {
    const list = tabsRef.current.filter((t) => !t.private && /^https?:/i.test(t.url || ''))
    update((s) => {
      s.savedTabs = list.map((t) => ({ key: t.key, url: t.url, title: t.title, space: t.space || 'personal', pinned: !!t.pinned, group: t.group || null }))
      s.savedActive = Math.max(0, list.findIndex((t) => t.id === activeRef.current))
    })
  }
  useEffect(() => {
    const timer = setTimeout(saveTabs, 800)
    return () => clearTimeout(timer)
  }, [tabs.map((t) => `${t.id}|${t.url}|${t.pinned ? 1 : 0}|${t.space}|${t.private ? 1 : 0}`).join(','), activeId])

  // Spaces: each Space has its own tabs (and Bitter memory). Switching shows
  // that Space's tabs, opening a fresh one if it has none.
  const spaceTabs = tabs.filter((t) => (t.space || 'personal') === activeSpace)
  const switchSpace = (id) => {
    update((s) => (s.activeSpace = id))
    const mine = tabsRef.current.filter((t) => (t.space || 'personal') === id)
    if (mine.length) setActiveId(mine[mine.length - 1].id)
    else openTab(homeUrl(), { space: id })
  }

  // Panic button: close every private tab and wipe recent history.
  const panic = () => {
    const wipe = (minutes) => {
      const cutoff = minutes ? Date.now() - minutes * 60000 : new Date().setHours(0, 0, 0, 0)
      const gone = Object.values(getState().records.history).filter((r) => !r.deleted && (r.data?.visitedAt || r.updatedAt) >= cutoff)
      if (gone.length) putRecords('history', gone.map((r) => ({ id: r.id, data: null, deleted: true })))
      closeAllTabs({ private: true })
      clearTabStates()
      setThumbs({})
      toast('Private tabs closed and recent history wiped')
    }
    Alert.alert('Panic button', 'Close all private tabs and delete history from the last…', [
      { text: 'Cancel', style: 'cancel' },
      { text: '15 minutes', onPress: () => wipe(15) },
      { text: '1 hour', onPress: () => wipe(60) },
      { text: 'Today', onPress: () => wipe(0) },
    ])
  }

  // Private tab lock: private tabs need your fingerprint/face to show again
  // after you leave the app or come back to them from a normal tab.
  const unlockPrivate = async () => {
    if (await unlock('Unlock your private tabs').catch(() => false)) setLocked(false)
  }
  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => {
      if (st !== 'active') {
        flushCookies(true)
        saveTabs()
        flushStore()
      }
      if (st !== 'active' && getState().privateLock && tabsRef.current.some((t) => t.private)) setLocked(true)
    })
    return () => sub.remove()
  }, [])
  const prevPrivate = useRef(false)
  useEffect(() => {
    const isPriv = !!tabsRef.current.find((t) => t.id === activeId)?.private
    if (isPriv && !prevPrivate.current && getState().privateLock) setLocked(true)
    prevPrivate.current = isPriv
  }, [activeId])

  // Links opened from other apps (Bit Browser as the default browser) open as new tabs.
  useEffect(() => {
    const open = (url) => {
      const link = readAppLink(url)
      if (link) return openAppAction(link)
      if (!url || !/^https?:/i.test(url)) return
      // A home-screen shortcut: go back to its tab if it's still open.
      if (isHomeShortcut(url)) {
        const host = hostOf(url)
        const t = tabsRef.current.find((x) => !x.private && hostOf(x.url) === host)
        if (t) {
          if ((t.space || 'personal') !== (getState().activeSpace || 'personal')) update((s) => (s.activeSpace = t.space || 'personal'))
          return setActiveId(t.id)
        }
      }
      openTab(url, { outside: true })
    }
    Linking.getInitialURL().then(open).catch(() => {})
    const sub = Linking.addEventListener('url', (e) => open(e.url))
    return () => sub.remove()
  }, [])

  // The home screen widget's buttons and tapped download notifications. Other
  // apps can send these too (see src/app-links.js): nothing here deletes,
  // changes or sends anything.
  const openAppAction = ({ action, id }) => {
    for (const close of [setTabsOpen, setSettingsOpen, setMenuOpen, setDownloadsOpen, setBookmarksOpen, setHistoryOpen, setSiteSheet, setMediaOpen, setAiOpen]) close(false)
    setTool(null)
    for (const drop of [setPressed, setReader, setQr, setPdf]) drop(null)
    if (action === 'download') {
      setDownloadsOpen(true)
      findDownload(id).then((item) => {
        // Installing an app takes a tap on it in the list.
        if (item?.status !== 'done' || item.private || isAppFile(item)) return
        if (isPdf(item)) {
          setDownloadsOpen(false)
          openPdf(item)
        } else openDownload(item).catch(() => {})
      })
      return
    }
    const priv = action === 'private'
    if (priv && isKidsMode()) return
    // Again and again doesn't pile up empty tabs.
    const space = getState().activeSpace || 'personal'
    const empty = tabsRef.current.find((t) => t.url === NEW_TAB_URL && !!t.private === priv && (priv || (t.space || 'personal') === space))
    if (empty) setActiveId(empty.id)
    else openTab(priv ? homeUrl() : NEW_TAB_URL, { private: priv })
    if (action === 'voice') return setVoiceOpen(true)
    if (priv) return
    setAddress('')
    setTimeout(() => setEditing(true), 250) // once the screen is there, so the keyboard opens
  }

  // Long-press on a link or an image.
  const longPressed = (e) => {
    const target = readLongPress(e)
    const tab = tabsRef.current.find((t) => t.id === activeRef.current)
    if (target && tab && tab.url !== NEW_TAB_URL) setPressed({ ...target, private: target.private || !!tab.private, page: target.page || tab.url, tabId: tab.id })
  }
  const pressAction = (action, { link, image, text, page, private: priv, tabId }) => {
    const copy = (value, done) => Clipboard.setStringAsync(value).then(() => toast(done), () => toast("Couldn't copy that"))
    const open = (url, opts) => isWeb(url) && openTab(url, { private: priv, opener: tabId, ...opts })
    if (action === 'open') open(link)
    else if (action === 'background') open(link, { background: true }) && toast('Opened in a background tab')
    else if (action === 'private') open(link, { private: true })
    else if (action === 'copyLink') copy(link, 'Link copied')
    else if (action === 'copyText') copy(text, 'Text copied')
    else if (action === 'shareLink') Share.share({ message: link }).catch(() => {})
    else if (action === 'downloadLink') isWeb(link) && download(link, { referer: page, userAgent: BROWSER_UA, private: priv })
    else if (action === 'openImage') open(image)
    else if (action === 'copyImage') copy(image, 'Image address copied')
    else if (action === 'shareImage') Share.share({ message: image }).catch(() => {})
    else if (action === 'searchImage') isWeb(image) && open(imageSearchUrl(image))
    else if (action === 'saveImage') {
      // An image the page made itself only exists inside that page.
      if (/^blob:/i.test(image)) return views.current[tabId]?.injectJavaScript(fetchInPageJS(image, 'image'))
      saveMedia({ src: image }, page, { private: priv })
        .then((i) => (i?.status === 'failed' ? Alert.alert('Download failed', i.error) : toast('Image saved. Find it in Menu > Downloads.')))
        .catch(downloadFailed)
    }
  }

  // The browser API the shared AI agent drives.
  const browser = useMemo(
    () => ({
      tabs: () => tabsRef.current,
      activeId: () => activeRef.current,
      isLoading: (id) => !!tabsRef.current.find((t) => t.id === id)?.loading,
      navigate: (id, url) => navigate(id, url),
      goBack: (id) => tabsRef.current.find((t) => t.id === id)?.canGoBack && goBackIn(id),
      openTab: (url) => openTab(url),
      selectTab: (id) => setActiveId(id),
      run: async (id, script) => {
        // Bitter can read a sleeping tab: wake it and wait for its page.
        if (!views.current[id] && tabsRef.current.some((t) => t.id === id)) {
          patchTab(id, { loading: true })
          setAwake((a) => (a.includes(id) ? a : [...a.slice(-2), id]))
          for (let i = 0; i < 50 && (!views.current[id] || tabsRef.current.find((t) => t.id === id)?.loading !== false); i++) await new Promise((r) => setTimeout(r, 200))
        }
        return new Promise((resolve, reject) => {
          const view = views.current[id]
          if (!view) return reject(new Error(`Tab ${id} is not open.`))
          const rid = Crypto.randomUUID()
          pending.current.set(rid, { resolve, reject })
          const post = (body) => `window.ReactNativeWebView.postMessage(JSON.stringify(Object.assign({__pixel:${JSON.stringify(rid)}},${body})))`
          view.injectJavaScript(
            `(function(){try{var r=(${script});Promise.resolve(r).then(function(v){${post('{ok:true,v:v}')}},function(e){${post('{ok:false,e:String(e)}')}})}catch(e){${post('{ok:false,e:String(e)}')}}})();true;`
          )
          setTimeout(() => {
            if (pending.current.delete(rid)) reject(new Error('The page did not respond.'))
          }, 10000)
        })
      },
    }),
    []
  )

  // Hide/show the bars only on a deliberate scroll, never while a video
  // plays, and hold still briefly after each change so the page settles.
  const barsHiddenRef = useRef(false)
  const scrollRun = useRef(0)
  const barsLockedUntil = useRef(0)
  const videoPlaying = useRef(false)
  const showBars = (show) => {
    if (show === !barsHiddenRef.current) return
    if (!show && videoPlaying.current) return
    barsHiddenRef.current = !show
    barsLockedUntil.current = Date.now() + 600
    scrollRun.current = 0
    setBarsHidden(!show)
  }

  // Only the current tab and the three before it keep a live page. Older
  // normal tabs are put to sleep (no memory, no CPU) and reload where they
  // were when you come back. Private tabs stay live, since they can't be
  // restored. Hidden live tabs have their videos and sounds paused.
  const recent = useRef([])
  recent.current = [activeId, ...recent.current.filter((id) => id !== activeId && tabs.some((t) => t.id === id))].slice(0, 4)
  const [awake, setAwake] = useState([]) // sleeping tabs Bitter woke up to read
  const live = [...recent.current, ...awake]
  useEffect(() => {
    for (const [id, view] of Object.entries(views.current)) {
      if (Number(id) !== activeId) view?.injectJavaScript(PAUSE_MEDIA_JS)
    }
  }, [activeId])

  // A different tab starts with the bars showing.
  useEffect(() => {
    videoPlaying.current = false
    lastScrollY.current = 0
    showBars(true)
  }, [activeId])

  // Full-screen video: landscape, no app bars, no system bars. Restored on exit.
  const setVideoFullscreen = async (on) => {
    if (getState().fullscreenVideo === false) return
    setFullscreen(on)
    try {
      if (getState().rotateFullscreen !== false) {
        if (on) await ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.LANDSCAPE)
        else await lockForDevice()
      }
      if (Platform.OS === 'android') await NavigationBar.setVisibilityAsync(on ? 'hidden' : 'visible')
    } catch {}
  }

  const offerToSave = async (tab, login) => {
    if (tab.private || getState().offerToSavePasswords === false || !login?.password) return
    if (await hasLogin(login).catch(() => false)) return
    const host = hostOf(login.url)
    Alert.alert('Save password?', `Bit Browser can save the password for ${login.username || 'this account'} on ${host}. It's encrypted on this phone.`, [
      { text: 'Not now', style: 'cancel' },
      { text: 'Save', onPress: () => saveLogin(login).then(() => toast('Password saved')).catch(() => {}) },
    ])
  }

  // Offer a saved login, only for the site the tab is really on. The offer
  // remembers that site and goes away as soon as the tab leaves it.
  const offerLogin = async (id, url) => {
    const origin = originOf(url)
    if (!origin) return
    const list = await findLogins(url).catch(() => null)
    const now = tabsRef.current.find((t) => t.id === id)
    if (list?.length && now && originOf(now.url) === origin) setFillOffer({ tabId: id, login: list[0], origin })
  }

  const onMessage = (tab) => (event) => {
    tab = tabsRef.current.find((x) => x.id === tab.id) || tab
    const msg = checkMessage(event.nativeEvent.data, { pageUrl: tab.url, isMainFrame: event.nativeEvent.isMainFrame })
    if (!msg) return
    if (handleShieldsMessage(msg, tab.url)) return
    if (msg.__bitConsent) return
    if (msg.__bitDlLog) return logDownloadEvent(msg.__bitDlLog.what, msg.__bitDlLog.url, msg.__bitDlLog.page)
    // A label the page drew as a web page and asked to print: make it a PDF
    // and open it in the viewer (Print / Save / Share from there).
    if (msg.__bitPrintHtml) {
      const { html, base } = msg.__bitPrintHtml
      if (base && !isWeb(base)) return
      const withBase = /<base\s/i.test(html) ? html : html.replace(/<head[^>]*>/i, (m) => `${m}<base href="${String(base).replace(/"/g, '')}">`)
      toast('Making a PDF of your label…')
      savePageAsPdf(async () => ({ html: withBase, title: 'Shipping label', url: base })).catch((e) => Alert.alert('Label', e.message))
      return
    }
    if (msg.__bitMedia) {
      if (msg.__bitMedia.playing) mediaTab.current = tab.id
      reportMedia(msg.__bitMedia)
      if (msg.__bitMedia.video && tab.id === activeRef.current) setAutoPip(fullscreenRef.current && msg.__bitMedia.playing, msg.__bitMedia.w, msg.__bitMedia.h)
      return
    }
    // iPhone only; Android sends onLongPress itself.
    if (msg.__bitLongPress) return Platform.OS === 'ios' && tab.id === activeRef.current && longPressed({ image: msg.__bitLongPress.image, text: msg.__bitLongPress.text, page: tab.url })
    if (msg.__bitSleepEnded) return sleepEnded()
    if (msg.__bitExternal) return openExternal(msg.__bitExternal)
    if (msg.__bitPick !== undefined) {
      if (!msg.__bitPick) return
      addHidden(tab.url, msg.__bitPick.selector)
      return toast(msg.__bitPick.count > 1 ? `Hidden (${msg.__bitPick.count} like it). Undo in Menu → This site.` : 'Hidden for good on this site. Undo in Menu → This site.')
    }
    if (msg.__bitTrackingText) {
      const found = foundOnPage(msg.__bitTrackingText)
      if (found.length && tab.id === activeRef.current) setTrackOffer({ tabId: tab.id, found })
      return
    }
    if (msg.__bitClip) {
      addNote(msg.__bitClip)
      return toast('Saved to notes')
    }
    if (msg.__bitOtpFilled !== undefined) return toast(msg.__bitOtpFilled ? 'Code filled' : 'No code box found')
    if (msg.__bitAlias) return msg.__bitAlias.filled === false && toast('No email field found')
    // Files the page hands over (labels, invoices, blob: and data: downloads).
    if (msg.__bitFile) {
      if (msg.__bitFile.index === 0) toast(`Downloading ${msg.__bitFile.name}`)
      receiveChunk(msg, { private: !!tab.private })
        .then((item) => item && (item.status === 'failed' ? downloadFailed({ message: item.error }) : isPdf(item) ? openPdf(item) : toast(`Downloaded ${item.filename}. Open it from Menu > Downloads.`)))
        .catch(downloadFailed)
      return
    }
    if (msg.__bitDownload) {
      const d = msg.__bitDownload
      return download(d.url, { filename: d.filename || undefined, referer: d.referer, userAgent: d.userAgent, private: !!tab.private })
    }
    if (msg.__bitDownloadError) return Alert.alert('Download failed', msg.__bitDownloadError.message)
    if (msg.__bitFullscreen !== undefined) {
      if (tab.id !== activeRef.current && msg.__bitFullscreen) return
      setAutoPip(!!msg.__bitFullscreen)
      return setVideoFullscreen(!!msg.__bitFullscreen)
    }
    if (msg.__bitVideo !== undefined) {
      videoPlaying.current = !!msg.__bitVideo && tab.id === activeRef.current
      return
    }
    if (msg.__bitFind) return tab.id === activeRef.current && setFind(msg.__bitFind)
    if (msg.__bitPullRefresh) return reloadTab(tab.id)
    if (msg.__bitFilled !== undefined) return toast(msg.__bitFilled ? `Filled ${msg.__bitFilled} fields` : 'No address fields found on this page')
    if (msg.__bitPermission) {
      const { id, kinds, host } = msg.__bitPermission
      const answer = (allow, remember) => {
        if (remember) setSite(host, Object.fromEntries(kinds.map((k) => [k, allow ? 'allow' : 'block'])))
        views.current[tab.id]?.injectJavaScript(permissionReplyJS(id, allow))
      }
      return Alert.alert(`${host} wants your ${kinds.join(' and ')}`, 'You can change this later from Menu → This site.', [
        { text: 'Block', style: 'cancel', onPress: () => answer(false, true) },
        { text: 'Allow once', onPress: () => answer(true, false) },
        { text: 'Always allow', onPress: () => answer(true, true) },
      ], { cancelable: true, onDismiss: () => answer(false, false) })
    }
    if (msg.__bitLogin) return offerToSave(tab, msg.__bitLogin)
    if (msg.__bitNeedFill) {
      if (tab.private) return
      const totp = findTotpFor(tab.url)[0]
      if (totp) setOtpOffer({ tabId: tab.id, id: totp.id, issuer: totp.issuer, origin: originOf(tab.url) })
      return offerLogin(tab.id, tab.url)
    }
    const waiter = msg.__pixel && pending.current.get(msg.__pixel)
    if (!waiter) return
    pending.current.delete(msg.__pixel)
    msg.ok ? waiter.resolve(msg.v) : waiter.reject(new Error(msg.e))
  }

  const download = (url, extra = {}) => {
    logDownloadEvent('download', url)
    const risky = /^https?:/i.test(url) && isDangerous(url)
    if (risky) {
      return Alert.alert('Dangerous download blocked', `${risky.host} is on the ${risky.list} list of phishing and malware sites, so this file wasn't downloaded.`, [
        { text: 'OK', style: 'cancel' },
        { text: 'Download anyway', style: 'destructive', onPress: () => (allowOnce(risky.host), download(url, extra)) },
      ])
    }
    const filename = extra.filename || guessFilename(url)
    toast(`Downloading ${filename}`)
    startDownload({ url, ...extra, filename }).then(downloaded).catch(downloadFailed)
  }


  // When each tab was last looked at, for "Pick up where you left off".
  const usedAt = useRef({})
  useEffect(() => void (usedAt.current[activeId] = Date.now()), [activeId, active?.url])

  // Share open (non-private) tabs with your other devices, encrypted.
  useEffect(() => {
    const t = setTimeout(() => {
      const s = getState()
      putRecord('tabs', s.deviceId, {
        deviceName: s.deviceName,
        tabs: tabs.filter((x) => !x.private && /^https?:/.test(x.url)).map((x) => ({ title: x.title, url: x.url, space: x.space || 'personal', pinned: !!x.pinned, at: usedAt.current[x.id] || 0 })),
      })
    }, 3000)
    return () => clearTimeout(t)
  }, [tabs.map((t) => t.url).join('|'), activeId])

  const go = (text) => {
    setEditing(false)
    Keyboard.dismiss()
    const q = String(text || '').trim()
    if (q.startsWith('>')) {
      const r = firstResult(q, spaceTabs)
      if (r) runCommand(r.action, r.arg)
      return
    }
    if (!active.private && aiEnabled && (q.startsWith('?') || looksLikeQuestion(q))) {
      // Comet-style: results in the tab, AI answer in the panel.
      const question = q.replace(/^\?\s*/, '')
      navigate(active.id, searchFor(question, true))
      setAiOpen(true)
      setAiRequest({ input: question, search: true, includePage: false, nonce: Date.now() })
      return
    }
    const typed = typedAddress(q)
    if (typed?.guessed) {
      // We added https:// ourselves: if the site only has http, try that next.
      if (httpOnlyHost(typed.url)) return navigate(active.id, typed.url.replace(/^https:/, 'http:'))
      noteUpgrade(active.id, typed.url.replace(/^https:/, 'http:'), typed.url)
    }
    navigate(active.id, normalizeInput(q, aiEnabled))
  }

  const openUrl = (url) => {
    if (!isAllowedUrl(url)) return
    setAiOpen(false)
    openTab(url)
  }

  const openTabs = () => {
    // Open right away; the page snapshot for its card arrives a moment later.
    setTabsOpen(true)
    const id = activeRef.current
    // The engine draws pages on a layer of its own, which only it can take a picture of.
    const page = views.current[id]?.capture?.(360)
    if (page || pageArea.current)
      (page || captureRef(pageArea.current, { format: 'jpg', quality: 0.5, width: 360 }))
        .then((uri) => uri && setThumbs((t) => ({ ...t, [id]: uri })))
        .catch(() => {})
  }

  const takeOver = () => {
    setMenuOpen(false)
    if (!aiEnabled) return Alert.alert('AI is off', 'Turn on the AI slider at the top to let Bitter take over.')
    if (active.private) return Alert.alert('Private tab', 'Bitter is off in private tabs.')
    setAiOpen(true)
    setAiRequest({ mode: 'agent', nonce: Date.now() })
  }

  const explain = (text) => {
    const clean = String(text || '').trim().slice(0, 2000)
    if (!clean) return
    if (!aiEnabled) return Alert.alert('AI is off', 'Turn on the AI slider to ask Bitter.')
    if (active.private) return Alert.alert('Private tab', 'Bitter is off in private tabs.')
    setAiOpen(true)
    setAiRequest({ input: `Explain this simply: "${clean}"`, mode: 'ask', includePage: true, nonce: Date.now() })
  }

  // 128bit family: send a show or movie to 128bittracker.
  const addToTracker = () => {
    setMenuOpen(false)
    const q = new URLSearchParams({ title: active.title || '', url: active.url, source: 'bitbrowser' }).toString()
    Linking.openURL(`128bittracker://add?${q}`).catch(() => Alert.alert('128bittracker', "128bittracker isn't installed on this phone yet."))
  }

  // Phone numbers open the phone app with the number already typed in (you
  // press call). BitCaller instead only if chosen in Settings → 128bit family.
  const openTel = (url) => {
    let number = String(url).replace(/^tel:/i, '').split(/[;?]/)[0]
    try {
      number = decodeURIComponent(number)
    } catch {}
    number = number.replace(/[^\d+*#]/g, '')
    if (!number) return
    const viaLink = () => Linking.openURL(`tel:${number.replace(/#/g, '%23')}`).catch(() => Alert.alert('Call', `Couldn't open the phone app. The number is ${number}.`))
    const dial = () => {
      try {
        if (nativeWeb?.dial?.(number)) return
      } catch {}
      viaLink()
    }
    if (getState().callWith !== 'bitcaller') return dial()
    Linking.openURL(`bitcaller://call?number=${encodeURIComponent(number)}`).catch(dial)
  }

  // Links for other apps: phone numbers, texts, email, maps and Android
  // "intent:" links (Google uses these for Call and Directions buttons).
  const openExternal = (url) => {
    const u = String(url || '')
    logDownloadEvent('app link', u.slice(0, 200)) // shows in Downloads → troubleshooting log
    if (/^tel:/i.test(u)) return openTel(u)
    if (nativeWeb?.openAppLink) {
      let res = null
      try {
        res = nativeWeb.openAppLink(u)
      } catch {}
      if (res?.opened) return
      if (/^https?:/i.test(res?.fallback || '')) return navigate(activeRef.current, res.fallback)
      return toast('No app on this phone opens that link')
    }
    if (/^intent:/i.test(u)) {
      const m = u.match(/^intent:(\/\/[^#]*)?#Intent;(.*?)(;end;?)?$/i)
      const extras = {}
      for (const part of (m?.[2] || '').split(';')) {
        const i = part.indexOf('=')
        if (i > 0) extras[part.slice(0, i)] = part.slice(i + 1)
      }
      const scheme = extras.scheme
      const rest = m?.[1] || ''
      let fallback = extras['S.browser_fallback_url']
      try {
        fallback = fallback && decodeURIComponent(fallback)
      } catch {}
      if (scheme && /^tel$/i.test(scheme)) return openTel(`tel:${rest.replace(/^\/\//, '')}`)
      const target = scheme ? `${scheme}:${rest}` : ''
      const useFallback = () => {
        if (fallback && /^https?:/i.test(fallback)) return openTab(fallback)
        if (/^https?:\/\//i.test(target)) openTab(target)
      }
      if (!target || /^(https?|javascript|file|content):/i.test(target)) return useFallback()
      return Linking.openURL(target).catch(useFallback)
    }
    Linking.openURL(u).catch(() => toast("No app on this phone opens that link"))
  }

  const reopenClosed = () => {
    const item = popClosed(getState().activeSpace || 'personal')
    if (!item) return toast('No closed tabs to reopen')
    openTab(item.url, { space: item.space })
  }

  const openReader = async () => {
    setMenuOpen(false)
    const article = await browser.run(active.id, READER_JS).catch(() => null)
    if (!isReadable(article)) return Alert.alert('Reader mode', "This page doesn't have an article to show in reader mode.")
    setReader(article)
    track('articleRead')
    award('articleFinished')
  }

  const toggleBookmark = () => {
    setMenuOpen(false)
    const id = isBookmarked(active.url)
    if (id) {
      removeBookmark(id)
      toast('Bookmark removed')
    } else {
      addBookmark({ url: active.url, title: active.title })
      track('bookmarked')
      toast('Bookmarked')
    }
  }

  const readLater = async () => {
    setMenuOpen(false)
    const article = await browser.run(active.id, READER_JS).catch(() => null)
    await saveForLater({ url: active.url, title: active.title, article: isReadable(article) ? article : null })
    toast('Saved to your reading list')
  }

  // Block an element: tap the annoying part of the page to hide it for good.
  const startPicker = () => {
    setMenuOpen(false)
    if (!/^https?:/i.test(active.url || '')) return
    views.current[active.id]?.injectJavaScript(PICKER_JS)
  }

  // Add to home screen: the site gets its own icon that opens it in Bit Browser.
  const pinToHome = async () => {
    setMenuOpen(false)
    const t = active
    if (!/^https?:/i.test(t.url || '')) return
    const res = await addToHomeScreen({ url: t.url, title: t.title, run: (code) => browser.run(t.id, code) }).catch(() => 'failed')
    if (res === 'asked') toast('Tap ADD to put it on your home screen')
    else if (res === 'unsupported') Alert.alert('Add to home screen', "This phone's home screen app doesn't let other apps add icons. Try Bookmarks or pinning the tab instead.")
    else Alert.alert('Add to home screen', "Couldn't add the icon. Try again.")
  }

  // Mobile / desktop view for this site (remembered per site).
  const toggleDesktop = () => {
    setMenuOpen(false)
    if (!/^https?:/i.test(active.url || '')) return
    const on = !getSite(active.url).desktop
    setSite(active.url, { desktop: on })
    toast(on ? 'Desktop view: pinch to zoom in' : 'Mobile view')
    setTimeout(() => reloadTab(active.id), 50)
  }

  // One full-screen page closes before the Send to… sheet opens over the browser.
  const sendFile = (d) => {
    setPdf(null)
    setDownloadsOpen(false)
    setTimeout(() => setSendItem({ file: { path: d.path, filename: d.filename } }), 250)
  }

  // Suggestions under the address bar.
  const suggestTabs = useMemo(
    () => tabs.filter((t) => !!t.private === !!active.private && /^https?:/i.test(t.url || '')).map((t) => ({ id: t.id, url: t.url, title: t.title, private: t.private })),
    [tabs, active.private]
  )
  const pickSuggestion = (p) => {
    Keyboard.dismiss()
    setEditing(false)
    setAddress('')
    if (p.type === 'tab') setActiveId(p.id)
    else navigate(active.id, p.type === 'open' ? p.url : searchFor(p.text, aiEnabled))
  }

  // Command bar: type ">" in the address bar.
  const runCommand = (id, arg) => {
    setEditing(false)
    setAddress('')
    const open = (fn) => () => fn()
    const map = {
      tab: () => setActiveId(arg),
      open: () => openTab(arg),
      settings: () => setSettingsOpen(true),
      newTab: () => openTab(homeUrl()),
      newPrivateTab: () => !isKidsMode() && openTab(homeUrl(), { private: true }),
      find: () => setFind({ index: 0, total: 0 }),
      reader: openReader,
      readLater,
      translate: () => (aiEnabled ? (setAiOpen(true), setAiRequest(translateRequest())) : navigate(active.id, translateUrl(active.url))),
      print: () => printPage(() => browser.run(active.id, GET_HTML_SCRIPT)).catch((e) => Alert.alert('Print', e.message)),
      savePdf: () => savePageAsPdf(() => browser.run(active.id, GET_HTML_SCRIPT)).catch((e) => Alert.alert('Save as PDF', e.message)),
      pin: () => togglePin(active.id),
      bookmark: toggleBookmark,
      saveNote: () => views.current[active.id]?.injectJavaScript(CLIP_JS),
      askBitter: () => setAiOpen(true),
      takeOver,
      packages: () => setTool('packages'),
      shipping: () => setTool('shipping'),
      devices: () => setTool('devices'),
      sendTab: () => canSend(active) && setSendItem({ tab: active }),
      routines: () => aiEnabled && !isKidsMode() && setTool('routines'),
      notes: () => setTool('notes'),
      readingList: () => setTool('reading'),
      bookmarks: () => setBookmarksOpen(true),
      history: () => setHistoryOpen(true),
      downloads: () => setDownloadsOpen(true),
      reopenClosed,
      thisSite: () => setSiteSheet(true),
      qr: () => setQr('show'),
      scanQr: () => setQr('scan'),
      hideElement: () => startPicker(),
      homeScreen: () => pinToHome(),
      desktopSite: toggleDesktop,
      fillBusiness: () => getState().businessProfile && views.current[active.id]?.injectJavaScript(fillBusinessJS(getState().businessProfile)),
      backup: () => setTool('backup'),
      panic,
    }
    ;(map[id] || open(() => {}))()
  }

  const gestures = useBottomBarGestures({
    onPrevTab: () => setActiveId(neighbourTab(spaceTabs, active.id, -1)),
    onNextTab: () => setActiveId(neighbourTab(spaceTabs, active.id, 1)),
    onShowTabs: openTabs,
  })

  const toggleAI = (on) => {
    setAIEnabled(on)
    if (!on) {
      setAiOpen(false)
      setAgentActive(false)
    }
  }

  const stopAgent = () => {
    session.stop()
    setAgentActive(false)
  }

  // Page callbacks for TabView. The object never changes identity, so tabs
  // only re-render when their own data changes; the functions always see the
  // latest state.
  const handlers = useRef({}).current
  Object.assign(handlers, {
    go: (id, text) => go(text),
    search: () => {
      setAddress('')
      setEditing(true)
    },
    navigate: (id, url) => navigate(id, url),
    pinnedTabs: () => tabsRef.current.filter((x) => x.pinned && !x.private),
    select: (id) => setActiveId(id),
    quests: () => quests,
    ref: (id, r) => {
      if (r) views.current[id] = r
      else delete views.current[id]
    },
    explain,
    note: (t, text) => {
      if (!String(text || '').trim()) return
      addNote({ text, url: t.url, title: t.title })
      toast('Saved to notes')
    },
    onMessage: (t, e) => onMessage(t)(e),
    onScroll: (t, e) => {
      if (t.id !== activeRef.current || !getState().hideBarsOnScroll) return
      const y = e.nativeEvent.contentOffset?.y || 0
      const dy = y - lastScrollY.current
      lastScrollY.current = y
      if (Date.now() < barsLockedUntil.current) return
      if (y < 24) return showBars(true)
      // Count the scroll in one direction; a change of direction starts over.
      scrollRun.current = Math.sign(dy) === Math.sign(scrollRun.current) ? scrollRun.current + dy : dy
      if (scrollRun.current > 140) showBars(false)
      else if (scrollRun.current < -70) showBars(true)
    },
    shouldStart: (req, tab) => {
      const t = tabsRef.current.find((x) => x.id === tab.id) || tab
      const d = decide(req, { kidsCheck, upgradeUrl, isDangerous, cleanLink, isBlocked, looksLikeDownload, nativeDownloads, last: lastLoad.current[t.id], now: Date.now(), pageUrl: t.url })
      if (d.action === 'allow') {
        if (d.url) {
          // Show that the tap worked right away, not when the site answers.
          lastLoad.current[t.id] = { url: d.url, at: Date.now() }
          setTimeout(() => {
            setProgress(t.id, 0.05)
            keepWaiting(t.id)
            patchTab(t.id, { loading: true })
          }, 0)
        }
        return true
      }
      // Android's engine can go on to the better address by itself. Asking for it
      // again would lose a form that's being sent.
      if (hasGecko && (d.action === 'upgrade' || (d.action === 'load' && !kidsCheck(req.url).redirect))) {
        if (d.action === 'upgrade') noteUpgrade(t.id, d.from, d.url)
        lastLoad.current[t.id] = { url: d.url, at: Date.now() }
        nativeWeb.moveLoad(req.url, d.url)
        return true
      }
      // Answer the web view first (it waits for us), then do the work.
      setTimeout(() => {
        if (d.action === 'load') loadInTab(t.id, d.url)
        else if (d.action === 'upgrade') {
          noteUpgrade(t.id, d.from, d.url)
          loadInTab(t.id, d.url)
        } else if (d.action === 'kids') setKidsBlocked({ tabId: t.id, host: hostOf(d.url) })
        else if (d.action === 'danger') setDanger({ tabId: t.id, url: d.url, ...d.risky })
        else if (d.action === 'external') externalFromPage(t, d)
        else if (d.action === 'fetch') views.current[t.id]?.injectJavaScript(fetchInPageJS(d.url))
        else if (d.action === 'download') {
          // Fetch it from inside the page first so the site's sign-in comes along
          // (e.g. Shippo labels); the page hands it back for a normal download if
          // it isn't allowed to read it.
          const view = views.current[t.id]
          if (view && isWeb(t.url)) view.injectJavaScript(fetchInPageJS(d.url))
          else download(d.url, { private: !!t.private })
        }
      }, 0)
      return false
    },
    download,
    closeWindow: (t) => tabsRef.current.some((x) => x.id === t.id) && closeTab(t.id),
    onNav: (t, nav) => {
      const cur = tabsRef.current.find((x) => x.id === t.id)
      if (!cur || !nav.url) return
      const moved = originOf(cur.url) !== originOf(nav.url)
      if (moved) {
        const gone = (o) => (o?.tabId === t.id ? null : o)
        setFillOffer(gone)
        setOtpOffer(gone)
        setTrackOffer(gone)
      }
      patchTab(t.id, { url: nav.url, title: nav.title || nav.url, canGoBack: nav.canGoBack, canGoForward: nav.canGoForward })
      if (!t.private) noteVisit(nav.url)
      if (!nav.loading && !t.private && isWeb(nav.url)) {
        // Android reports "finished" just before an error, so wait a moment:
        // pages that failed don't belong in history.
        const entry = { url: nav.url, title: nav.title }
        const waiting = !!historyWait.current[t.id]
        historyWait.current[t.id] = entry
        if (!waiting)
          setTimeout(() => {
            const e = historyWait.current[t.id]
            delete historyWait.current[t.id]
            if (e) addHistory(e.url, e.title)
          }, 700)
      }
    },
    onProgress: (t, value) => {
      heard.current[t.id] = (heard.current[t.id] || 0) + 1
      if (value >= 1) return stopWaiting(t.id)
      setProgress(t.id, Math.max(0.05, value))
      keepWaiting(t.id)
    },
    onLoadStart: (t, e) => {
      const { url, loading } = e.nativeEvent
      heard.current[t.id] = (heard.current[t.id] || 0) + 1
      // Safety net for loads that skip the check above (restored tabs, redirects).
      const risky = isDangerous(url)
      if (risky) {
        stopTab(t.id)
        setDanger({ tabId: t.id, url, ...risky })
        return
      }
      if (kidsCheck(url).blocked) {
        stopTab(t.id)
        setKidsBlocked({ tabId: t.id, host: hostOf(url) })
        return
      }
      // A page changing its own address (no real load) also lands here.
      if (loading) {
        patchTab(t.id, { loading: true })
        keepWaiting(t.id)
        if (t.id === activeRef.current && fullscreenRef.current) setVideoFullscreen(false)
      }
      const js = siteScript(url)
      if (js) views.current[t.id]?.injectJavaScript(js)
    },
    onError: (t, e) => {
      const { url, description, code } = e.nativeEvent
      delete historyWait.current[t.id]
      const http = fallbackFor(t.id, url, description, code)
      if (http) return loadInTab(t.id, http)
      const { kind, ignore } = classifyError({ code, description }, { tor: !!getState().torMode })
      stopWaiting(t.id)
      if (!ignore) patchTab(t.id, { error: { kind, url, at: Date.now() } })
    },
    // Android closed this page's engine to free memory, or it crashed. The
    // web view can't be used again, so the tab gets a new one.
    onCrash: (t) => {
      const again = Date.now() - (crashes.current[t.id] || 0) < 30000
      crashes.current[t.id] = Date.now()
      if (t.id === activeRef.current && fullscreenRef.current) setVideoFullscreen(false)
      stopWaiting(t.id)
      delete views.current[t.id]
      recent.current = recent.current.filter((id) => id === activeRef.current || id !== t.id)
      setTabs((list) => list.map((x) => (x.id === t.id ? { ...x, gen: x.gen + 1, canGoBack: false, canGoForward: false, loading: false, error: again ? { kind: 'crashed', url: x.url, at: Date.now() } : null } : x)))
    },
    onLoadEnd: (t, e) => {
      const { url, code } = e.nativeEvent
      if (code !== undefined) return // the end of a failed load; onError has it
      clearUpgrade(t.id)
      stopWaiting(t.id)
      patchTab(t.id, { error: null, shown: true })
      const run = (js) => js && views.current[t.id]?.injectJavaScript(js)
      run(siteSpeedJS(url))
      run(hiddenElementsJS(url))
      if (getState().cleanLinks !== false && siteShieldsOn(url)) run(DE_AMP_JS)
      // Sites set to "always translate".
      if (!t.private && t.id === activeRef.current && getSite(url).translate) {
        if (getState().aiEnabled) {
          setAiOpen(true)
          setAiRequest(translateRequest())
        }
      }
      run(siteScript(url))
      notePageLoaded(url)
      lastScrollY.current = 0
      if (t.private) return
      flushCookies()
      // Offer the saved password only where there's a box to put it in.
      browser.run(t.id, HAS_LOGIN_FIELD_JS).then((has) => has && offerLogin(t.id, url), () => {})
      run(DETECT_TRACKING_JS)
    },
  })

  // A page asked for another app. A tap goes straight there; without one you
  // get asked, so an ad can't throw you out of the browser. Phone numbers
  // only ever fill in the dialer, so those always go through.
  const lastExternal = useRef(0)
  const externalFromPage = (t, { url, asked }) => {
    if (Date.now() - lastExternal.current < 1200) return
    lastExternal.current = Date.now()
    if (t.id !== activeRef.current) return
    if (asked !== false || /^tel:/i.test(url)) return openExternal(url)
    Alert.alert('Open another app?', `${hostOf(t.url) || 'This page'} wants to open another app.`, [
      { text: 'Stay here', style: 'cancel' },
      { text: 'Open', onPress: () => openExternal(url) },
    ])
  }

  // Android's Back button and swipe.
  const onBack = useRef(null)
  onBack.current = () => {
    const t = tabsRef.current.find((x) => x.id === activeRef.current)
    if (fullscreenRef.current) {
      views.current[t.id]?.injectJavaScript('try{document.exitFullscreen&&document.exitFullscreen()}catch(e){};true;')
      setVideoFullscreen(false)
      return true
    }
    if (editing) {
      Keyboard.dismiss()
      setEditing(false)
      return true
    }
    if (find) {
      closeFind()
      return true
    }
    if (aiOpen) {
      setAiOpen(false)
      return true
    }
    if (danger?.tabId === t.id) {
      leaveDanger()
      return true
    }
    if (kidsBlocked?.tabId === t.id) {
      setKidsBlocked(null)
      return true
    }
    if (locked && t.private) return false
    return goBackIn(t.id)
  }
  // Opening the menu, tabs or Bitter puts the address box away. Left focused, Android
  // opens the keyboard again, over the bottom buttons, when you come back.
  useEffect(() => {
    if (!menuOpen && !tabsOpen && !aiOpen) return
    Keyboard.dismiss()
    setEditing(false)
  }, [menuOpen, tabsOpen, aiOpen])
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => !!onBack.current?.())
    return () => sub.remove()
  }, [])
  const leaveDanger = () => {
    const t = tabsRef.current.find((x) => x.id === danger?.tabId)
    setDanger(null)
    // The dangerous page may already be on screen underneath; never show it.
    if (t && sameAddress(t.url, danger.url) && !goBackIn(t.id)) loadInTab(t.id, NEW_TAB_URL)
  }
  const closeFind = () => {
    views.current[active.id]?.injectJavaScript(clearFindJS)
    findQuery.current = ''
    setFind(null)
  }

  // Leaving a tab ends its full-screen video, or the bars would stay hidden.
  useEffect(() => {
    if (fullscreenRef.current) setVideoFullscreen(false)
  }, [activeId])

  // Android asks camera/microphone/location questions; tell it the answers so far.
  const siteSettings = getState().siteSettings
  useEffect(() => {
    if (!nativePermissions) return
    try {
      nativeWeb.setSitePermissions(JSON.stringify(Object.fromEntries(Object.entries(siteSettings || {}).map(([h, v]) => [h, { camera: v.camera, microphone: v.microphone, location: v.location }]))))
    } catch {}
  }, [siteSettings])

  // Offline page: open it by itself once the internet is back.
  const offlineUrl = active.error?.kind === 'offline' && !active.private ? active.error.url : null
  useEffect(() => {
    if (!offlineUrl) return
    const id = active.id
    const timer = setInterval(() => {
      if (AppState.currentState !== 'active') return
      fetch(originOf(offlineUrl), { method: 'HEAD', credentials: 'omit' }).then(
        () => tabsRef.current.find((t) => t.id === id)?.error?.kind === 'offline' && reloadTab(id),
        () => {}
      )
    }, 5000)
    return () => clearInterval(timer)
  }, [offlineUrl, active.id])

  // Something went wrong with the saved bookmarks, notes and tabs: say so.
  useEffect(() => {
    let told = null
    const check = () => {
      const p = storeProblem()
      if (!p || p.kind === told) return
      told = p.kind
      const title = { recovered: 'Your info was recovered', writeFailed: "Couldn't save" }[p.kind] || "Couldn't read your saved info"
      // Start fresh keeps the old data on the phone, untouched.
      const fresh = storeReadOnly() ? [{ text: 'Start fresh', style: 'destructive', onPress: startFreshStore }] : []
      Alert.alert(title, p.message, [{ text: 'OK' }, ...fresh])
    }
    check()
    return onStoreChange(check)
  }, [])

  const isPrivate = active.private
  const accent = isPrivate ? C.purple : agentActive ? C.pink : C.teal
  const onWeb = isWeb(active.url)
  const onHome = active.url === NEW_TAB_URL
  const blocked = useBlockedCount(active.url)
  const pageError = active.error
  // The new tab page draws its own sky and search box right up to the top edge.
  const barShown = !fullscreen && !barsHidden && (!onHome || editing)
  const pageLock = editing || menuOpen || settingsOpen || tabsOpen || !!tool || downloadsOpen || bookmarksOpen || historyOpen || mediaOpen || siteSheet || aiOpen || !!qr || !!reader || !!pdf

  // One offer at a time: sign-in help first, then packages, then updates.
  const offer =
    fillOffer?.tabId === active.id
      ? { icon: 'key', text: `Fill your password for ${hostOf(fillOffer.origin)}?`, sub: fillOffer.login.username, action: 'Fill', onClose: () => setFillOffer(null), onAction: () => (views.current[fillOffer.tabId]?.injectJavaScript(autofillJS(fillOffer.login.username, fillOffer.login.password, fillOffer.origin)), setFillOffer(null)) }
      : otpOffer?.tabId === active.id
        ? { icon: 'twofa', text: `Fill your 2FA code on ${hostOf(otpOffer.origin)}?`, sub: otpOffer.issuer, action: 'Fill', onClose: () => setOtpOffer(null), onAction: () => currentCode(otpOffer.id).then((c) => c && views.current[otpOffer.tabId]?.injectJavaScript(otpFillJS(c, otpOffer.origin))).finally(() => setOtpOffer(null)) }
        : popup?.tabId === active.id
          ? { icon: 'shield', tone: 'amber', text: 'Pop-up blocked', sub: hostOf(popup.url), action: 'Open', onClose: () => setPopup(null), onAction: () => (openTab(popup.url, { private: !!active.private, opener: active.id }), setPopup(null)) }
        : trackOffer?.tabId === active.id
          ? {
              icon: 'packages', tone: 'amber', text: trackOffer.found.length > 1 ? `Track ${trackOffer.found.length} packages?` : 'Track this package?', action: 'Track', onClose: () => setTrackOffer(null),
              onAction: () => {
                trackOffer.found.forEach((x) => addPackage({ number: x.number, carrier: x.carrier, fromUrl: active.url }))
                toast('Added to Packages (Menu, Packages)')
                setTrackOffer(null)
              },
            }
          : appUpdate
            ? {
                icon: 'update', tone: 'amber', text: `Bit Browser ${appUpdate.version} is ready`, action: updating == null ? 'Update' : undefined, progress: updating ?? undefined, onClose: updating == null ? () => setAppUpdate(null) : undefined,
                onAction: () => {
                  if (Platform.OS !== 'android') return Linking.openURL(appUpdate.url)
                  setUpdating(0)
                  downloadAndInstallUpdate(appUpdate, setUpdating)
                    .catch((e) => Alert.alert('Update', e.message))
                    .finally(() => setUpdating(null))
                },
              }
            : null

  const translatePage = () => {
    if (aiEnabled && !isPrivate) {
      setAiOpen(true)
      setAiRequest(translateRequest())
    } else navigate(active.id, translateUrl(active.url))
  }
  const fillBusiness = () => {
    const profile = getState().businessProfile
    if (profile) views.current[active.id]?.injectJavaScript(fillBusinessJS(profile))
    else Alert.alert('Business details', 'Add your business details first in Settings, Passwords and autofill, Business details.')
  }
  const saveHtml = (fn, title) => fn(() => browser.run(active.id, GET_HTML_SCRIPT)).catch((e) => Alert.alert(title, e.message))
  // MenuSheet closes itself before it calls onPress, and skips falsy items.
  const menu = [
    onWeb && {
      title: 'This page',
      items: [
        !isPrivate && { id: 'bookmark', label: isBookmarked(active.url) ? 'Bookmarked' : 'Bookmark', icon: 'star', active: isBookmarked(active.url), onPress: toggleBookmark },
        { id: 'share', label: 'Share', icon: 'share', onPress: () => Share.share({ message: active.url }) },
        { id: 'find', label: 'Find', icon: 'find', onPress: () => setFind({ index: 0, total: 0 }) },
        { id: 'reader', label: 'Reader', icon: 'reader', onPress: openReader },
        { id: 'translate', label: 'Translate', icon: 'translate', onPress: translatePage },
        { id: 'later', label: 'Read later', icon: 'later', onPress: readLater },
        canSend(active) && { id: 'send', label: 'Send to device', icon: 'send', onPress: () => setSendItem({ tab: active }) },
        { id: 'desktop', label: 'Desktop site', icon: 'desktop', active: !!getSite(active.url).desktop, onPress: toggleDesktop },
        { id: 'site', label: 'This site', icon: 'site', onPress: () => setSiteSheet(true) },
        !isPrivate && { id: 'pin', label: active.pinned ? 'Unpin tab' : 'Pin tab', icon: 'pin', active: !!active.pinned, onPress: () => togglePin(active.id) },
        !isPrivate && { id: 'hide', label: 'Hide part', icon: 'hide', onPress: startPicker },
        { id: 'clip', label: 'Save to notes', icon: 'clip', onPress: () => views.current[active.id]?.injectJavaScript(CLIP_JS) },
        { id: 'watch', label: 'Watch page', icon: 'eye', onPress: () => setTool('watchers') },
        { id: 'pdf', label: 'Save as PDF', icon: 'pdf', onPress: () => saveHtml(savePageAsPdf, 'Save as PDF') },
        { id: 'print', label: 'Print', icon: 'print', onPress: () => saveHtml(printPage, 'Print') },
        { id: 'qr', label: 'QR code', icon: 'qr', onPress: () => setQr('show') },
        { id: 'media', label: 'Media', icon: 'headphones', onPress: () => setMediaOpen(true) },
        { id: 'alias', label: 'Hide email', icon: 'alias', onPress: () => setTool('aliases') },
        { id: 'business', label: 'Fill details', icon: 'briefcase', onPress: fillBusiness },
        !isPrivate && homeScreenSupported() && { id: 'addhome', label: 'Add to home', icon: 'addhome', onPress: pinToHome },
        familyLinks.tracker !== false && TRACKER_PAGE.test(active.url) && { id: 'tracker', label: '128bitTracker', icon: 'tv', onPress: addToTracker },
      ],
    },
    {
      title: 'Your things',
      items: [
        { id: 'bookmarks', label: 'Bookmarks', icon: 'bookmarks', onPress: () => setBookmarksOpen(true) },
        { id: 'history', label: 'History', icon: 'history', onPress: () => setHistoryOpen(true) },
        { id: 'downloads', label: 'Downloads', icon: 'downloads', onPress: () => setDownloadsOpen(true) },
        { id: 'reading', label: 'Reading list', icon: 'readinglist', onPress: () => setTool('reading') },
        { id: 'notes', label: 'Notes', icon: 'notes', onPress: () => setTool('notes') },
        { id: 'packages', label: 'Packages', icon: 'packages', onPress: () => setTool('packages') },
        { id: 'devices', label: 'Devices', icon: 'devices', onPress: () => setTool('devices') },
        { id: 'shipping', label: 'Shipping desk', icon: 'print', onPress: () => setTool('shipping') },
        { id: 'reopen', label: 'Reopen tab', icon: 'undo', onPress: reopenClosed },
        { id: 'scan', label: 'Scan QR', icon: 'scan', onPress: () => setQr('scan') },
      ],
    },
    {
      title: 'Bit Browser',
      items: [
        aiEnabled && !isKidsMode() && { id: 'takeover', label: 'Bitter drives', icon: 'takeover', onPress: takeOver },
        aiEnabled && !isKidsMode() && { id: 'routines', label: 'Routines', icon: 'routines', onPress: () => setTool('routines') },
        { id: 'ai', label: aiEnabled ? 'AI is on' : 'AI is off', icon: 'bitter', active: aiEnabled, onPress: () => toggleAI(!aiEnabled) },
        { id: 'settings', label: 'Settings', icon: 'settings', onPress: () => setSettingsOpen(true) },
        { id: 'panic', label: 'Panic', icon: 'panic', tone: 'danger', onPress: panic },
      ],
    },
  ]

  return (
    <View style={[st.root, onHome && { backgroundColor: C.bg }]}>
      {hasGecko && <PageScripts autoplay={autoplay} textZoom={getSite(active.url).textZoom || textZoom} dark={darkSites && !getSite(active.url).noDark} darkSites={darkSites} />}
      <StatusBar style={isLightTheme() ? 'dark' : 'light'} hidden={fullscreen} />

      {/* address bar (slides away while you scroll down) */}
      {barShown && (
        <AddressBar
          url={active.url}
          title={active.title}
          editing={editing}
          value={address}
          loading={active.loading}
          secure={/^https:/i.test(active.url || '')}
          blockedCount={blocked}
          shieldsOn={shieldsOn && siteShieldsOn(active.url)}
          isPrivate={isPrivate}
          agent={agentActive}
          placeholder={aiEnabled ? 'Search, or ask Bitter' : 'Search or type a web address'}
          topInset={insets.top}
          onFocus={() => {
            setEditing(true)
            setAddress(onHome ? '' : active.url)
          }}
          onBlur={() => setEditing(false)}
          onChangeText={setAddress}
          onSubmit={go}
          onShield={() => onWeb && setSiteSheet(true)}
          onShieldLongPress={panic}
          onReload={() => reloadTab(active.id)}
          onStop={() => stopTab(active.id)}
          voice={<VoiceButton onText={go} />}
        />
      )}
      {barShown && wide && (
        <ScrollView horizontal style={st.strip} contentContainerStyle={st.stripRow} showsHorizontalScrollIndicator={false}>
          {[...spaceTabs].sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0)).map((t) => (
            <Pressable key={t.id} onPress={() => setActiveId(t.id)} onLongPress={() => togglePin(t.id)} style={[st.stripTab, t.id === active.id && { borderColor: t.private ? C.purple : C.teal, backgroundColor: C.bg }]}>
              <Text style={st.stripText} numberOfLines={1}>{t.private ? 'Private · ' : ''}{t.title || 'New tab'}</Text>
              {t.pinned ? (
                <PixelIcon name="pin" size={24} />
              ) : (
                <Pressable onPress={() => closeTab(t.id)} hitSlop={8} accessibilityLabel={`Close ${t.title || 'tab'}`}>
                  <PixelIcon name="close" size={24} />
                </Pressable>
              )}
            </Pressable>
          ))}
          <Pressable onPress={() => openTab(homeUrl())} style={st.stripNew} accessibilityLabel="New tab">
            <PixelIcon name="plus" size={24} />
          </Pressable>
        </ScrollView>
      )}
      {!fullscreen && barsHidden && (
        <Pressable onPress={() => showBars(true)} style={[st.mini, { paddingTop: insets.top, height: insets.top + 28, borderBottomColor: accent }]} accessibilityLabel="Show the address bar and buttons">
          <Text style={st.miniText} numberOfLines={1}>{hostOf(active.url) || 'Bit Browser'}</Text>
        </Pressable>
      )}
      {barShown && onWeb && active.loading && <LoadBar tabId={active.id} tone={isPrivate ? C.purple : undefined} />}
      {!fullscreen && !barsHidden && offer && !find && (
        <View style={onHome && !barShown && { paddingTop: insets.top }}>
          <Banner {...offer} />
        </View>
      )}
      {!fullscreen && !locked && !kids.locked && <ReceivedBar topInset={onHome && !barShown ? insets.top : 0} openTab={openTab} browser={browser} onSaved={(d) => toast(`Saved ${d.filename} to Downloads`)} onError={(m) => Alert.alert('Devices', m)} />}
      {!fullscreen && (
        <FindBar
          visible={!!find}
          index={find?.index || 0}
          total={find?.total || 0}
          onQuery={(q) => {
            findQuery.current = q
            views.current[active.id]?.injectJavaScript(findJS(q, 0))
          }}
          onNext={() => views.current[active.id]?.injectJavaScript(findJS(findQuery.current, 1))}
          onPrev={() => views.current[active.id]?.injectJavaScript(findJS(findQuery.current, -1))}
          onClose={closeFind}
        />
      )}

      {editing && address.startsWith('>') && (
        <View style={{ position: 'relative', zIndex: 20 }}>
          <CommandBar query={address} tabs={spaceTabs} onAction={runCommand} onClose={() => setAddress('')} />
        </View>
      )}

      {/* pages */}
      <View style={[{ flex: 1 }, wide && { flexDirection: 'row' }]}>
      {editing && !address.startsWith('>') && (
        <AddressSuggestions query={address === active.url ? '' : address} tabs={suggestTabs} activeId={active.id} isPrivate={isPrivate} onFill={setAddress} onPick={pickSuggestion} />
      )}
      <View style={[{ flex: 1 }, agentActive && !fullscreen && st.agentFrame]}>
        <View ref={pageArea} collapsable={false} style={{ flex: 1 }}>
          {tabs.map((t) => (
            (t.private || live.includes(t.id)) && (
              <TabView key={`${t.id}.${t.gen}`} tab={t} active={t.id === active.id} paused={t.id === active.id && onHome && pageLock} autoplay={autoplay} textZoom={textZoom} aiEnabled={aiEnabled} watchScroll={hideBarsOnScroll} shieldsJS={shieldsJS} siteKey={JSON.stringify(getSite(t.url))} dark={darkSites && !getSite(t.url).noDark} h={handlers} />
            )
          ))}
        </View>
        {pageError && !fullscreen && (
          <View style={StyleSheet.absoluteFill}>
            <ErrorPage
              kind={pageError.kind}
              host={hostOf(pageError.url)}
              onRetry={() => reloadTab(active.id)}
              onBack={() => goBackIn(active.id)}
              onHome={() => loadInTab(active.id, homeUrl())}
              onSearch={() => navigate(active.id, searchFor(hostOf(pageError.url).replace(/^www\./, ''), aiEnabled))}
              extraAction={pageError.kind === 'offline' ? ['Open reading list', () => setTool('reading')] : undefined}
            />
          </View>
        )}
        {!pageError && onWeb && active.loading && !active.canGoBack && !fullscreen && <Opening key={`${active.id}.${active.gen}`} tabId={active.id} host={hostOf(active.url)} blocked={blocked} shieldsOn={shieldsOn} />}
        {kids.locked && <KidsLock reason="time" />}
        {kidsBlocked && kidsBlocked.tabId === active.id && <KidsLock reason="blocked" host={kidsBlocked.host} onBack={() => setKidsBlocked(null)} />}
        {danger && danger.tabId === active.id && (
          <DangerScreen
            {...danger}
            onBack={leaveDanger}
            onContinue={() => {
              allowOnce(danger.host)
              loadInTab(danger.tabId, danger.url)
              setDanger(null)
            }}
          />
        )}
        {locked && active.private && !fullscreen && (
          <View style={st.lock}>
            <Text style={st.agentTitle}>Private tabs are locked</Text>
            <PButton hot color={C.purple} label="Unlock" variant="private" onPress={unlockPrivate} />
            <PButton small label="Go to a normal tab" onPress={() => {
              const normal = tabsRef.current.filter((t) => !t.private)
              if (normal.length) setActiveId(normal[normal.length - 1].id)
              else openTab(homeUrl())
            }} />
          </View>
        )}
        {agentActive && !fullscreen && (
          <View style={st.agentBar}>
            <View style={{ flex: 1 }}>
              <Text style={st.agentTitle}>Bitter is driving</Text>
              {agentSteps.slice(-3).map((s, i) => (
                <Text key={i} style={st.agentStep} numberOfLines={1}>{'> '}{s}</Text>
              ))}
            </View>
            <PButton label="Stop" icon="stop" variant="danger" onPress={stopAgent} accessibilityLabel="Stop Bitter" />
          </View>
        )}
        {aiEnabled && !wide && (
          <AIPanel
            browser={browser}
            visible={aiOpen && !fullscreen}
            request={aiRequest}
            onClose={() => setAiOpen(false)}
            onOpenSettings={() => setSettingsOpen(true)}
            onAgent={(on) => {
              setAgentActive(on)
              if (on) setAgentSteps([])
            }}
            onStep={(s) => setAgentSteps((x) => [...x.slice(-20), s])}
            openUrl={openUrl}
            onSaveRoutine={(d) => d && (setRoutineDraft(d), setTool('routines'))}
          />
        )}
        <LootCard hidden={fullscreen || pip || locked || kids.locked || (aiOpen && !wide)} style={{ bottom: 8 }} />
      </View>
      {aiEnabled && wide && aiOpen && !fullscreen && (
        <View style={st.side}>
          <AIPanel
            side
            browser={browser}
            visible
            request={aiRequest}
            onClose={() => setAiOpen(false)}
            onOpenSettings={() => setSettingsOpen(true)}
            onAgent={(on) => {
              setAgentActive(on)
              if (on) setAgentSteps([])
            }}
            onStep={(s) => setAgentSteps((x) => [...x.slice(-20), s])}
            openUrl={openUrl}
            onSaveRoutine={(d) => d && (setRoutineDraft(d), setTool('routines'))}
          />
        </View>
      )}
      </View>

      {!fullscreen && !barsHidden && !pip && (
        <BottomBar
          canGoBack={!onHome}
          canGoForward={active.canGoForward}
          onBack={() => goBackIn(active.id)}
          onForward={() => views.current[active.id]?.goForward()}
          onBitter={() => setAiOpen(!aiOpen)}
          onNewTab={() => openTab(homeUrl())}
          aiEnabled={aiEnabled}
          bitterOpen={aiOpen}
          bitterState={agentActive ? 'thinking' : 'idle'}
          tabCount={spaceTabs.length}
          onTabs={openTabs}
          onMenu={() => setMenuOpen(true)}
          onHint={toast}
          isPrivate={isPrivate}
          agent={agentActive}
          bottomInset={insets.bottom}
          panHandlers={gestures.panHandlers}
          animatedStyle={gestures.style}
        />
      )}

      <MenuSheet
        visible={menuOpen}
        onClose={() => setMenuOpen(false)}
        sections={menu}
        onNewTab={() => openTab(homeUrl())}
        onPrivateTab={isKidsMode() ? undefined : () => openTab(homeUrl(), { private: true })}
      />

      <Screen open={downloadsOpen}>
        {() => (
          <FullPage visible={downloadsOpen} title="Downloads" onClose={() => setDownloadsOpen(false)}>
            <DownloadsScreen onSend={sendFile} />
          </FullPage>
        )}
      </Screen>

      <Screen open={tabsOpen}>
        {() => (
          <TabsScreen
            visible={tabsOpen}
            tabs={tabs}
            activeId={active.id}
            thumbs={thumbs}
            sleeping={tabs.filter((t) => !t.private && !live.includes(t.id)).map((t) => t.id)}
            onSelect={(id) => {
              setActiveId(id)
              setTabsOpen(false)
            }}
            onCloseTab={(id) => {
              closeTab(id)
              award('tabCleaned')
              track('tabCleaned')
            }}
            onCloseAll={closeAllTabs}
            onSwitchSpace={switchSpace}
            onTogglePin={togglePin}
            onGroupChange={(tabId, group) => patchTab(tabId, { group })}
            onNewTab={(opts) => {
              openTab(homeUrl(), opts)
              setTabsOpen(false)
            }}
            onOpenUrl={(url) => {
              openTab(url)
              setTabsOpen(false)
            }}
            onClose={() => setTabsOpen(false)}
          />
        )}
      </Screen>
      <Screen open={settingsOpen}>
        {() => (
          <SettingsScreen
            visible={settingsOpen}
            onClose={() => setSettingsOpen(false)}
            openUrl={openUrl}
            downloadsScreen={<DownloadsScreen />}
            onOpenTool={(name) => {
              setSettingsOpen(false)
              setTimeout(() => setTool(name), 250)
            }}
          />
        )}
      </Screen>
      <Screen open={!!pdf}>
        {() => (
          <PdfViewer
            item={pdf}
            visible={!!pdf}
            onClose={() => setPdf(null)}
            onSend={sendFile}
            onAskPdf={({ title, text }) => {
              setPdf(null)
              setAiOpen(true)
              setAiRequest({ input: `Summarize "${title}" and tell me what it says. I'll ask follow-up questions.`, mode: 'ask', includePage: false, documents: [{ title, text }], nonce: Date.now() })
            }}
          />
        )}
      </Screen>
      <Screen open={tool === 'import'}>
        {() => (
          <ImportScreen visible={tool === 'import'} onClose={() => setTool(null)} />
        )}
      </Screen>
      <Screen open={tool === 'backup'}>
        {() => (
          <BackupScreen visible={tool === 'backup'} onClose={() => setTool(null)} />
        )}
      </Screen>
      <Screen open={tool === 'authenticator'}>
        {() => (
          <AuthenticatorScreen visible={tool === 'authenticator'} onClose={() => setTool(null)} />
        )}
      </Screen>
      <Screen open={tool === 'security'}>
        {() => (
          <SecurityCheckScreen visible={tool === 'security'} onClose={() => setTool(null)} onOpen={(origin) => (setTool(null), openTab(origin))} />
        )}
      </Screen>
      <Screen open={tool === 'packages'}>
        {() => (
          <PackagesScreen
            visible={tool === 'packages'}
            onClose={() => setTool(null)}
            onOpen={(u) => (setTool(null), openTab(u))}
            onAsk={(u) => {
              setTool(null)
              openTab(u)
              setTimeout(() => {
                setAiOpen(true)
                setAiRequest({ input: 'What is the delivery status of this package? Summarize where it is and when it should arrive.', mode: 'ask', includePage: true, nonce: Date.now() })
              }, 4000)
            }}
          />
        )}
      </Screen>
      <Screen open={tool === 'routines'}>
        {() => (
          <RoutinesScreen
            visible={tool === 'routines'}
            draft={routineDraft}
            browser={browser}
            onClose={() => (setTool(null), setRoutineDraft(null))}
            onRun={(request) => {
              setTool(null)
              setRoutineDraft(null)
              setAiOpen(true)
              setAiRequest(request)
            }}
          />
        )}
      </Screen>
      <Screen open={tool === 'devices'}>{() => <DevicesScreen visible={tool === 'devices'} onClose={() => setTool(null)} openTab={openTab} browser={browser} />}</Screen>
      <SendSheet item={sendItem} browser={browser} onClose={() => setSendItem(null)} onDone={(m) => m && toast(m)} />
      <Screen open={tool === 'shipping'}>
        {() => (
          <ShippingDeskScreen
            visible={tool === 'shipping'}
            onClose={() => setTool(null)}
            onOpen={(u) => (setTool(null), openTab(u))}
            page={onWeb ? { url: active.url, title: active.title, private: isPrivate } : null}
            runOnPage={(js) => browser.run(active.id, js)}
          />
        )}
      </Screen>
      <Screen open={tool === 'notes'}>
        {() => (
          <NotesScreen visible={tool === 'notes'} onClose={() => setTool(null)} onOpen={(u) => (setTool(null), openTab(u))} />
        )}
      </Screen>
      <Screen open={tool === 'reading'}>
        {() => (
          <ReadingListScreen visible={tool === 'reading'} onClose={() => setTool(null)} onOpen={(u) => (setTool(null), openTab(u))} />
        )}
      </Screen>
      <Screen open={tool === 'watchers'}>
        {() => (
          <WatchersScreen visible={tool === 'watchers'} currentUrl={/^https?:/i.test(active.url || '') ? active.url : ''} currentTitle={active.title} onClose={() => setTool(null)} onOpen={(u) => (setTool(null), openTab(u))} />
        )}
      </Screen>
      <Screen open={tool === 'aliases'}>
        {() => (
          <AliasesScreen visible={tool === 'aliases'} pageHost={hostOf(active.url)} onClose={() => setTool(null)} onFill={(email) => views.current[active.id]?.injectJavaScript(fillAliasJS(email))} />
        )}
      </Screen>
      <Screen open={tool === 'sharing'}>
        {() => (
          <SharingScreen visible={tool === 'sharing'} onClose={() => setTool(null)} onOpen={(u) => (setTool(null), openTab(u))} />
        )}
      </Screen>
      <Screen open={mediaOpen}>
        {() => (
          <MediaSheet
            visible={mediaOpen}
            url={active.url}
            onClose={() => setMediaOpen(false)}
            getMedia={() => browser.run(active.id, MEDIA_LIST_JS)}
            onSpeed={(r) => views.current[active.id]?.injectJavaScript(setSpeed(active.url, r))}
            onSleep={(c) => setSleepTimer(c, (js) => Object.values(views.current).forEach((v) => v?.injectJavaScript(js)))}
            onPip={() => (setMediaOpen(false), enterPip())}
            onSaved={(item) => (isPdf(item) ? openPdf(item) : toast(`Saved ${item.filename}`))}
          />
        )}
      </Screen>
      <Screen open={bookmarksOpen}>
        {() => (
          <BookmarksScreen visible={bookmarksOpen} onClose={() => setBookmarksOpen(false)} onOpen={(url) => (setBookmarksOpen(false), openTab(url))} />
        )}
      </Screen>
      <Screen open={historyOpen}>
        {() => (
          <HistoryScreen visible={historyOpen} onClose={() => setHistoryOpen(false)} onOpen={(url) => (setHistoryOpen(false), openTab(url))} />
        )}
      </Screen>
      <Screen open={!!reader}>
        {() => (
          <ReaderView visible={!!reader} article={reader} onClose={() => setReader(null)} onOpen={(url) => (setReader(null), openTab(url))} />
        )}
      </Screen>
      <Screen open={siteSheet}>
        {() => (
          <SiteSettingsSheet
            visible={siteSheet}
            url={active.url}
            onClose={() => setSiteSheet(false)}
            onChanged={(what) => ['desktop', 'permissions', 'shields', 'hidden', 'forgotten'].includes(what) && reloadTab(active.id)}
          />
        )}
      </Screen>
      <LinkMenu target={pressed} canOpenPrivate={!isKidsMode()} onAction={pressAction} onClose={() => setPressed(null)} />
      {voiceOpen && <VoiceSheet onText={go} onClose={() => setVoiceOpen(false)} />}
      <Screen open={!!qr}>
        {() => (
          <QrSheet visible={!!qr} mode={qr || 'show'} url={active.url} title={active.title} onOpen={(url) => openTab(url)} onClose={() => setQr(null)} />
        )}
      </Screen>
    </View>
  )
}

// A full screen over the browser: built the first time it's opened, and left
// alone while it's closed, so the browser underneath stays quick.
const Screen = memo(
  function Screen({ open, children }) {
    const seen = useRef(false)
    if (open) seen.current = true
    return seen.current ? children() : null
  },
  (a, b) => !a.open && !b.open
)

const EXPLAIN_MENU = [
  { label: 'Explain with Bitter', key: 'explain' },
  { label: 'Save to notes', key: 'note' },
]
const NO_MENU = []

// One tab's page. Memoized so typing in the address bar, agent steps or
// other tabs loading don't re-render every open page.
const TabView = memo(function TabView({ tab: t, active, paused, autoplay, textZoom, aiEnabled, watchScroll, shieldsJS, siteKey, dark, h }) {
  // Per-site settings arrive as a JSON string so the memo comparison stays cheap.
  const site = useMemo(() => JSON.parse(siteKey || '{}'), [siteKey])
  // Android's engine gets its page scripts once for all tabs (see PageScripts).
  const js = useMemo(() => (hasGecko ? '' : `${injectedJS(autoplay)}\n${autoconsentFor(site, getState())}\ntrue;`), [autoplay, site])
  const beforeJS = useMemo(
    () =>
      hasGecko
        ? ''
        : `${fingerprintFor(t.url, site, getState())}\n${autoconsentFor(site, getState())}\n${isKidsMode() ? KIDS_YOUTUBE_JS : ''}\n${CAPTURE_DOWNLOADS_JS}\n${nativePermissions ? '' : permissionsJS(site)}\n${EXTERNAL_LINKS_JS}\n${site.desktop ? DESKTOP_FIT_JS : ''}\n${shieldsJS || ''}`,
    [shieldsJS, site, hostOf(t.url)]
  )
  // A tab woken from sleep reopens its last page; after that every t.nav
  // (a new number each time) is a page to load. React Native drops updates
  // that look the same, so `method` flips to make each one count.
  const first = useRef({ n: t.nav.n, uri: t.url || t.nav.uri }).current
  const source = useMemo(() => (t.nav.n === first.n ? { uri: first.uri } : t.nav.n % 2 ? { uri: t.nav.uri, method: 'GET' } : { uri: t.nav.uri }), [t.nav])
  useEffect(() => () => h.ref(t.id, null), [])
  if (t.url === NEW_TAB_URL || source.uri === NEW_TAB_URL) {
    return active ? (
      <NewTabPage onSearch={h.search} onSubmit={(text) => h.go(t.id, text)} onOpen={(url) => h.navigate(t.id, url)} pinnedTabs={h.pinnedTabs()} onSelectTab={h.select} quests={h.quests()} paused={paused} isPrivate={t.private} />
    ) : null
  }
  return (
    <PageView
      ref={(r) => h.ref(t.id, r)}
      source={source}
      active={active}
      // A window another page opened: it's loading already, and can report back.
      windowToken={t.window}
      onWindowClose={() => h.closeWindow(t)}
      // Hidden tabs must not take up space: the WebView's outer
      // container is flex: 1 by default, so hide that, not just the page.
      containerStyle={active ? st.pageBox : st.hidden}
      style={dark ? st.darkPage : st.page}
      forceDarkOn={dark}
      // Which tab this is, for long-presses and its saved Back history.
      nativeID={tabName(t)}
      incognito={t.private}
      thirdPartyCookiesEnabled={!t.private && (SIGN_IN_HOSTS.test(hostOf(t.url)) || !siteShieldsOn(t.url))}
      userAgent={site.desktop ? DESKTOP_UA : BROWSER_UA}
      contentMode={site.desktop ? 'desktop' : 'recommended'}
      geolocationEnabled={site.location !== 'block'}
      mediaCapturePermissionGrantType={site.camera === 'block' && site.microphone === 'block' ? 'deny' : site.camera === 'allow' && site.microphone === 'allow' ? 'grant' : 'prompt'}
      pullToRefreshEnabled={getState().pullToRefresh !== false}
      sharedCookiesEnabled
      cacheEnabled
      // Pop-ups on: sign-in windows (Google, Apple…) open as real pop-ups that can
      // report back to the page; other new-window links come back as tabs (onOpenTab).
      setSupportMultipleWindows
      javaScriptCanOpenWindowsAutomatically
      allowsBackForwardNavigationGestures
      allowsFullscreenVideo
      allowsInlineMediaPlayback
      mediaPlaybackRequiresUserAction={autoplay === 'off'}
      textZoom={site.textZoom || textZoom}
      injectedJavaScript={js}
      menuItems={t.private || !aiEnabled ? NO_MENU : EXPLAIN_MENU}
      onCustomMenuSelection={(e) => (e.nativeEvent.key === 'note' ? h.note(t, e.nativeEvent.selectedText) : e.nativeEvent.key === 'explain' && h.explain(e.nativeEvent.selectedText))}
      onMessage={(e) => h.onMessage(t, e)}
      // Scroll events cross into JS on every frame, so only listen when the bars hide on scroll.
      onScroll={watchScroll ? (e) => h.onScroll(t, e) : undefined}
      injectedJavaScriptBeforeContentLoaded={beforeJS}
      // Also in frames: many sites build documents inside an iframe.
      injectedJavaScriptBeforeContentLoadedForMainFrameOnly={false}
      // Every address comes to shouldStart, including tel:, mailto: and intent:.
      // (The default only lets http(s) through and quietly drops the rest on
      // Android 11+, which is why Call buttons did nothing.)
      originWhitelist={ORIGIN_ALL}
      onShouldStartLoadWithRequest={(req) => h.shouldStart(req, t)}
      onLoadStart={(e) => h.onLoadStart(t, e)}
      onError={(e) => h.onError(t, e)}
      onLoadProgress={(e) => h.onProgress(t, e.nativeEvent.progress)}
      onRenderProcessGone={() => h.onCrash(t)}
      onContentProcessDidTerminate={() => h.onCrash(t)}
      // The page stays visible while it reloads, and errors get our own screen.
      renderLoading={nothing}
      renderError={nothing}
      onFileDownload={(e) => h.download(e.nativeEvent.downloadUrl, { private: !!t.private })}
      onNavigationStateChange={(nav) => h.onNav(t, nav)}
      onLoadEnd={(e) => h.onLoadEnd(t, e)}
    />
  )
})

const nothing = () => <View />

// Android: the scripts and settings every page shares. Set again when one changes.
const PageScripts = memo(function PageScripts({ autoplay, textZoom, dark, darkSites }) {
  const sites = useStore((s) => JSON.stringify(s.siteSettings || {}))
  const consent = useStore((s) => s.autoconsent !== false)
  const pull = useStore((s) => s.pullToRefresh !== false)
  const fingerprint = useStore((s) => s.fingerprintProtection !== false)
  const kids = useStore(() => isKidsMode())
  const where = (key, value) => Object.entries(JSON.parse(sites)).filter(([, v]) => v[key] === value).map(([h]) => h)
  // Before the tabs' first pages are asked for.
  useLayoutEffect(() => {
    setPageScripts({
      common: [
        { id: 'start', allFrames: true, code: [kids ? KIDS_YOUTUBE_JS : '', CAPTURE_DOWNLOADS_JS, pull ? PULL_REFRESH_JS : '', EXTERNAL_LINKS_JS].join('\n') },
        { id: 'page', runAt: 'document_end', code: injectedJS(autoplay) },
      ],
      perSite: [
        { id: 'consent', allFrames: true, code: consent ? autoconsentFor({}, {}) : '', off: where('autoconsent', false) },
        { id: 'desktop', code: DESKTOP_FIT_JS, on: where('desktop', true) },
        { id: 'dark', code: darkSites ? DARK_JS : '', off: where('noDark', true) },
      ],
    })
  }, [sites, consent, pull, kids, autoplay, darkSites])
  useLayoutEffect(() => {
    configureEngine({ textZoom, dark, autoplay, fingerprint, fingerprintOff: where('fingerprint', false) })
  }, [textZoom, dark, autoplay, fingerprint, sites])
  return null
})

// The moving line under the address bar.
function LoadBar({ tabId, tone }) {
  return <ProgressBar progress={useProgress(tabId)} tone={tone} />
}

// Covers a new tab until its first page starts to appear.
function Opening({ tabId, ...props }) {
  const progress = useProgress(tabId)
  const [done, setDone] = useState(false)
  useEffect(() => {
    if (progress > 0.3) setDone(true)
  }, [progress])
  if (done || progress > 0.3) return null
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <LoadingPage {...props} />
    </View>
  )
}

const st = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.panel },
  mini: { height: 26, alignItems: 'center', justifyContent: 'center', backgroundColor: C.panel, borderBottomWidth: 2 },
  miniText: { color: C.muted, fontSize: 12 },
  page: { flex: 1, backgroundColor: '#fff' },
  darkPage: { flex: 1, backgroundColor: DARK_PAGE },
  pageBox: { flex: 1 },
  hidden: { display: 'none' },
  agentFrame: { borderWidth: 4, borderColor: C.pink },
  agentBar: { position: 'absolute', left: 8, right: 8, top: 8, flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, backgroundColor: C.dangerBg, borderWidth: 3, borderColor: C.pink },
  agentTitle: { ...px(9), color: C.pink, marginBottom: 4 },
  agentStep: { color: C.ink, fontSize: 12 },
  strip: { flexGrow: 0, backgroundColor: C.panel, borderBottomWidth: 2, borderBottomColor: C.edge },
  stripRow: { alignItems: 'center', gap: 6, paddingHorizontal: 8, paddingVertical: 6 },
  stripTab: { flexDirection: 'row', alignItems: 'center', gap: 8, width: 200, height: 48, paddingHorizontal: 10, borderWidth: 2, borderColor: C.edge },
  stripText: { flex: 1, color: C.ink, fontSize: 13, includeFontPadding: false },
  stripNew: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: C.edge },
  side: { width: 380, borderLeftWidth: 3, borderLeftColor: C.edge, backgroundColor: C.panel },
  lock: { ...StyleSheet.absoluteFill, backgroundColor: C.purpleDark, alignItems: 'center', justifyContent: 'center', gap: 16 },
})
