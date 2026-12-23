// Turns a web view error into something a person can act on.

/** { kind, ignore } from a load error's code and description. */
export function classifyError({ code, description = '' } = {}, { tor = false } = {}) {
  const d = String(description)
  // The user (or the app) moved on: not a failure.
  if (/ERR_ABORTED|ERR_BLOCKED_BY_CLIENT|NSURLErrorCancelled/i.test(d) || code === -999) return { kind: 'other', ignore: true }
  if (/SSL error|ERR_CERT|ERR_SSL|certificate/i.test(d) || code === -11 || (code <= -1200 && code >= -1206)) return { kind: 'certificate' }
  if (tor && /PROXY|SOCKS|TUNNEL|CONNECTION_REFUSED/i.test(d)) return { kind: 'tor' }
  if (/INTERNET_DISCONNECTED|ERR_NETWORK_CHANGED|ERR_ADDRESS_UNREACHABLE/i.test(d) || code === -1009) return { kind: 'offline' }
  if (/NAME_NOT_RESOLVED|NAME_RESOLUTION|ERR_DNS/i.test(d) || code === -2 || code === -1003) return { kind: 'notfound' }
  if (/TIMED_OUT/i.test(d) || code === -8 || code === -1001) return { kind: 'timeout' }
  return { kind: 'other' }
}

/** Plain words for each kind. */
export function errorText(kind, host) {
  const site = host || 'this page'
  return (
    {
      offline: ["You're offline", "Bit Browser can't reach the internet. Check Wi-Fi or mobile data. The page will open when you're back online."],
      notfound: ["Can't find that site", `Nothing answered at ${site}. Check the spelling, or your internet connection.`],
      timeout: ['That took too long', `${site} didn't answer in time. It may be busy or down.`],
      certificate: ["This site isn't safe to open", `${site} couldn't prove it's really that site, so Bit Browser didn't open it.`],
      crashed: ['This page crashed', `${site} keeps running out of memory on this phone.`],
      tor: ["Tor isn't running", 'Tor mode is on, but Orbot is not connected. Open Orbot, or turn Tor off in Settings.'],
    }[kind] || ["This page didn't open", `Something went wrong while loading ${site}.`]
  )
}
