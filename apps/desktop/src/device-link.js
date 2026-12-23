// Send to device on the computer: hand a tab or a small file to your phone
// (or another computer in the same sync chain), answer what arrives, and
// "Pick up where you left off". The rules, limits and encryption live in
// @pixelbrowser/sync-core/device-link; this is storage, menus and prompts.
//
// Nothing that arrives opens or saves by itself: it waits in an info bar and
// in Library → Devices until you answer. Nothing is ever run.

const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')
const { app, dialog } = require('electron')
const { SyncClient } = require('@pixelbrowser/sync-core')
const link = require('@pixelbrowser/sync-core/device-link')
const store = require('./store')

const CHECK_MS = 30_000

const ctx = {} // filled by init(): windows, realUrl, openWindow, openSettings, notifyLibrary, saveReceivedFile, kidsOn
let file = null // pixel-link.json
let running = null
let again = false
let lastError = ''
let timer = null
const asked = new Set() // items already shown in an info bar

const me = () => ({ id: store.settings.data.deviceId, name: store.settings.data.deviceName, platform: 'computer' })
const code = () => store.secrets.get('syncCode')
const enabled = () => !!code() && !!store.settings.data.sync.server
const state = () => file.data
const client = () => new SyncClient({ server: store.settings.data.sync.server, code: code(), deviceId: me().id })

// ---------- files waiting to go out ----------

const outDir = () => path.join(app.getPath('userData'), 'link-out')
const outFile = (id) => path.join(outDir(), `${String(id).replace(/[^A-Za-z0-9-]/g, '')}.b64`)
const blobs = { get: async (id) => fs.promises.readFile(outFile(id), 'utf8') }
const dropBlob = (id) => fs.rmSync(outFile(id), { force: true })

function dropOldBlobs() {
  const waiting = new Set(state().sent.filter((x) => x.kind === 'file' && x.state === 'queued').map((x) => path.basename(outFile(x.id))))
  let names = []
  try {
    names = fs.readdirSync(outDir())
  } catch {}
  for (const n of names) if (!waiting.has(n)) fs.rmSync(path.join(outDir(), n), { force: true })
}

// ---------- rounds ----------

function changed() {
  file.save()
  ctx.notifyLibrary?.()
}

/** Send what's waiting and check for new things. Runs one at a time; a call during a round runs another after it. */
function check() {
  if (!file || !enabled()) return Promise.resolve()
  if (running) {
    again = true
    return running
  }
  running = (async () => {
    try {
      const before = JSON.stringify(state())
      const round = await link.linkRound({ client: client(), state: state(), me: me(), blobs })
      if (!enabled()) return // left the chain meanwhile
      round.commit(state())
      round.done.forEach(dropBlob)
      lastError = ''
      if (JSON.stringify(state()) !== before) changed()
    } catch (err) {
      lastError = err.message
    } finally {
      running = null
    }
    showWaiting()
    if (again) {
      again = false
      return check()
    }
  })()
  return running
}

// ---------- answering ----------

