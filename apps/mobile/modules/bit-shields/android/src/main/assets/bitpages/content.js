// Between web pages and the app. Page scripts hand their messages over with a
// DOM event; the app checks every one (src/browser/messages.js).
document.addEventListener(
  'bit-page-message',
  (e) => {
    e.stopImmediatePropagation()
    if (typeof e.detail === 'string') browser.runtime.sendNativeMessage('bitPage', { data: e.detail }).catch(() => {})
  },
  true
)
// A new page is here. The app learns which tab it's in, to run scripts there.
if (window === window.top)
  browser.runtime.sendMessage('tab').then((tab) => browser.runtime.sendNativeMessage('bitPage', { tab, url: location.href })).catch(() => {})
