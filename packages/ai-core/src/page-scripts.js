// JavaScript that runs inside web pages to read them and act on them.
// These are plain source strings (not functions) because the mobile JS
// engine (Hermes) can't turn compiled functions back into source.
// Each script is an expression that evaluates to a JSON-serializable value.

const MAX_PAGE_CHARS = 24000

export const EXTRACT_PAGE = `(() => {
  const pick = document.querySelector('article, main, [role=main]');
  let root = pick && (pick.innerText || '').trim().length > 400 ? pick : document.body;
  const text = ((root && root.innerText) || '').replace(/[ \\t]+/g, ' ').replace(/\\n{3,}/g, '\\n\\n').trim();
  const sel = String(window.getSelection ? window.getSelection() : '');
  return {
    title: document.title,
    url: location.href,
    text: text.slice(0, ${MAX_PAGE_CHARS}),
    truncated: text.length > ${MAX_PAGE_CHARS},
    selection: sel.slice(0, 4000),
    hasPassword: !!document.querySelector('input[type=password]'),
  };
})()`

// Describes one element the same way everywhere (look, the check right before
// an action, and the focused element), so the guard rails judge real facts:
// the accessible name AND the visible text, the field's <label>, and what
// the form around it asks for. Values of secret fields never leave the page.
const DESCRIBE = `(el) => {
  const clean = (s, n) => String(s || '').replace(/\\s+/g, ' ').trim().slice(0, n);
  const SECRET = /pass(word|wd|code|phrase)|\\bpin\\b|cvv|cvc|card.?(number|no)|cc-(number|csc|exp)|\\bssn\\b|social sec|security code|one-time-code|\\botp\\b|verification|2fa|iban|routing|account.?number/i;
  const PERSONAL = /^(name|given-name|family-name|additional-name|email|tel|bday|sex|street-address|address-|postal-code|country|organization|username)|e-?mail|phone|first.?name|last.?name|full.?name|your name|street|address|post.?code|zip|birth/i;
  const fieldText = (f) => clean([f.getAttribute('autocomplete'), f.getAttribute('aria-label'), f.labels && f.labels[0] && f.labels[0].innerText, f.placeholder, f.name, f.id].filter(Boolean).join(' | '), 300);
  const isSecret = (f) => f.type === 'password' || SECRET.test(fieldText(f));
  const isPersonal = (f) => f.type === 'email' || f.type === 'tel' || (f.getAttribute('autocomplete') || '').split(' ').some((t) => PERSONAL.test(t)) || PERSONAL.test(fieldText(f));
  const isSearch = (f) => f.type === 'search' || f.getAttribute('role') === 'searchbox' || /^(q|s|query|search|keywords?|k)$/i.test(f.name || '') || /search/i.test(fieldText(f));
  const tag = el.tagName.toLowerCase();
  const button = tag === 'button' || (tag === 'input' && /^(submit|button|image|reset)$/.test(el.type));
  const field = !button && (tag === 'input' || tag === 'textarea' || tag === 'select' || el.isContentEditable);
  const secret = field && tag !== 'select' && !el.isContentEditable && isSecret(el);
  const label = field && !el.isContentEditable
    ? clean(el.getAttribute('aria-label') || (el.labels && el.labels[0] && el.labels[0].innerText) || el.placeholder || el.title || el.name, 80)
    : clean(el.getAttribute('aria-label') || (el.isContentEditable ? el.getAttribute('data-placeholder') : el.innerText || (button && el.value)) || el.title || el.alt || el.name, 80);
  const text = field ? '' : clean(el.innerText || (button && el.value), 80);
  const f = el.form || (el.closest && el.closest('form'));
  let form;
  if (f) {
    const fields = Array.from(f.elements || []).filter((x) => /^(INPUT|TEXTAREA|SELECT)$/.test(x.tagName) && !/^(hidden|submit|button|image|reset|checkbox|radio)$/.test(x.type));
    form = {
      action: clean(f.getAttribute('action'), 200),
      search: f.getAttribute('role') === 'search' || (fields.length > 0 && fields.length < 4 && fields.some(isSearch) && !fields.some((x) => x.type === 'password' || x.tagName === 'TEXTAREA')),
      secret: fields.some(isSecret),
      personal: fields.some((x) => !isSearch(x) && isPersonal(x)),
    };
  }
  return {
    tag,
    type: el.isContentEditable ? 'contenteditable' : (el.type || el.getAttribute('role') || undefined),
    role: el.getAttribute('role') || undefined,
    label,
    text: text && text !== label ? text : undefined,
    href: tag === 'a' ? (el.getAttribute('href') || '').slice(0, 120) : undefined,
    value: (tag === 'input' || tag === 'textarea' || tag === 'select') && !secret ? String(el.value || '').slice(0, 60) : undefined,
    autocomplete: el.getAttribute('autocomplete') || undefined,
    name: el.name || undefined,
    secret: secret || undefined,
    personal: (field && !isSearch(el) && isPersonal(el)) || undefined,
    search: (field && isSearch(el)) || undefined,
    form,
  };
}`