const hostOf = (url) => {
  try {
    return new URL(url).host
  } catch {
    return ''
  }
}
const sizeText = (n) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`)
const normalWindow = () => [...ctx.windows.values()].find((w) => !w.isPrivate && !w.win.isDestroyed() && !w.locked)

/** One info bar per item, in a normal window. Closing the bar leaves the item in Library → Devices. */
function showWaiting() {
  const pw = normalWindow()
  if (!pw || !enabled()) return
  for (const item of link.linkInbox(state())) {
    if (asked.has(item.id)) continue
    asked.add(item.id)
    const isFile = item.kind === 'file'
    pw.prompt({
      kind: 'info',
      label: 'DEVICES',
      text: isFile ? `File from ${item.fromName}: ${item.name} (${sizeText(item.size)})` : `Tab from ${item.fromName}: ${item.title.slice(0, 90)} (${hostOf(item.url)})`,
      buttons: [{ id: isFile ? 'save' : 'open', label: isFile ? 'SAVE' : 'OPEN', hot: true }, { id: 'dismiss', label: 'DISMISS' }, { id: 'later', label: 'LATER' }],
      key: `link:${item.id}`,
    }).then((a) => (a === 'save' || a === 'open' || a === 'dismiss' ? answer(item.id, a, pw).catch((err) => pw.toast(err.message)) : null))
  }
}

/** The user's answer to a received item. The only place a received tab is opened or a file is written. */
async function answer(id, action, pw = normalWindow()) {
  const item = link.linkInbox(state()).find((i) => i.id === id)
  if (!item) throw new Error('That was taken back, or has expired.')
  if (action === 'dismiss') link.answerItem(state(), id, 'dismissed')
  else if (action === 'open' && item.kind === 'tab') {
    link.answerItem(state(), id, 'opened')
    openTab(item, pw)
  } else if (action === 'save' && item.kind === 'file') {
    const data = Buffer.from(await link.fetchFile({ client: client(), item }), 'base64')
    if (!link.answerItem(state(), id, 'saved')) return // answered twice
    ctx.saveReceivedFile(item.name, data, pw)
  } else throw new Error('Unknown answer.')
  ctx.windows.forEach((w) => w.dismissPrompts((p) => p.key === `link:${id}`))
  changed()
  check()
}

function openTab(item, pw) {
  // Sent from a private tab: open it privately here too.
  if (item.private && !ctx.kidsOn()) return ctx.openWindow({ isPrivate: true, url: item.url })
  if (!pw || pw.isPrivate || pw.win.isDestroyed()) return ctx.openWindow({ url: item.url })
  const tab = pw.createTab(item.url)
  pw.selectTab(tab.id)
  pw.win.focus()
  const wc = tab.view.webContents
  if (item.scroll) wc.once('did-finish-load', () => wc.executeJavaScript(link.restoreScrollJS(item.scroll)).catch(() => {}))
}

// ---------- sending ----------

const devices = () => link.linkDevices(state(), { me: me().id })

/** Only ever called from the menu of the tab being sent, private or not. */
async function sendTab(pw, tab, to) {
  const url = ctx.realUrl(tab)
  const wc = tab.view.webContents
  const scroll = tab.pendingUrl || tab.reader ? 0 : await wc.executeJavaScript(link.READ_SCROLL_JS).catch(() => 0)
  try {
    const x = link.sendTab(state(), { me: me(), to, id: crypto.randomUUID(), url, title: tab.reader ? tab.reader.title : tab.pendingUrl ? tab.pendingTitle : wc.getTitle(), scroll, fromPrivate: pw.isPrivate })
    // A private tab's address stays in memory until it's sent, never on disk.
    if (!pw.isPrivate) changed()
    pw.toast(`Sending to ${x.toName}`)
    await check()
    const now = state().sent.find((s) => s.id === x.id)
    if (now?.state === 'queued') {
      if (pw.isPrivate) {
        state().sent = state().sent.filter((s) => s.id !== x.id)
        pw.toast("Couldn't reach the sync server, so the private tab wasn't sent.")
      } else pw.toast(`It'll go to ${x.toName} when the sync server can be reached.`)
    } else pw.toast(`Sent to ${x.toName}`)
  } catch (err) {
    pw.toast(err.message)
  }
}

async function sendFile(parent, to, toast) {
  const res = await dialog.showOpenDialog(parent, { title: 'Send a file', buttonLabel: 'Send', properties: ['openFile'] })
  const from = res.filePaths?.[0]
  if (res.canceled || !from) return null
  const id = crypto.randomUUID()
  try {
    const { size } = await fs.promises.stat(from)
    link.checkFile({ name: path.basename(from), size })
    const data = await fs.promises.readFile(from)
    fs.mkdirSync(outDir(), { recursive: true })
    fs.writeFileSync(outFile(id), data.toString('base64'), { mode: 0o600 })
    const x = link.sendFile(state(), { me: me(), to, id, name: path.basename(from), size: data.length })
    changed()
    toast?.(`Sending ${x.name} to ${x.toName}`)
    check()
    return x.id
  } catch (err) {
    dropBlob(id)
    toast?.(err.message)
    return null
  }
}

