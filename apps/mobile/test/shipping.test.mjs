import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import {
  classifyFile, siteOfFile, packageForFile, numbersInName, shippingFiles, packageState, groupPackages, dayKey, dayFromNow, parseDay, showDay,
  packageMatches, fileMatches, changeLink, READ_TRACKING_JS, numbersOnPage,
} from '../src/shipping-core.js'

const NOW = new Date(2026, 11, 23, 15).getTime()
const UPS = '1Z999AA10123456784'
const USPS = '9400111899223197428490'
const pdf = (filename, more = {}) => ({ id: filename, filename, url: '', mimeType: 'application/pdf', status: 'done', startedAt: NOW, ...more })
const pkg = (id, number, more = {}) => ({ id, number, carrier: 'ups', carrierName: 'UPS', label: '', addedAt: NOW, ...more })

test('labels and invoices are recognised by name or site', () => {
  const kind = (name, more) => classifyFile(pdf(name, more)).kind
  for (const n of ['label.pdf', 'shipping-label_22.pdf', 'ShippingLabel.pdf', 'Labels (3).pdf', 'return label.pdf', 'waybill-9.pdf', 'shippo_123.pdf']) assert.equal(kind(n), 'label', n)
  for (const n of ['invoice-1.pdf', 'Commercial_Invoice.pdf', 'packing_slip.pdf', 'shippo-invoice.pdf']) assert.equal(kind(n), 'invoice', n)
  for (const n of ['statement.pdf', 'labelled-diagram.pdf', 'download.pdf']) assert.equal(kind(n), 'other', n)
  assert.equal(kind('label.zip', { mimeType: 'application/zip' }), 'other')
  const s3 = { url: 'https://shippo-delivery-east.s3.amazonaws.com/abc.pdf?Signature=x' }
  assert.equal(siteOfFile(s3), 'Shippo')
  assert.deepEqual(classifyFile(pdf('ab12cd.pdf', s3)), { kind: 'label', why: 'From Shippo', site: 'Shippo' })
  assert.equal(siteOfFile({ url: 'https://goshippo.com.evil.example/a.pdf' }), '')
  assert.equal(classifyFile(pdf('label.pdf'), 'other').kind, 'other')
  assert.equal(classifyFile(pdf('x.pdf'), 'invoice').why, 'Marked by you')
})

test('private and unfinished downloads never appear, even when marked', () => {
  const list = [pdf('label-a.pdf', { private: true }), pdf('label-b.pdf', { status: 'failed' }), pdf('label-c.pdf'), pdf('x.pdf', { isPrivate: true }), pdf('scan.pdf')]
  const { papers, others } = shippingFiles(list, [], { 'label-a.pdf': { kind: 'label' } })
  assert.deepEqual(papers.map((r) => r.file.id), ['label-c.pdf'])
  assert.deepEqual(others.map((r) => r.file.id), ['scan.pdf'])
})

test('a file belongs to a package only by your link or its exact number', () => {
  const pkgs = [pkg('a', UPS), pkg('b', USPS)]
  assert.deepEqual(packageForFile(pdf(`label_${UPS}.pdf`), pkgs), { pkg: pkgs[0], how: 'number' })
  assert.equal(packageForFile(pdf('l.pdf', { url: `https://x.com/l?n=${USPS}` }), pkgs).pkg.id, 'b')
  assert.equal(packageForFile(pdf('9400 1118 9922 3197 4284 90 label.pdf'), pkgs).pkg.id, 'b')
  assert.equal(packageForFile(pdf(`label_9${USPS}.pdf`), pkgs), null) // part of a longer number
  assert.equal(packageForFile(pdf('label.pdf'), pkgs), null)
  assert.equal(packageForFile(pdf(`${UPS} ${USPS}.pdf`), pkgs), null) // two: not known
  assert.equal(packageForFile(pdf(`label_${UPS}.pdf`), pkgs, { packageId: 'b' }).how, 'linked')
  assert.equal(packageForFile(pdf(`label_${UPS}.pdf`), pkgs, { packageId: '' }), null)
  assert.equal(packageForFile(pdf('label.pdf'), pkgs, { packageId: 'deleted' }), null)
})