// Numbers every visible interactive element (data-pixel-ref) so the agent
// can say "click 12". Elements in the viewport come first.
export const SNAPSHOT_PAGE = `(() => {
  const describe = ${DESCRIBE};
  const sel = 'a[href], button, input:not([type=hidden]), textarea, select, summary, [role=button], [role=link], [role=checkbox], [role=switch], [role=tab], [role=menuitem], [role=option], [role=combobox], [contenteditable=""], [contenteditable=true], [onclick]';
  const vh = window.innerHeight, vw = window.innerWidth;
  const items = [];
  document.querySelectorAll('[data-pixel-ref]').forEach((el) => el.removeAttribute('data-pixel-ref'));
  for (const el of document.querySelectorAll(sel)) {
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) continue;
    const st = getComputedStyle(el);
    if (st.visibility === 'hidden' || st.display === 'none' || st.opacity === '0') continue;
    if (el.disabled) continue;
    const inView = r.bottom > 0 && r.top < vh && r.right > 0 && r.left < vw;
    items.push({ el, r, inView });
  }
  items.sort((a, b) => (b.inView - a.inView) || (a.r.top - b.r.top));
  const out = [];
  let n = 0;
  for (const { el, inView } of items.slice(0, 180)) {
    n += 1;
    el.setAttribute('data-pixel-ref', String(n));
    out.push(Object.assign({ ref: n }, describe(el), { inView }));
  }
  const text = (document.body.innerText || '').replace(/\\s+/g, ' ').slice(0, 3000);
  return { title: document.title, url: location.href, scrollY: Math.round(scrollY), pageHeight: document.body.scrollHeight, elements: out, text };
})()`

/**
 * What element `ref` is right now. Run just before acting: a page can swap
 * a button's text, or move the number to another button, after we looked.
 */
export function probeScript(ref) {
  return `(() => {
    const all = document.querySelectorAll('[data-pixel-ref="' + ${JSON.stringify(String(ref))} + '"]');
    if (all.length !== 1) return { probe: true, ok: false, url: location.href };
    return { probe: true, ok: true, url: location.href, el: (${DESCRIBE})(all[0]) };
  })()`
}

/** The focused element: what pressing Enter or Space would act on. */
export const FOCUSED_ELEMENT = `(() => {
  let el = document.activeElement;
  while (el && el.shadowRoot && el.shadowRoot.activeElement) el = el.shadowRoot.activeElement;
  if (!el || el === document.body || el === document.documentElement) return { focus: true, url: location.href, el: null };
  if (el.tagName === 'IFRAME') return { focus: true, url: location.href, el: { tag: 'iframe', label: '' } };
  return { focus: true, url: location.href, el: (${DESCRIBE})(el) };
})()`

const FIND = (ref) => `document.querySelector('[data-pixel-ref="' + ${JSON.stringify(String(ref))} + '"]')`

const FLASH = `(el) => {
  const r = el.getBoundingClientRect();
  const box = document.createElement('div');
  box.style.cssText = 'position:fixed;z-index:2147483647;pointer-events:none;border:3px solid #ff9f1c;box-shadow:0 0 0 3px #0b0b16;left:' + (r.left - 4) + 'px;top:' + (r.top - 4) + 'px;width:' + (r.width + 8) + 'px;height:' + (r.height + 8) + 'px';
  document.documentElement.appendChild(box);
  setTimeout(() => box.remove(), 900);
}`

/**
 * Scroll an element into view and return its center (for real mouse clicks on
 * desktop). Fails when something else sits on top of it there, because the
 * click would land on that instead of on what was checked.
 */
