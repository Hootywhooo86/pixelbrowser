// The app speaks in sentence case. Older labels were written in capitals for
// the previous font; sentence() turns those into normal words and leaves
// anything that already has small letters alone.

const KEEP = ['PDF', '2FA', 'AI', 'QR', 'URL', 'URLS', 'PC', 'XP', 'HTTPS', 'HTTP', 'VPN', 'OK', 'ID', 'USPS', 'UPS', 'DHL', 'CSV', 'HTML', 'JSON', 'TV', 'API', 'GB', 'MB', 'KB', 'USB', 'PIN', 'EMDR', 'RSS', 'UI']
const NAMES = { bitter: 'Bitter', bit: 'Bit', browser: 'browser', '128bittracker': '128bitTracker', android: 'Android', google: 'Google', iphone: 'iPhone', tor: 'Tor', chrome: 'Chrome', bitwarden: 'Bitwarden', '1password': '1Password', bitcaller: 'BitCaller' }

export function sentence(text) {
  if (typeof text !== 'string' || /[a-z]/.test(text) || !/[A-Z]{2}/.test(text)) return text
  const out = text.replace(/[A-Z0-9']+/g, (w) => (KEEP.includes(w) ? w : NAMES[w.toLowerCase()] || (/^[A-Z0-9']+$/.test(w) ? w.toLowerCase() : w)))
  return out.replace(/Bit browser/g, 'Bit Browser').replace(/^([^A-Za-z0-9]*)([a-z])/, (m, a, b) => a + b.toUpperCase()).replace(/([.?!]\s+)([a-z])/g, (m, a, b) => a + b.toUpperCase())
}
