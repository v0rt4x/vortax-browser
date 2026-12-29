// Runs isolated in every page frame, before the page's own scripts.
import { ipcRenderer, webFrame, contextBridge } from 'electron';
import { querySelectorAll } from '@ghostery/adblocker-extended-selectors';

const top = window === window.top;

// Typing sounds: only the kind of key is reported, never which letter.
addEventListener('keydown', (e) => {
  const t = e.composedPath()[0];
  if (!e.isTrusted || e.repeat || e.ctrlKey || e.metaKey || !(t.isContentEditable || t.tagName === 'TEXTAREA' || (t.tagName === 'INPUT' && !/^(checkbox|radio|range|button|submit|file|color)$/.test(t.type)))) return;
  const kind = e.key === ' ' ? 'space' : e.key === 'Enter' ? 'enter' : e.key === 'Backspace' || e.key === 'Delete' ? 'back' : e.key.length === 1 ? 'key' : '';
  if (kind) ipcRenderer.send('typed', kind);
}, true);

if (location.protocol === 'vortax:') {
  // VORTAX's own pages. The main process checks the sender again.
  if (top) contextBridge.exposeInMainWorld('vx', {
    call: (cmd, arg) => ipcRenderer.invoke('page', cmd, arg),
    on: (fn) => { ipcRenderer.on('page-event', (_e, name, data) => fn(name, data)); },
  });
} else if (/^https?:$/.test(location.protocol)) {
  adblock();
  passkeys(); // also in frames: some sites sign in inside one
  if (top) passwords();
  gestures();
  if (top) leaving();
}

// When the page asks to stay and the user leaves anyway, repeats what the page itself was doing.
function leaving() {
  let last = null;
  window.navigation?.addEventListener('navigate', (e) => {
    if (e.hashChange || e.downloadRequest != null) return;
    const { url, key } = e.destination, type = e.navigationType, from = e.sourceElement, form = from instanceof HTMLFormElement ? from : from?.form;
    last = { at: Date.now(), redo: () => {
      if (type === 'reload') location.reload(); else if (type === 'traverse') window.navigation.traverseTo(key);
      else if (e.formData) form?.requestSubmit(from === form ? undefined : from);
      else if (type === 'replace') location.replace(url); else location.href = url;
    } };
  });
  ipcRenderer.on('leave', (_e, at) => { if (last && Math.abs(at - last.at) < 3000) last.redo(); });
}

function adblock() {
  // Synchronous on purpose: anti-ad scripts must win the race with the page.
  const rules = ipcRenderer.sendSync('cosmetics', location.href);
  if (!rules) return;
  if (rules.styles) webFrame.insertCSS(rules.styles, { cssOrigin: 'user' });
  // One call each: a single malformed rule must not take the others down.
  for (const s of rules.scripts) webFrame.executeJavaScript(`try{${s}\n}catch{};0`).catch(() => {});

  const seen = new Set();
  const hide = () => {
    for (const { ast, remove, attribute } of rules.extended) {
      try {
        for (const el of querySelectorAll(document.documentElement, ast)) {
          if (remove) el.remove(); else if (attribute) el.setAttribute(attribute, '');
        }
      } catch { /* a rule this page's DOM cannot satisfy */ }
    }
  };
  const scan = async (roots) => {
    const out = { ids: [], classes: [], hrefs: [] };
    const note = (kind, v) => { const k = kind[0] + v; if (v && !seen.has(k)) { seen.add(k); out[kind].push(v); } };
    const visit = (el) => {
      // Elements parked off-screen are bait for blocker detectors: leave them visible.
      if (/:\s*-\d{3,}px|(?:width|height):\s*1px/.test(el.getAttribute('style') || '')) return;
      if (typeof el.id === 'string') note('ids', el.id);
      for (const c of el.classList) note('classes', c);
      const h = el.getAttribute('href'); if (h) note('hrefs', h);
    };
    for (const r of roots) { if (!r.isConnected) continue; visit(r); r.querySelectorAll('[id],[class],[href]').forEach(visit); }
    if (rules.extended.length) hide();
    if (!out.ids.length && !out.classes.length && !out.hrefs.length) return;
    const more = await ipcRenderer.invoke('cosmetics-dom', location.href, out);
    if (more) webFrame.insertCSS(more, { cssOrigin: 'user' });
  };
  const start = () => {
    const pending = new Set();
    let timer = 0;
    const flush = () => { timer = 0; const r = [...pending]; pending.clear(); scan(r); };
    new MutationObserver((list) => {
      for (const m of list) {
        if (m.type === 'attributes') pending.add(m.target);
        else for (const n of m.addedNodes) if (n.nodeType === 1) pending.add(n);
      }
      if (pending.size && !timer) timer = setTimeout(flush, 60);
    }).observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ['id', 'class'] });
    scan([document.documentElement]);
  };
  if (document.readyState === 'loading') addEventListener('DOMContentLoaded', start, { once: true }); else start();
}

