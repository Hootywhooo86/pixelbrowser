// Runs the app's page scripts: some before every page starts ("scripts"), some
// right now in one tab ("run"). They work on sites with strict script rules too.
let port = null
let queue = Promise.resolve()
const wait = (ms) => new Promise((r) => setTimeout(r, ms))

const jobs = {
  async scripts({ n, list, shield }) {
    try {
      // The app allows this just after the extension starts.
      for (let i = 0; i < 100 && !browser.userScripts; i++) await wait(50)
      const next = JSON.parse(list).map((s) => ({
        id: s.id,
        matches: s.matches || ['<all_urls>'],
        ...(s.excludeMatches?.length ? { excludeMatches: s.excludeMatches } : {}),
        allFrames: !!s.allFrames,
        runAt: s.runAt || 'document_start',
        world: 'MAIN',
        js: [{ code: s.code }],
      }))
      // Bit Shields' page script comes first.
      if (shield) next.unshift({ id: 'shield', matches: ['<all_urls>'], allFrames: true, runAt: 'document_start', world: 'MAIN', js: [{ code: shield }] })
      await browser.userScripts.unregister()
      if (next.length) await browser.userScripts.register(next)
      port?.postMessage({ type: 'done', n })
    } catch (e) {
      port?.postMessage({ type: 'done', n, error: String(e) })
    }
  },
  async run({ tab, code }) {
    try {
      await browser.userScripts.execute({ target: { tabId: tab }, world: 'MAIN', injectImmediately: true, js: [{ code }] })
    } catch (e) {
      port?.postMessage({ type: 'log', text: `run: ${e}` })
    }
  },
}

function connect() {
  port = browser.runtime.connectNative('bitPages')
  port.onMessage.addListener((m) => {
    // In order, but one page that never answers can't hold up the rest.
    if (m.type === 'scripts') queue = queue.then(() => jobs.scripts(m))
    else if (m.type === 'run') queue.then(() => jobs.run(m))
  })
  port.onDisconnect.addListener(() => {
    port = null
    setTimeout(connect, 250)
  })
}
connect()
browser.runtime.onMessage.addListener((m, sender, answer) => {
  if (m === 'tab') answer(sender.tab?.id)
})