const noDevices = () =>
  enabled()
    ? [{ label: 'No other devices yet. Open an up-to-date Bit Browser on them.', enabled: false }]
    : [{ label: 'Set up sync first…', click: () => ctx.openSettings('sync') }]

/** Menu entries for one tab (tab menu, page menu, app menu). */
function menuItems(pw, tab) {
  if (!tab || !link.linkUrl(ctx.realUrl(tab))) return []
  const list = devices()
  return [{ label: pw.isPrivate ? 'Send this private tab to' : 'Send this tab to', submenu: list.length ? list.map((d) => ({ label: d.name, click: () => sendTab(pw, tab, d.id) })) : noDevices() }]
}

const pickUp = () => (enabled() ? link.pickUpTabs(store.records.data.tabs, { me: me().id }) : [])

/** Extra entries for the app menu of a normal window. */
function appMenuItems(pw) {
  if (pw.isPrivate) return []
  const list = devices()
  const recent = pickUp().slice(0, 4)
  return [
    { label: 'Send a file to', submenu: list.length ? list.map((d) => ({ label: d.name, click: () => sendFile(pw.win, d.id, (t) => pw.toast(t)) })) : noDevices() },
    ...(recent.length
      ? [{ label: 'Pick up where you left off', submenu: recent.map((d) => ({ label: d.deviceName, submenu: d.tabs.map((t) => ({ label: t.title.slice(0, 70).replace(/&/g, '&&'), click: () => pw.selectTab(pw.createTab(t.url).id) })) })) }]
      : []),
  ]
}

// ---------- commands for the Library window (through the guarded 'v05' IPC) ----------

function overview() {
  const pub = ({ id, kind, fromName, title, url, name, size, createdAt, expiresAt, private: priv }) => ({ id, kind, fromName, title, url, name, size, createdAt, expiresAt, private: !!priv })
  return {
    enabled: enabled(),
    error: enabled() ? lastError : '',
    limit: link.LINK.FILE_BYTES,
    devices: devices(),
    waiting: link.linkInbox(state()).map(pub),
    sent: state().sent.slice().reverse().map((x) => ({ id: x.id, kind: x.kind, toName: x.toName, title: x.kind === 'file' ? x.name : x.title, createdAt: x.createdAt, state: x.state, text: link.SENT_TEXT[x.state] || '', canCancel: ['queued', 'sent', 'delivered'].includes(x.state) })),
    pickUp: pickUp(),
  }
}

const COMMANDS = {
  'link-overview': () => overview(),
  'link-check': async () => (await check(), overview()),
  'link-answer': async (_e, id, action) => (await answer(String(id), String(action)), overview()),
  'link-cancel': (_e, id) => {
    if (link.cancelSent(state(), String(id))) {
      dropBlob(String(id))
      changed()
      check()
    }
    return overview()
  },
  'link-send-file': async (e, to) => {
    let said = ''
    await sendFile(require('electron').BrowserWindow.fromWebContents(e.sender), String(to), (t) => (said = t))
    return { ...overview(), message: said }
  },
}

/** Call before the sync code is deleted (leaving the chain), so other devices stop listing this one. */
async function leave() {
  if (!file) return
  if (enabled()) await link.unlink({ client: client(), me: me() }).catch(() => {})
  clear()
}

/** Forget everything sent and received here. */
function clear() {
  if (!file) return
  file.data = link.linkState()
  asked.clear()
  file.save()
  dropOldBlobs()
  ctx.notifyLibrary?.()
}

function init(c) {
  Object.assign(ctx, c)
  app.whenReady().then(() => {
    file = new store.JsonFile('pixel-link.json', {})
    file.data = link.linkState(file.data)
    const write = file.flush
    file.flush = () => write.call(Object.assign(Object.create(file), { data: link.savable(state()) }))
    dropOldBlobs()
    clearInterval(timer)
    timer = setInterval(() => check(), CHECK_MS)
    setTimeout(() => check(), 4000)
  })
}

module.exports = { init, check, leave, clear, menuItems, appMenuItems, COMMANDS }