// Sites may ask for a passkey quietly, to suggest it under the name field. VORTAX has no such list, and Windows
// would open its passkey window at once instead. So the quiet question waits, and only a real choice of a passkey opens it.
function passkeys() {
  contextBridge.executeInMainWorld({ func: () => {
    const P = window.PublicKeyCredential, C = window.CredentialsContainer?.prototype; if (!P || !C) return;
    const get = C.get, caps = P.getClientCapabilities;
    C.get = { get(o) {
      if (o?.mediation !== 'conditional') return get.call(this, o);
      return new Promise((_ok, no) => { const s = o.signal; if (s?.aborted) no(s.reason); else s?.addEventListener('abort', () => no(s.reason), { once: true }); });
    } }.get;
    P.isConditionalMediationAvailable = { async isConditionalMediationAvailable() { return false; } }.isConditionalMediationAvailable;
    if (caps) P.getClientCapabilities = { async getClientCapabilities() { return { ...await caps.call(P), conditionalGet: false }; } }.getClientCapabilities;
  } });
}

function passwords() {
  const visible = (el) => el.offsetParent !== null || el.getClientRects().length > 0;
  const hints = (el) => String(el.getAttribute('autocomplete') || '').toLowerCase().split(/\s+/);
  const NAMES = 'input:not([type]),input[type=text],input[type=email],input[type=tel]';
  const find = () => {
    const all = [...document.querySelectorAll('input[type=password]')].filter(visible);
    if (!all.length) return null;
    const p = all[0];
    const users = [...(p.form || document).querySelectorAll(NAMES)].filter(visible);
    const before = users.filter((u) => u.compareDocumentPosition(p) & Node.DOCUMENT_POSITION_FOLLOWING);
    return { p, u: before.pop() || users[0], all, fresh: freshOf(all) };
  };
  // Where a new password goes: marked fields, both of a pair, or the last two of old, new, new again.
  const freshOf = (all) => { const m = all.filter((x) => hints(x).includes('new-password')); return m.length ? m : all.length === 2 && !hints(all[0]).includes('current-password') ? all : all.length === 3 ? all.slice(1) : []; };
  let told = false, typedUser = '';
  const check = () => { if (!told && find()) { told = true; ipcRenderer.send('pw-form'); } };
  addEventListener('DOMContentLoaded', () => { check(); setTimeout(check, 1500); });
  addEventListener('focusin', check, true);
  const submit = () => {
    const f = find(); if (!f) return;
    const pass = f.all.length === 1 ? f.p.value : f.fresh.length && f.fresh.every((x) => x.value === f.fresh[0].value) ? f.fresh[0].value : '';
    if (pass) ipcRenderer.send('pw-submit', { user: f.u?.value || typedUser, pass });
  };
  // Sign-ins split over two steps show the name first, the password later.
  addEventListener('change', (e) => { if (e.isTrusted && /^(text|email|tel)$/.test(e.target.type)) typedUser = e.target.value; }, true);
  addEventListener('submit', submit, true);
  addEventListener('keydown', (e) => { if (e.isTrusted && e.key === 'Enter' && e.target.type === 'password') submit(); }, true);
  addEventListener('click', (e) => { if (e.isTrusted && e.target.closest?.('button,input[type=submit],[role=button]')) submit(); }, true);

  // Which list fits a field. Only a real click or the Tab key asks for it, never the page.
  const kindOf = (el) => {
    if (!(el instanceof HTMLInputElement || el instanceof HTMLSelectElement) || el.readOnly || el.disabled) return '';
    const h = hints(el), f = find();
    if (h.some((x) => x.startsWith('cc-'))) return 'card';
    if (h.includes('one-time-code')) return 'code';
    if (f && f.fresh.includes(el)) return 'new';
    if (f && (el === f.u || f.all.includes(el))) return f.fresh.length && el === f.u ? '' : 'login';
    if (!el.matches(NAMES)) return '';
    if (h.includes('username') || /user|login|identifier/i.test(`${el.name} ${el.id}`)) return 'user';
    if (h.some((x) => FIELDS.has(x))) return 'identity';
    return el.type === 'email' ? 'user' : '';
  };
  const FIELDS = new Set(['name', 'given-name', 'family-name', 'email', 'tel', 'organization', 'street-address', 'address-line1', 'address-level2', 'postal-code', 'country-name']);
  const offer = (el) => { const kind = kindOf(el); if (kind) { const r = el.getBoundingClientRect(); ipcRenderer.send('pw-focus', { kind, rect: { x: r.x, y: r.y, w: r.width, h: r.height } }); } };
  const away = () => ipcRenderer.send('pw-blur');
  let tabbed = 0;
  addEventListener('keydown', (e) => { if (e.isTrusted) { if (e.key === 'Tab') tabbed = Date.now(); else if (e.key === 'Escape') away(); } }, true);
  addEventListener('click', (e) => { if (e.isTrusted) offer(e.target); }, true);
  addEventListener('focusin', (e) => { if (e.isTrusted && Date.now() - tabbed < 250) offer(e.target); }, true);
  addEventListener('focusout', (e) => { if (e.target.matches?.('input,select')) away(); }, true);
  addEventListener('input', (e) => { if (e.isTrusted) away(); }, true);
  let scrolled = 0; addEventListener('scroll', () => { if (Date.now() - scrolled > 200) { scrolled = Date.now(); away(); } }, { capture: true, passive: true });

  const set = (el, v) => {
    if (!v) return;
    if (el instanceof HTMLSelectElement) { const o = [...el.options].find((x) => x.value === v || x.text.trim() === v || (/^\d+$/.test(v) && (+x.value === +v || +x.value === +v % 100))); if (!o) return; el.value = o.value; }
    else Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, v);
    el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true }));
  };
  ipcRenderer.on('pw-fill', (_e, d) => {
    if (d.at !== location.origin) return; // the page changed under way
    const f = find();
    if (d.kind === 'fields') { for (const el of document.querySelectorAll('input[autocomplete],select[autocomplete]')) if (visible(el)) set(el, hints(el).map((h) => d.fields[h]).find(Boolean)); return; }
    if (d.kind === 'code') { const el = [...document.querySelectorAll('input[autocomplete~="one-time-code"]')].find(visible); if (el) set(el, d.code); return; }
    if (d.kind === 'new') { for (const el of f?.fresh || []) set(el, d.pass); return; }
    const u = f ? f.u : [document.activeElement, ...document.querySelectorAll(NAMES)].find((el) => visible(el) && kindOf(el) === 'user');
    if (u && d.user) { set(u, d.user); typedUser = d.user; }
    if (f && d.pass) set(f.p, d.pass);
  });
}

function gestures() {
  // Hold the right button and draw: left = back, right = forward, down = new tab, up = reload.
  let start = null, moved = false;
  addEventListener('mousedown', (e) => { if (e.isTrusted && e.button === 2) { start = [e.screenX, e.screenY]; moved = false; } }, true);
  addEventListener('mouseup', (e) => {
    if (!start || e.button !== 2) return;
    const dx = e.screenX - start[0], dy = e.screenY - start[1];
    start = null;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 70) return;
    moved = true;
    ipcRenderer.send('gesture', Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 'left' : 'right') : (dy < 0 ? 'up' : 'down'));
  }, true);
  addEventListener('contextmenu', (e) => { if (moved) { e.preventDefault(); e.stopPropagation(); moved = false; } }, true);
}
