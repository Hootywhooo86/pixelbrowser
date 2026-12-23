// Per-site tools:
//  - Forget a site when I close it (cookies and storage wiped for that site only)
//  - Block an element (hide an annoying part of a page for good)
//  - Add to home screen
// All of it stays on the phone.

import { Platform } from 'react-native'
import { requireOptionalNativeModule } from 'expo'
import { getState, update, useStore } from './store'
import { getSite, hostKey } from './site-settings'

const native = Platform.OS === 'android' ? requireOptionalNativeModule('BitShields') : null

const hostOf = (url) => {
  try {
    const u = new URL(url)
    return /^https?:$/.test(u.protocol) ? u.hostname.toLowerCase() : ''
  } catch {
    return ''
  }
}

// Endings under which anyone can have a site of their own: a.github.io and
// b.github.io are strangers. When in doubt an ending belongs here: then less
// is forgotten, never someone else's site.
const SHARED = new Set(
  `github.io gitlab.io bitbucket.io githubpreview.dev github.dev gitpod.io vercel.app vercel.dev now.sh netlify.app pages.dev workers.dev r2.dev trycloudflare.com
  herokuapp.com herokussl.com onrender.com fly.dev railway.app up.railway.app surge.sh glitch.me repl.co replit.app replit.dev stackblitz.io webcontainer.io codesandbox.io csb.app deno.dev val.run bolt.host lovable.app
  web.app firebaseapp.com appspot.com run.app a.run.app cloudfunctions.net googleusercontent.com translate.goog withgoogle.com azurewebsites.net azurestaticapps.net cloudapp.net cloudapp.azure.com core.windows.net blob.core.windows.net web.core.windows.net azureedge.net azurefd.net
  amazonaws.com s3.amazonaws.com cloudfront.net elasticbeanstalk.com amplifyapp.com awsapprunner.com on.aws lambda-url.us-east-1.on.aws digitaloceanspaces.com ondigitalocean.app linodeobjects.com backblazeb2.com
  blogspot.com wordpress.com weebly.com wixsite.com wixstudio.io editorx.io squarespace.com webflow.io framer.app framer.website framer.ai carrd.co strikingly.com jimdofree.com jimdosite.com webnode.page yolasite.com ucoz.com ucoz.net
  myshopify.com shopifypreview.com mybigcommerce.com bigcartel.com gumroad.com itch.io ghost.io notion.site super.site gitbook.io readthedocs.io readme.io zendesk.com freshdesk.com atlassian.net sharepoint.com onmicrosoft.com force.com my.site.com salesforce-sites.com lightning.force.com hubspotpagebuilder.com hs-sites.com
  neocities.org nfshost.com altervista.org free.fr 000webhostapp.com infinityfreeapp.com rf.gd epizy.com byethost.com tripod.com angelfire.com dreamwidth.org 
  duckdns.org no-ip.org ddns.net hopto.org zapto.org sytes.net dyndns.org ngrok.io ngrok.app ngrok-free.app ngrok.dev loca.lt serveo.net localtunnel.me ts.net synology.me myqnapcloud.com
  hf.space streamlit.app gradio.live shinyapps.io kaggleusercontent.com bubbleapps.io softr.app glide.page retool.com airtableusercontent.com
  uk.com us.com eu.com de.com gb.net gb.com jpn.com za.com br.com cn.com ru.com sa.com se.net co.com eu.org pp.ua in.net edu.pl
  asso.fr gouv.fr tm.fr k12.us lib.us pvt.k12.us parliament.uk nhs.uk police.uk
  id.au id.lv web.id web.za web.tr web.ve me.uk me.ke me.tz art.br adv.br blog.br pro.br eng.br store.ro police.uk tv.br law.za name.my name.tr
  priv.no kommune.no gv.at qc.ca on.ca bc.ca ab.ca mb.ca nb.ca nf.ca nl.ca ns.ca nt.ca nu.ca pe.ca sk.ca yk.ca gc.ca
  msk.ru spb.ru waw.pl com.pl net.pl org.pl vic.edu.au nsw.edu.au qld.edu.au wa.edu.au sa.edu.au tas.edu.au act.edu.au nt.edu.au vic.gov.au nsw.gov.au qld.gov.au wa.gov.au sa.gov.au tas.gov.au act.gov.au nt.gov.au`
    .split(/\s+/)
)
// Second parts that are never a site by themselves under a country ending (co.uk, com.au, or.jp…).
const COUNTRY_SECOND = /^(ac|asn|asso|co|com|coop|csiro|ed|edu|gen|go|gob|gok|gouv|gov|govt|gub|gv|idf|idv|ind|inf|int|iwi|k12|kiwi|lg|ltd|maori|mil|muni|ne|net|nhs|nom|or|org|parliament|plc|res|sch|school|sci)$/
const JP_PLACES = /^(aichi|akita|aomori|chiba|ehime|fukui|fukuoka|fukushima|gifu|gunma|hiroshima|hokkaido|hyogo|ibaraki|ishikawa|iwate|kagawa|kagoshima|kanagawa|kochi|kumamoto|kyoto|mie|miyagi|miyazaki|nagano|nagasaki|nara|niigata|oita|okayama|okinawa|osaka|saga|saitama|shiga|shimane|shizuoka|tochigi|tokushima|tokyo|tottori|toyama|wakayama|yamagata|yamaguchi|yamanashi|kawasaki|kitakyushu|kobe|nagoya|sapporo|sendai|yokohama)$/

