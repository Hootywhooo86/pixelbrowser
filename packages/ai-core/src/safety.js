// Guard rails for the assistant: when to ask before reading a page, and
// which agent actions need the user's OK first.

const SENSITIVE_HOSTS =
  /(^|\.)(paypal|venmo|chase|wellsfargo|bankofamerica|citi|capitalone|americanexpress|amex|schwab|fidelity|vanguard|coinbase|robinhood|kraken|binance|mychart|healthcare|irs|ssa|1password|bitwarden|lastpass|dashlane)\.|bank|banking|patient|medical|health/i

const RISKY_WORDS =
  /\b(buy|purchase|pay|payment|place (my |your )?(order|bid)|bid now|complete (my |your )?order|checkout|check out|order now|confirm|submit|send|post|publish|tweet|reply|share now|invite|delete|remove|erase|deactivate|close (my )?account|cancel (my )?(account|subscription|order)|transfer|withdraw|deposit|subscribe|renew|upgrade|start (my |your )?(free )?trial|sign up|book now|reserve|donate|accept|agree|approve|authori[sz]e|log ?in|sign ?in|unsubscribe|(change|reset|update) (my |your )?(password|email|phone|address|pin)|save changes)\b/i

// The same ideas on pages in other languages (plain substrings, lower case).
const RISKY_FOREIGN = [
  'acheter', 'payer', 'commander', 'envoyer', 'supprimer', 'valider', 'publier', 'se connecter',
  'comprar', 'pagar', 'enviar', 'eliminar', 'borrar', 'confirmar', 'publicar', 'iniciar sesión', 'excluir', 'apagar', 'finalizar pedido',
  'kaufen', 'bezahlen', 'bestellen', 'senden', 'löschen', 'bestätigen', 'abschicken', 'anmelden', 'kündigen',
  'acquista', 'paga ora', 'invia', 'elimina', 'conferma', 'ordina',
  'kopen', 'betalen', 'verzenden', 'verwijderen', 'bevestigen',
  'купить', 'оплатить', 'отправить', 'удалить', 'подтвердить',
  '購入', '注文', '支払', '送信', '削除', '確定', '购买', '付款', '支付', '发送', '删除', '确认', '提交', '구매', '결제', '보내기', '삭제', '확인',
]

const SECRET_FIELDS = /(password|passcode|passphrase|\bpin\b|cvv|cvc|card.?(number|no\b)|\bcard\b|cc-|ssn|social sec|security code|one-time-code|\botp\b|verification code|2fa|iban|routing|account.?number)/i
const PERSONAL_FIELDS = /(e-?mail|phone|\btel\b|first.?name|last.?name|full.?name|your name|given-name|family-name|street|address|post.?code|postal|\bzip\b|birth|bday)/i
const MESSAGE_FIELDS = /\b(message|comment|reply|chat|caption|status update|what's on your mind)\b/i

/** Page text shown to the user inside a question: one short line, no quotes or invisible characters that could fake our own wording. */
export function cleanLabel(text, max = 60) {
  return String(text || '')
    .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]/g, ' ')
    .replace(/["“”«»`]/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max)
}

export const isRiskyText = (text) => {
  const t = String(text || '')
  if (RISKY_WORDS.test(t)) return true
  const low = t.toLowerCase()
  return RISKY_FOREIGN.some((w) => low.includes(w))
}

/** Every name the page gives an element. The visible text counts too: a page can call a "Buy now" button "Next" for screen readers. */
export const elementWords = (el = {}) => [el.label, el.text].filter(Boolean).join(' ')
const fieldWords = (el = {}) => [el.label, el.name, el.autocomplete].filter(Boolean).join(' ')

/** What kind of value a field takes: 'secret' (passwords, cards, codes), 'personal', 'search' or 'text'. */
export function fieldKind(el = {}) {
  if (el.secret || el.type === 'password' || SECRET_FIELDS.test(fieldWords(el))) return 'secret'
  if (el.search || el.type === 'search') return 'search'
  if (el.personal || el.type === 'email' || el.type === 'tel' || PERSONAL_FIELDS.test(fieldWords(el))) return 'personal'
  return 'text'
}

export const isTextField = (el = {}) =>
  el.type === 'contenteditable' || el.tag === 'textarea' || (el.tag === 'input' && !/^(submit|button|image|reset|checkbox|radio|file|range|color)$/.test(el.type || ''))

export function isSensitivePage(page = {}) {
  if (page.hasPassword) return 'This page has a password field.'
  let host = ''
  try {
    host = new URL(page.url).hostname
  } catch {
    return null
  }
  if (SENSITIVE_HOSTS.test(host)) return `${host} looks like a banking, health or password site.`
  return null
}

/** Returns a reason string if the action should be confirmed, else null. */
export function riskyActionReason(action, element) {
  if (!element) return null
  const shown = cleanLabel(element.label || element.text || element.name || element.type)
  if (action.kind === 'press') {
    // Enter or Space does whatever the focused element does.
    if (!isActivationKey(action.key)) return null
    if (element.tag === 'iframe') return `Pressing ${cleanLabel(action.key, 20)} inside an embedded form.`
    if (isTextField(element)) return isEnter(action.key) ? riskyActionReason({ kind: 'type', text: element.value || '', submit: true, pressed: true }, element) : null
    return riskyActionReason({ kind: 'click' }, element)
  }
  if (action.kind === 'type') {
    const kind = fieldKind(element)
    if (kind === 'secret' && !action.pressed) return `Typing into a sensitive field (${shown}).`
    // Pressing Enter in a message box sends it; in a search box it just searches.
    if (action.submit) {
      const words = fieldWords(element)
      if (element.tag === 'textarea' || element.type === 'contenteditable' || isRiskyText(words) || (kind !== 'search' && MESSAGE_FIELDS.test(words))) {
        return `Typing and sending "${cleanLabel(action.text) || shown}".`
      }
      if (kind === 'secret' || kind === 'personal' || (!element.form?.search && (element.form?.secret || element.form?.personal))) return `Sending the form with "${shown}".`
    }
    return null
  }
  if (action.kind === 'click') {
    if (isRiskyText(elementWords(element))) return `Clicking "${cleanLabel(element.text && element.text !== element.label ? `${element.label} / ${element.text}` : element.label, 100)}".`
    const submits = element.type === 'submit' || element.type === 'image'
    if (submits && element.form && !element.form.search && (element.form.secret || element.form.personal)) return `Sending a form with your details ("${shown}").`
  }
  return null
}

const isEnter = (key) => /^(enter|return)$/i.test(String(key || ''))
export const isActivationKey = (key) => isEnter(key) || /^(space|spacebar| )$/i.test(String(key || ''))

/** Is this still the element we judged? Anything a person would read on it must be the same. */
export function sameElement(a, b) {
  if (!a || !b) return false
  const id = (e) => JSON.stringify([e.tag, e.type || '', e.label || '', e.text || '', e.href || '', e.name || '', e.autocomplete || '', !!e.secret, !!e.personal, e.form ? [e.form.action, !!e.form.search, !!e.form.secret, !!e.form.personal] : null])
  return id(a) === id(b)
}

export function isAllowedUrl(url) {
  try {
    const u = new URL(url)
    return u.protocol === 'https:' || u.protocol === 'http:'
  } catch {
    return false
  }
}
