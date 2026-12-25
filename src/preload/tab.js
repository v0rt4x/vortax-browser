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
  if (top) { passwords(); }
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

function passwords() {
  const visible = (el) => el.offsetParent !== null || el.getClientRects().length > 0;
  const find = () => {
    const pass = [...document.querySelectorAll('input[type=password]')].filter(visible);
    if (!pass.length) return null;
    const p = pass[0];
    const box = p.form || document;
    const users = [...box.querySelectorAll('input:not([type]),input[type=text],input[type=email],input[type=tel]')].filter(visible);
    const before = users.filter((u) => u.compareDocumentPosition(p) & Node.DOCUMENT_POSITION_FOLLOWING);
    return { p, u: before.pop() || users[0], all: pass };
  };
  let told = false;
  let typedUser = '';
  const check = () => { if (!told && find()) { told = true; ipcRenderer.send('pw-form'); } };
  addEventListener('DOMContentLoaded', () => { check(); setTimeout(check, 1500); });
  addEventListener('focusin', check, true);
  const submit = () => {
    const f = find();
    if (f?.p.value && f.all.length === 1) ipcRenderer.send('pw-submit', { user: f.u?.value || typedUser, pass: f.p.value });
  };
  // Sign-ins split over two steps show the name first, the password later.
  addEventListener('change', (e) => { if (e.isTrusted && /^(text|email|tel)$/.test(e.target.type)) typedUser = e.target.value; }, true);
  addEventListener('submit', submit, true);
  addEventListener('keydown', (e) => { if (e.isTrusted && e.key === 'Enter' && e.target.type === 'password') submit(); }, true);
  addEventListener('click', (e) => { if (e.isTrusted && e.target.closest?.('button,input[type=submit],[role=button]')) submit(); }, true);
  ipcRenderer.on('pw-fill', (_e, { user, pass }) => {
    const f = find();
    if (!f) return;
    const set = (el, v) => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, v);
      el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true }));
    };
    if (f.u && user) set(f.u, user);
    set(f.p, pass);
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