/** The site a host belongs to: "shop.example.co.uk" -> "example.co.uk", "me.github.io" -> itself. */
export function ownSite(hostname) {
  const host = String(hostname || '').toLowerCase().replace(/\.$/, '').replace(/^www\.(?=[^.]+\.)/, '')
  const parts = host.split('.')
  if (parts.length < 3 || /^[\d.]+$/.test(host) || host.includes(':')) return host
  const [second, top] = parts.slice(-2)
  let ending = 1
  if (top.length === 2 && COUNTRY_SECOND.test(second)) ending = 2
  if (top === 'jp' && JP_PLACES.test(second)) ending = 3 // shop.shibuya.tokyo.jp
  if (top === 'us' && second.length === 2) ending = 3 // ci.somewhere.ca.us
  for (let n = 2; n <= Math.min(5, parts.length); n++) if (SHARED.has(parts.slice(-n).join('.'))) ending = Math.max(ending, n)
  return parts.slice(-Math.min(parts.length, ending + 1)).join('.')
}

/** The site of a page's address, or ''. */
export const siteKeyOf = (url) => {
  const h = hostOf(url)
  return h ? ownSite(h) : ''
}

// ---------- forget when closed ----------

export const forgetSupported = () => !!native?.forgetSite

/** Is "forget when I close it" on for this page's site? */
export function forgetsOnClose(url) {
  const host = hostOf(url)
  if (!host) return false
  return !!(getSite(host).forget || getSite(ownSite(host)).forget)
}

/**
 * Remember that a forget-on-close site was visited (persisted, so it's still
 * wiped next time if the app is swiped away before the tab is closed).
 */
export function noteVisit(url) {
  if (!forgetsOnClose(url)) return
  const host = hostOf(url)
  const site = ownSite(host)
  const cur = getState().forgetVisited?.[site] || []
  if (cur.includes(host)) return
  update((s) => (s.forgetVisited = { ...(s.forgetVisited || {}), [site]: [...cur, host].slice(-20) }))
}

