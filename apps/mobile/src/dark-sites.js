// Dark websites (Settings → Appearance). Android's web view does the work: it
// uses a site's own dark version or recolours the page, and leaves photos and
// videos alone (BitDark in modules/bit-shields).

import { Platform } from 'react-native'
import { requireOptionalNativeModule } from 'expo'
import { isLightTheme } from './theme'

export const DARK_CHOICES = [
  ['off', 'Off', 'Websites look the way they were made'],
  ['on', 'On', 'Every website gets a dark page. Photos and videos keep their colours'],
  ['theme', 'Follow theme', 'Dark websites when your Bit Browser theme is dark'],
]

/** Page colour before a dark site has drawn anything, so nothing flashes white. */
export const DARK_PAGE = '#121212'

let supported = null
export function darkSitesSupported() {
  if (supported === null) {
    try {
      supported = Platform.OS === 'android' && !!requireOptionalNativeModule('BitShields')?.darkSitesSupported?.()
    } catch {
      supported = false
    }
  }
  return supported
}

/** Are websites shown dark with this setting ('off' | 'on' | 'theme')? */
export const darkWith = (mode) => darkSitesSupported() && (mode === 'on' || (mode === 'theme' && !isLightTheme()))