test('unsaved numbers in a file name are offered; dates and order numbers are not', () => {
  assert.deepEqual(numbersInName(pdf(`label_${UPS}.pdf`)).map((t) => t.number), [UPS])
  assert.deepEqual(numbersInName(pdf(`label_${UPS}.pdf`), [pkg('a', UPS)]), [])
  for (let i = 0; i < 50; i++) assert.deepEqual(numbersInName(pdf(`label_${1766500000 + i}.pdf`)), [])
})

test('status comes only from what was recorded', () => {
  const s = (more) => packageState(pkg('a', UPS, more), NOW)
  assert.deepEqual(s({}), { group: 'unknown', text: 'No status yet' })
  assert.deepEqual(s({ addedAt: NOW - 90 * 86400000 }).group, 'unknown') // old isn't late
  assert.deepEqual(s({ expectedOn: '2026-12-26' }), { group: 'unknown', text: 'No status yet, expected Dec 26' })
  assert.deepEqual(s({ status: 'moving' }), { group: 'moving', text: 'Marked on the way' })
  assert.deepEqual(s({ status: 'moving', expectedOn: '2026-12-23' }), { group: 'moving', text: 'Marked on the way, expected today' })
  assert.deepEqual(s({ status: 'moving', expectedOn: '2026-12-22' }), { group: 'late', text: 'Expected Dec 22, 1 day ago. Not marked delivered' })
  assert.equal(s({ expectedOn: '2026-12-20' }).group, 'late')
  assert.deepEqual(s({ status: 'delivered', statusAt: NOW, expectedOn: '2026-12-01' }), { group: 'delivered', text: 'Marked delivered Dec 23' })
  assert.equal(s({ expectedOn: 'soon', status: 'weird' }).text, 'No status yet')
  const g = groupPackages([pkg('a', UPS), pkg('b', USPS, { expectedOn: '2026-12-02' }), pkg('c', 'X', { expectedOn: '2026-12-01' })], NOW)
  assert.deepEqual([g.late.map((p) => p.id), g.unknown.map((p) => p.id), g.moving, g.delivered], [['c', 'b'], ['a'], [], []])
})

test('days', () => {
  assert.equal(dayKey(NOW), '2026-12-23')
  assert.equal(dayFromNow(9, NOW), '2027-01-01')
  assert.equal(parseDay(' 2026-2-3 '), '2026-02-03')
  for (const d of ['2026-02-30', '2026-13-01', 'x', '', null]) assert.equal(parseDay(d), '')
  assert.equal(showDay('2026-02-03'), 'Feb 3')
})

test('search finds names, carriers and numbers with or without spaces', () => {
  const p = pkg('a', USPS, { label: 'Blue lamp for Sam', carrierName: 'USPS' })
  for (const q of ['', 'lamp sam', 'usps', '9400 1118', '2849-0']) assert.ok(packageMatches(p, q), q)
  assert.ok(!packageMatches(p, 'red lamp'))
  const [r] = shippingFiles([pdf(`label_${USPS}.pdf`)], [p]).papers
  assert.ok(fileMatches(r, 'sam') && fileMatches(r, 'label') && !fileMatches(r, 'ups red'))
})

test('links change one file and forget files that are gone', () => {
  const old = { a: { packageId: 'p' }, gone: { kind: 'label' } }
  assert.deepEqual(changeLink(old, 'a', { kind: 'invoice' }, ['a', 'b']), { a: { packageId: 'p', kind: 'invoice' } })
  assert.deepEqual(old.a, { packageId: 'p' })
  assert.deepEqual(changeLink(undefined, 'b', { packageId: '' }, []), { b: { packageId: '' } })
})

test('the page script returns only text near numbers, and the app checks them', () => {
  const innerText = `Hello secret stuff ${'x '.repeat(200)} Tracking: ${UPS} shipped. ${'y '.repeat(200)} order 1234567890123 call 403-555-0100`
  const text = vm.runInNewContext(READ_TRACKING_JS, { document: { body: { innerText } } })
  assert.ok(!text.includes('secret'))
  assert.deepEqual(numbersOnPage(text, [pkg('a', UPS)]).map((t) => [t.number, t.carrierName, t.saved]), [[UPS, 'UPS', true]])
  assert.equal(vm.runInNewContext(READ_TRACKING_JS, { document: {} }), '')
})