const hostFrom = (urlOrHost) => (/^[^/:?#\s]+(:\d+)?$/.test(urlOrHost || '') ? urlOrHost.toLowerCase().replace(/:\d+$/, '') : hostOf(urlOrHost))

/**
 * The hosts forgetting this page's site signs you out of, the site itself
 * first: ['example.com', 'shop.example.com']. Sign-ins shared across the whole
 * site go too. Show this before calling forgetSiteNow. [] when there's nothing to forget.
 */
export function forgetScope(urlOrHost) {
  const host = hostFrom(urlOrHost)
  if (!host) return []
  const site = ownSite(host)
  const visited = Object.values(getState()?.forgetVisited || {}).flat().filter((h) => ownSite(h) === site)
  return [...new Set([site, host, ...visited])]
}

/** Wipes one site's cookies and storage now. Returns the number of cookies removed, or -1. */
export function forgetSiteNow(urlOrHost) {
  const host = hostFrom(urlOrHost)
  if (!host || !native?.forgetSite) return -1
  const site = ownSite(host)
  const hosts = forgetScope(host)
  let n = -1
  try {
    n = native.forgetSite(hosts, site)
  } catch {}
  update((s) => {
    const next = {}
    for (const [k, list] of Object.entries(s.forgetVisited || {})) {
      const left = list.filter((h) => ownSite(h) !== site)
      if (left.length) next[k] = left
    }
    s.forgetVisited = next
  })
  return n
}

/** Page script that clears the page's own storage (run just before a forgotten tab closes). */
export const CLEAR_PAGE_STORAGE_JS = `(function(){try{localStorage.clear()}catch(e){}try{sessionStorage.clear()}catch(e){}
try{indexedDB.databases&&indexedDB.databases().then(function(l){l.forEach(function(d){d.name&&indexedDB.deleteDatabase(d.name)})})}catch(e){}
try{caches&&caches.keys().then(function(k){k.forEach(function(n){caches.delete(n)})})}catch(e){}
try{navigator.serviceWorker&&navigator.serviceWorker.getRegistrations().then(function(r){r.forEach(function(x){x.unregister()})})}catch(e){}
})();true;`

/**
 * After tabs close (or at start-up): forget every visited forget-on-close site
 * that no remaining tab is showing. `openUrls` = URLs still open.
 */
export function forgetClosedSites(openUrls) {
  const open = new Set(openUrls.map(siteKeyOf).filter(Boolean))
  const gone = []
  // By host, not by key: older versions filed all of github.io under one key.
  for (const site of new Set(Object.values(getState().forgetVisited || {}).flat().map(ownSite))) {
    if (open.has(site)) continue
    forgetSiteNow(site)
    gone.push(site)
  }
  return gone
}

/** Sites with "forget when closed" turned on (for Settings). */
export function useForgetSites() {
  return useStore((s) =>
    Object.keys(s.siteSettings || {})
      .filter((h) => s.siteSettings[h]?.forget)
      .sort()
      .join('\n')
  )
    .split('\n')
    .filter(Boolean)
}

// ---------- block an element ----------

/** Hidden elements for a page: CSS selectors saved for its host. */
export function hiddenFor(url) {
  const host = hostKey(url)
  return (host && getState().hiddenElements?.[host]) || []
}

export function addHidden(url, selector) {
  const host = hostKey(url)
  if (!host || !selector) return
  update((s) => {
    const cur = (s.hiddenElements || {})[host] || []
    if (!cur.includes(selector)) s.hiddenElements = { ...(s.hiddenElements || {}), [host]: [...cur, selector].slice(-100) }
  })
}

export function removeHidden(host, selector) {
  update((s) => {
    const cur = ((s.hiddenElements || {})[host] || []).filter((x) => selector != null && x !== selector)
    const next = { ...(s.hiddenElements || {}) }
    if (cur.length) next[host] = cur
    else delete next[host]
    s.hiddenElements = next
  })
}

export function useHidden(url) {
  const host = hostKey(url)
  return useStore((s) => (host && s.hiddenElements?.[host]) || null) || []
}

/** CSS (as a page script) that keeps this site's hidden elements hidden, or ''. */
export function hiddenElementsJS(url) {
  const list = hiddenFor(url)
  if (!list.length) return ''
  const css = list.map((sel) => `${sel}{display:none!important}`).join('\n')
  return `(function(){try{var id='bit-hidden-els';var s=document.getElementById(id);if(!s){s=document.createElement('style');s.id=id;(document.head||document.documentElement).appendChild(s)}s.textContent=${JSON.stringify(css)}}catch(e){}})();true;`
}

/**
 * The element picker: tap the part of the page you want gone. It's outlined in
 * pink; WIDER picks the box around it; HIDE IT saves it. Posts
 * { __bitPick: { selector, count } } or { __bitPick: null } (cancelled).
 */
export const PICKER_JS = String.raw`(function(){
if(window.__bitPicker)return;window.__bitPicker=1;
var cur=null,box=document.createElement('div'),bar=document.createElement('div');
box.style.cssText='position:fixed;z-index:2147483646;pointer-events:none;border:3px solid #ff4fa3;background:rgba(255,79,163,.18);display:none';
bar.style.cssText='position:fixed;left:8px;right:8px;bottom:12px;z-index:2147483647;background:#14142a;border:3px solid #ff4fa3;padding:10px;font:14px monospace;color:#fff;display:flex;gap:8px;align-items:center;flex-wrap:wrap';
bar.innerHTML='<span style="flex:1 1 100%">Tap the part of the page to hide</span>';
function btn(t,c,f){var b=document.createElement('button');b.textContent=t;b.style.cssText='font:bold 13px monospace;padding:10px 12px;border:3px solid '+c+';background:#0b0b16;color:'+c;b.addEventListener('click',function(e){e.preventDefault();e.stopPropagation();f()},true);bar.appendChild(b);return b}
var cssEsc=window.CSS&&CSS.escape?CSS.escape:function(s){return String(s).replace(/[^a-zA-Z0-9_-]/g,'\\$&')};
function stable(c){return c&&!/\d{3,}|^(is-|has-)|active|hover|focus|open|show|visible|selected/i.test(c)&&c.length<40}
function part(el){
 if(el.id&&!/\d{3,}/.test(el.id)&&document.querySelectorAll('#'+cssEsc(el.id)).length===1)return '#'+cssEsc(el.id);
 var s=el.tagName.toLowerCase(),cls=[].slice.call(el.classList).filter(stable).slice(0,3);
 if(cls.length)s+='.'+cls.map(cssEsc).join('.');
 var p=el.parentElement;if(p){var same=[].filter.call(p.children,function(x){return x.tagName===el.tagName});if(same.length>1&&!cls.length)s+=':nth-of-type('+(same.indexOf(el)+1)+')'}
 return s}
function selector(el){var parts=[],e=el;for(var i=0;e&&e!==document.body&&e!==document.documentElement&&i<5;i++){parts.unshift(part(e));var sel=parts.join(' > ');if(parts[0][0]==='#'||document.querySelectorAll(sel).length===1)return sel;e=e.parentElement}return parts.join(' > ')}
function show(el){cur=el;var r=el.getBoundingClientRect();box.style.display='block';box.style.left=r.left+'px';box.style.top=r.top+'px';box.style.width=r.width+'px';box.style.height=r.height+'px';hide.disabled=false;wide.disabled=!el.parentElement||el.parentElement===document.body}
function done(v){document.removeEventListener('click',onTap,true);document.removeEventListener('touchstart',stop,true);box.remove();bar.remove();window.__bitPicker=0;window.ReactNativeWebView.postMessage(JSON.stringify({__bitPick:v}))}
function stop(e){if(!bar.contains(e.target))e.stopPropagation()}
function onTap(e){if(bar.contains(e.target))return;e.preventDefault();e.stopPropagation();var el=document.elementFromPoint(e.clientX,e.clientY);if(el&&el!==box)show(el)}
var hide=btn('HIDE IT','#ff4fa3',function(){if(!cur)return;var s=selector(cur);var n=document.querySelectorAll(s).length;cur.style.setProperty('display','none','important');done({selector:s,count:n})});
var wide=btn('WIDER','#2ee6c8',function(){if(cur&&cur.parentElement&&cur.parentElement!==document.body)show(cur.parentElement)});
btn('CANCEL','#9a9ab8',function(){done(null)});
hide.disabled=wide.disabled=true;
document.documentElement.appendChild(box);document.documentElement.appendChild(bar);
document.addEventListener('click',onTap,true);document.addEventListener('touchstart',stop,true);
})();true;`

// ---------- add to home screen ----------

export const homeScreenSupported = () => {
  try {
    return !!native?.pinShortcutSupported?.()
  } catch {
    return false
  }
}

/** Page script: the page's best icon (apple-touch-icon / largest icon) and app name. */
export const PAGE_ICON_SCRIPT = `(function(){
var best=null,score=-1;
document.querySelectorAll('link[rel~="icon"],link[rel="apple-touch-icon"],link[rel="apple-touch-icon-precomposed"],link[rel="shortcut icon"]').forEach(function(l){
 if(!l.href||/\\.svg(\\?|$)/i.test(l.href)||/svg/.test(l.type||''))return;
 var s=parseInt(String(l.sizes&&l.sizes.value||'').split('x')[0])||(/apple/.test(l.rel)?180:16);
 if(s>score&&s<=512){score=s;best=l.href}});
var name=(document.querySelector('meta[name="application-name"]')||document.querySelector('meta[property="og:site_name"]')||{}).content||'';
return {icon:best||(location.origin+'/favicon.ico'),name:name}})()`

/** Puts the page on the home screen. `run(script)` runs a script in the page. */
export async function addToHomeScreen({ url, title, run }) {
  if (!native?.addToHomeScreen) return 'unsupported'
  const info = (await run(PAGE_ICON_SCRIPT).catch(() => null)) || {}
  const host = hostOf(url).replace(/^www\./, '')
  const name = String(info.name || title || host).trim().slice(0, 40) || host
  const res = await native.addToHomeScreen(url, name, info.icon || null)
  if (res === 'asked') {
    update((s) => {
      const list = (s.homeShortcuts || []).filter((u) => u !== url)
      s.homeShortcuts = [...list, url].slice(-50)
    })
  }
  return res
}

/** Is this an address the user put on the home screen? */
export const isHomeShortcut = (url) => (getState().homeShortcuts || []).includes(url)
