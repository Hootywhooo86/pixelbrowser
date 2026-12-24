// The scripts every web page gets on Android. The engine runs them itself,
// before the page's own ones and in frames too, so they're set once for all
// tabs instead of per tab. Only what differs per site has its own entry.
// (iPhone still gets them through its web view: see TabView in App.js.)

import { requireOptionalNativeModule } from 'expo'
import { hasGecko } from './GeckoWebView'

const native = hasGecko ? requireOptionalNativeModule('BitShields') : null

// Pages talk to the app through this, as in react-native-webview.
const BRIDGE_JS = `(function(){ if (window.ReactNativeWebView) return;
var send = document.dispatchEvent.bind(document), Ev = CustomEvent;
Object.defineProperty(window, 'ReactNativeWebView', { value: Object.freeze({ postMessage: function(m){ send(new Ev('bit-page-message', { detail: String(m) })) } }) });
})();`

// Dark websites. A site with its own dark version uses it (the engine asks for
// it). Any other light page is turned dark, with photos and videos turned back.
export const DARK_JS = `(function(){ if (window.__bitDark) return; window.__bitDark = true;
var css = 'html{filter:invert(.92) hue-rotate(180deg)!important;background:#fff!important}img,video,canvas,iframe,embed,object,picture>img,[style*="background-image"]{filter:invert(1) hue-rotate(180deg)!important}picture img{filter:invert(1) hue-rotate(180deg)!important}:fullscreen,:fullscreen video{filter:none!important}';
var el = null;
function light(c){ var m = /rgba?\\(([\\d.]+), ?([\\d.]+), ?([\\d.]+)(?:, ?([\\d.]+))?/.exec(c || ''); if (!m || (m[4] !== undefined && +m[4] < .5)) return null; return (+m[1] * 299 + +m[2] * 587 + +m[3] * 114) / 1000 > 128 }
function check(){ try {
  if (el) return; if (!document.body) return;
  var a = light(getComputedStyle(document.body).backgroundColor); if (a === null) a = light(getComputedStyle(document.documentElement).backgroundColor);
  if (a === false) return;
  if (a === null && /dark/.test(getComputedStyle(document.documentElement).colorScheme)) return;
  el = document.createElement('style'); el.textContent = css; (document.head || document.documentElement).appendChild(el);
} catch (e) {} }
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', check); else check();
window.addEventListener('load', check);
})();`

const patterns = (hosts) => hosts.filter((h) => /^[a-z0-9.-]+$/.test(h)).flatMap((h) => [`*://${h}/*`, `*://www.${h}/*`])

/**
 * common: [{ id, code, allFrames?, runAt? }]; perSite: [{ id, code, on: hosts }] or
 * [{ id, code, off: hosts }]. Exported for tests.
 */
export function buildScripts({ common, perSite }) {
  const list = [{ id: 'bridge', code: BRIDGE_JS, allFrames: true }]
  for (const s of common) if (s.code) list.push(s)
  for (const { on, off, ...s } of perSite) {
    if (!s.code) continue
    if (!on) list.push({ ...s, excludeMatches: patterns(off || []) })
    else if (patterns(on).length) list.push({ ...s, matches: patterns(on) })
  }
  return list
}

export const setPageScripts = (parts) => native?.setPageScripts(JSON.stringify(buildScripts(parts)))

/** What the engine itself does for every page. */
export const configureEngine = ({ textZoom, dark, autoplay, fingerprint, fingerprintOff }) => native?.configureEngine(Math.round(textZoom), !!dark, autoplay, !!fingerprint, fingerprintOff)
