// The phone's side of downloads (Android): a copy in the phone's own Downloads
// folder, and notifications. Everything here is extra: when Android says no,
// the download itself still works. Never called for private downloads, except to
// save one the user picked.

import { PermissionsAndroid, Platform } from 'react-native'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { requireOptionalNativeModule } from 'expo'

const ASKED = 'bit-download-notes-asked'

const native = () => {
  try {
    return Platform.OS === 'android' ? requireOptionalNativeModule('BitShields') : null
  } catch {
    return null
  }
}

/** Can files go to the Downloads folder without a storage permission? */
export const phoneFolderSupported = () => !!native()?.publishDownload && Number(Platform.Version) >= 29

/** Copy a finished file to the phone's Downloads. Its address there, or null. */
export async function publish(item) {
  if (item?.status !== 'done') return null
  return (await native()?.publishDownload?.(item.path, item.filename, item.mimeType || '')) || null
}

export const unpublish = async (uri) => !!(await native()?.unpublishDownload?.(uri))

const told = new Map() // id -> when its progress was last shown

/** Show how a download is going. A quick one only gets the "finished" one. */
export function note(item) {
  if (!item || item.private) return
  const running = item.status === 'downloading'
  const now = Date.now()
  if (running && (now - item.startedAt < 1000 || now - (told.get(item.id) || 0) < 1000)) return
  if (running) told.set(item.id, now)
  else told.delete(item.id)
  try {
    native()?.downloadNote?.(item.id, item.filename, running ? 'running' : item.status, running && item.progress ? Math.round(item.progress * 100) : -1)
  } catch {}
}

export function clearNote(id) {
  told.delete(id)
  try {
    native()?.clearDownloadNote?.(id)
  } catch {}
}

/** App start: no download is running yet, whatever the notifications say. */
export function clearRunningNotes() {
  try {
    native()?.clearRunningDownloadNotes?.()
  } catch {}
}

/** Android 13 and later: ask once, at the first download, and take no for an answer. */
export async function askForNotes() {
  try {
    if (Number(Platform.Version) < 33 || native()?.downloadNotesAllowed?.() !== false) return
    if (await AsyncStorage.getItem(ASKED)) return
    await AsyncStorage.setItem(ASKED, '1')
    await PermissionsAndroid.request('android.permission.POST_NOTIFICATIONS')
  } catch {}
}
