// pixelbrowser:// addresses, used by the home screen widget and download
// notifications. Any app or web page can open one too, so they only ever open
// something harmless, and anything not on this list is ignored.

import { Platform } from 'react-native'
import { requireOptionalNativeModule } from 'expo'

const fromWidget = (key) => {
  try {
    return !!key && Platform.OS === 'android' && !!requireOptionalNativeModule('BitShields')?.isWidgetKey?.(key)
  } catch {
    return false
  }
}

/** { action: 'search' | 'voice' | 'private' | 'download', id? }, or null. */
export function readAppLink(url) {
  const m = /^pixelbrowser:\/\/(?:(search|private)\/?|(voice)\/?(?:\?key=([\w-]{1,64}))?|(download)\/([\w-]{1,100}))$/.exec(String(url || ''))
  if (!m) return null
  // Only our own widget may turn on the microphone; others get the search box.
  if (m[2]) return { action: fromWidget(m[3]) ? 'voice' : 'search' }
  if (m[4]) return { action: 'download', id: m[5] }
  return { action: m[1] }
}