export function locateScript(ref) {
  return `(() => {
    const el = ${FIND(ref)};
    if (!el) return { ok: false, message: 'Element ${ref} is gone. Call look again.' };
    el.scrollIntoView({ block: 'center', inline: 'center' });
    const r = el.getBoundingClientRect();
    const x = Math.round(r.left + r.width / 2), y = Math.round(r.top + r.height / 2);
    const hit = document.elementFromPoint(x, y);
    const control = (n) => n && n.closest && (n.closest('a[href],button,summary,[role=button],[role=link]') || n);
    const label = hit && hit.closest && hit.closest('label');
    if (hit && !el.contains(hit) && !hit.contains(el) && control(hit) !== control(el) && !(label && label.control === el) && !(hit.shadowRoot)) {
      return { ok: false, message: 'Something else covers element ${ref} (a pop-up or banner?). Look again.' };
    }
    (${FLASH})(el);
    return { ok: true, x, y };
  })()`
}

/** Focus an element (desktop then types with real key events). */
export function focusScript(ref, { clear = true } = {}) {
  return `(() => {
    const el = ${FIND(ref)};
    if (!el) return { ok: false, message: 'Element ${ref} is gone. Call look again.' };
    el.scrollIntoView({ block: 'center' });
    (${FLASH})(el);
    el.focus();
    if (${clear}) {
      if ('value' in el && el.tagName !== 'SELECT') { el.select && el.select(); }
      else if (el.isContentEditable) { document.execCommand('selectAll'); }
    }
    return { ok: true };
  })()`
}

/**
 * Do an action with synthetic DOM events. Used on mobile, and on desktop for
 * actions that don't need real input (select, scroll).
 * action: { kind: 'click'|'type'|'select'|'scroll'|'press', ref?, text?, submit?, value?, direction?, key? }
 */
export function actScript(action) {
  return `(() => {
    const a = ${JSON.stringify(action)};
    const flash = ${FLASH};
    if (a.kind === 'scroll') {
      const dy = (a.direction === 'up' ? -1 : 1) * window.innerHeight * 0.8;
      window.scrollBy({ top: dy, behavior: 'instant' });
      return { ok: true, message: 'Scrolled ' + (a.direction || 'down') + '. Now at ' + Math.round(scrollY) + ' of ' + document.body.scrollHeight + 'px.' };
    }
    if (a.kind === 'press') {
      const t = document.activeElement || document.body;
      const opts = { key: a.key, code: a.key, bubbles: true, cancelable: true };
      t.dispatchEvent(new KeyboardEvent('keydown', opts));
      if (a.key === 'Enter' && t.form && t.form.requestSubmit) t.form.requestSubmit();
      t.dispatchEvent(new KeyboardEvent('keyup', opts));
      return { ok: true, message: 'Pressed ' + a.key + '.' };
    }
    const el = document.querySelector('[data-pixel-ref="' + a.ref + '"]');
    if (!el) return { ok: false, message: 'Element ' + a.ref + ' is gone. Call look again.' };
    el.scrollIntoView({ block: 'center' });
    flash(el);
    if (a.kind === 'click') {
      el.focus && el.focus();
      el.click();
      return { ok: true, message: 'Clicked ' + a.ref + '.' };
    }
    if (a.kind === 'select') {
      const opt = Array.from(el.options || []).find((o) => o.value === a.value || o.text.trim() === a.value);
      if (!opt) return { ok: false, message: 'No option "' + a.value + '".' };
      el.value = opt.value;
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      return { ok: true, message: 'Selected "' + opt.text.trim() + '".' };
    }
    if (a.kind === 'type') {
      el.focus();
      if (el.isContentEditable) {
        document.execCommand('selectAll');
        document.execCommand('insertText', false, a.text);
      } else {
        const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
        const setter = Object.getOwnPropertyDescriptor(proto, 'value').set;
        setter.call(el, a.text);
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
      }
      if (a.submit) {
        const opts = { key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true, cancelable: true };
        el.dispatchEvent(new KeyboardEvent('keydown', opts));
        if (el.form && el.form.requestSubmit) el.form.requestSubmit();
        el.dispatchEvent(new KeyboardEvent('keyup', opts));
      }
      return { ok: true, message: 'Typed into ' + a.ref + (a.submit ? ' and submitted.' : '.') };
    }
    return { ok: false, message: 'Unknown action ' + a.kind };
  })()`
}
