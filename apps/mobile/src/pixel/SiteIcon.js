// The picture for a website: pixel art for well-known kinds of site, the
// site's own favicon for the rest, and a globe when there isn't one.
import { useState } from 'react'
import { Image } from 'react-native'
import PixelIcon from '../PixelIcon'

const KINDS = [
  ['mail', /(^|\.)(mail\.|gmail\.com|outlook\.|proton\.me|protonmail\.|mail\.yahoo|fastmail\.)/],
  ['video', /(^|\.)(youtube\.com|youtu\.be|vimeo\.com|netflix\.com|twitch\.tv|hulu\.com|dailymotion\.com)$/],
  ['music', /(^|\.)(spotify\.com|soundcloud\.com|music\.apple\.com|music\.youtube\.com|bandcamp\.com|tidal\.com)$/],
  ['map', /(^|\.)(maps\.|openstreetmap\.org|waze\.com|mapquest\.com)/],
  ['code', /(^|\.)(github\.com|gitlab\.com|bitbucket\.org|stackoverflow\.com|codepen\.io|replit\.com|developer\.)/],
  ['shop', /(^|\.)(amazon\.|ebay\.|etsy\.com|walmart\.com|target\.com|shopify\.com|aliexpress\.com|bestbuy\.com)/],
  ['news', /(^|\.)(news\.|bbc\.|cnn\.com|nytimes\.com|theguardian\.com|reuters\.com|apnews\.com|washingtonpost\.com|npr\.org)/],
  ['package', /(^|\.)(goshippo\.com|ups\.com|usps\.com|fedex\.com|dhl\.com)$/],
  ['find', /(^|\.)(duckduckgo\.com|google\.com|bing\.com|startpage\.com|search\.brave\.com|ecosia\.org)$/],
]
const ART = { package: 'packages' }

export const hostOf = (url) => {
  try {
    return new URL(url).host.replace(/^www\./, '')
  } catch {
    return ''
  }
}

/** Pixel icon name for an address, or null when the favicon should be used. */
export function siteArt(url) {
  if (!url || /^bit:/.test(url)) return 'home'
  const host = hostOf(url)
  if (!host) return 'globe'
  const hit = KINDS.find(([, re]) => re.test(host))
  return hit ? ART[hit[0]] || hit[0] : null
}

export default function SiteIcon({ url, size = 32, favicon, isPrivate }) {
  const [failed, setFailed] = useState(false)
  // Private tabs never ask anyone for a favicon.
  const art = siteArt(url) || (isPrivate ? 'private' : failed ? 'globe' : null)
  if (art) return <PixelIcon name={art} size={size} />
  const inner = size > 27 ? 24 : 20
  return <Image source={{ uri: favicon || `https://icons.duckduckgo.com/ip3/${hostOf(url)}.ico` }} onError={() => setFailed(true)} fadeDuration={0} style={{ width: inner, height: inner, margin: (size - inner) / 2 }} accessibilityIgnoresInvertColors />
}
