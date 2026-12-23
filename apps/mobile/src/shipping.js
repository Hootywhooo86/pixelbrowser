// Shipping desk data on the phone: your links between files and packages
// (this phone only, like the files) and what you recorded about a package
// (saved on the package itself, so it syncs).

import { getState, update, useStore, putRecord } from './store'
import { addPackage } from './packages'
import { changeLink } from './shipping-core'

const linksOf = (s) => s?.shippingLinks || {}

/** React hook: { [fileId]: { packageId?, kind? } }. */
export const useShippingLinks = () => useStore(linksOf)

const change = (fileId, data, fileIds) => update((s) => (s.shippingLinks = changeLink(linksOf(s), fileId, data, fileIds)))

/** Link a file to a package, or '' for "no package". */
export const linkFile = (fileId, packageId, fileIds) => change(fileId, { packageId: packageId || '' }, fileIds)

/** Say what a file is: 'label', 'invoice' or 'other' (hides it from the desk). */
export const markFile = (fileId, kind, fileIds) => change(fileId, { kind }, fileIds)

function patchPackage(id, data) {
  const r = getState().records.packages?.[id]
  if (r && !r.deleted && r.data) putRecord('packages', id, { ...r.data, ...data })
}

/** Your own note of where a package is: 'moving', 'delivered' or '' (not known). */
export const setPackageStatus = (id, status) => patchPackage(id, { status: status || '', statusAt: status ? Date.now() : 0 })

/** The day a package should arrive: 'YYYY-MM-DD', or '' for none. */
export const setPackageDay = (id, expectedOn) => patchPackage(id, { expectedOn: expectedOn || '' })

/** Save a tracking number without touching one that's already saved. Returns { id, already }, or null if it isn't one. */
export function saveNumber({ number, carrier, label = '', fromUrl = '' }) {
  const n = String(number || '').replace(/[\s-]/g, '').toUpperCase()
  const had = Object.values(getState().records.packages || {}).find((r) => !r.deleted && r.data?.number === n)
  if (had) return { id: had.id, already: true }
  const id = addPackage({ number: n, carrier, label, fromUrl })
  return id ? { id, already: false } : null
}
