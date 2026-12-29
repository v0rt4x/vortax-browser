import { icon, el, fav, host, letter, applyLook } from '/icons.js';
import { settings, modsPage, drawUpdate } from '/settings.js';
import { passwordsPage } from '/passwords.js';
import { accountPage } from '/account.js';
import { newtab, SCENES } from '/home.js';
const { vx } = window, app = document.getElementById('app'), page = location.hostname;
const call = (c, a) => vx.call(c, a);
const toast = (t) => { const n = document.getElementById('toast'); n.textContent = t; n.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => n.classList.remove('on'), 3200); };
const look = (s) => { applyLook(s); document.body.classList.toggle('still', !s.motion); };
const ib = (i, label, fn) => el('button', { className: 'ib', title: label, ariaLabel: label, html: icon(i, 16), onclick: fn });
const accounts = page !== 'newtab' && (await call('account')).offered; // no tab for something that is not there
const NAV = [['settings', 'gear', 'Settings'], ['mods', 'cube', 'Mods'], ['history', 'clock', 'History'], ['bookmarks', 'star', 'Bookmarks'], ['downloads', 'down', 'Downloads'], ['extensions', 'puzzle', 'Extensions'], ['passwords', 'key', 'Passwords'], ['tools', 'wrench', 'Tools'], ['account', 'user', 'Account'], ['import', 'inbox', 'Import']];
const frame = (title, ...kids) => { document.title = title; const main = el('main', {}, el('h1', {}, title), ...kids); app.replaceChildren(el('nav', { className: 'nav', ariaLabel: 'VORTAX pages' }, NAV.filter(([p]) => p !== 'account' || accounts).map(([p, i, t]) => el('button', { className: p === page ? 'on' : '', html: icon(i, 16), onclick: () => { location.href = `vortax://${p}/`; } }, t))), el('div', { className: 'wrap' }, main)); return main; };
const row = (t, note, c) => el('label', { className: 'row' }, el('div', {}, t, note ? el('small', {}, note) : null), c);
const go = (url) => (e) => call('open', { url, newTab: e.ctrlKey || e.button === 1 });
const search = (ph, fn) => { let t; return el('input', { type: 'search', placeholder: ph, ariaLabel: ph, oninput: (e) => { clearTimeout(t); t = setTimeout(() => fn(e.target.value), 120); } }); };

const kit = { call, toast, look, row, frame, search, importPw: () => importPw() };
const views = {
  newtab: () => newtab({ call, toast, look, sky }),

  settings: () => settings(kit),
  mods: () => modsPage(kit),
  tools: async () => { views.kitTools = await import('/tools.js'); return views.kitTools.toolsPage(kit); }, // only this page pays for it

  async history() {
    let q = '', off = 0, last = '';
    const list = el('div', {});
    const more = el('button', { className: 'btn', style: 'margin-top:16px', onclick: () => load() }, 'Show more');
    const load = async (reset) => {
      if (reset) { off = 0; last = ''; list.replaceChildren(); }
      const rows = await call('history', { q, offset: off }); off += rows.length; more.hidden = rows.length < 200;
      for (const r of rows) { const d = new Date(r.last), day = d.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }); if (day !== last) { last = day; list.append(el('h2', {}, day)); }
        const it = el('div', { className: 'item' }, el('time', {}, d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })), fav(r), el('button', { className: 'm', onclick: go(r.url), onauxclick: go(r.url) }, el('span', {}, r.title || r.url), el('small', {}, r.url)), el('span', { className: 'a' }, ib('trash', 'Remove', async () => { await call('historyRemove', r.url); it.remove(); }))); list.append(it); }
      if (!list.children.length) list.append(el('p', { className: 'empty' }, q ? 'Nothing matches that search.' : 'Pages you visit will be listed here.'));
    };
    frame('History', search('Search history', (v) => { q = v; load(true); }), list, more); load(true);
  },

  async bookmarks() {
    const all = await call('bookmarks'); const list = el('div', {});
    const names = { bar: 'Bookmarks bar', dial: 'New tab shortcuts' };
    const draw = (q = '') => {
      const l = q.toLowerCase(), groups = new Map();
      for (const b of all) if (!l || (b.title + b.url).toLowerCase().includes(l)) { if (!groups.has(b.folder)) groups.set(b.folder, []); groups.get(b.folder).push(b); }
      list.replaceChildren(...[...groups].flatMap(([f, items]) => [el('h2', {}, `${names[f] || f} (${items.length})`), ...items.map((b) => { const it = el('div', { className: 'item' }, fav(b), el('button', { className: 'm', onclick: go(b.url), onauxclick: go(b.url) }, el('span', {}, b.title), el('small', {}, b.url)), el('span', { className: 'a' }, f !== 'bar' && ib('star', 'Move to the bookmarks bar', async () => { await call('bookmarkEdit', { ...b, to: { folder: 'bar' } }); b.folder = 'bar'; draw(q); }), ib('trash', 'Remove', async () => { await call('bookmarkRemove', b); all.splice(all.indexOf(b), 1); it.remove(); }))); return it; })]));
      if (!groups.size) list.append(el('p', { className: 'empty' }, q ? 'Nothing matches that search.' : 'Press Ctrl+D on a page to save it here.'));
    };
    frame('Bookmarks', search('Search bookmarks', draw), list); draw();
  },

  async downloads() {
    const all = await call('downloads'); const size = (n) => (n > 1e9 ? (n / 1e9).toFixed(2) + ' GB' : n > 1e6 ? (n / 1e6).toFixed(1) + ' MB' : Math.ceil(n / 1e3) + ' KB');
    const act = (d, a) => async () => { const r = await call('downloadDo', { id: d.id, act: a }); if (r) toast(r); views.downloads(); };
    const old = scrollY;
    frame('Downloads', all.length ? all.map((d) => { const st = d.live ? `${size(d.got)}${d.size ? ` of ${size(d.size)}` : ''}${d.state === 'running' && d.speed ? `, ${size(d.speed)}/s` : d.state === 'running' ? '' : `, ${d.state}`}` : d.state === 'done' ? (d.exists ? size(d.got) : 'File was moved or deleted') : d.state === 'cancelled' ? 'Cancelled' : 'Stopped before it finished';
      return el('div', { className: 'item' }, el('span', { html: icon('down'), style: 'color:var(--a);display:grid' }), el('button', { className: 'm', onclick: d.exists ? act(d, 'open') : null }, el('span', {}, d.name), el('small', {}, `${st}  ·  ${host(d.url)}`), d.live && el('span', { className: 'meter' }, el('i', { style: `width:${d.size ? (d.got / d.size) * 100 : 30}%` }))), el('span', { className: 'a', style: d.live ? 'opacity:1' : '' }, d.live && ib(d.state === 'paused' || d.state === 'interrupted' ? 'play' : 'pause', d.state === 'paused' ? 'Resume' : 'Pause', act(d, d.state === 'paused' || d.state === 'interrupted' ? 'resume' : 'pause')), d.live && ib('stop', 'Cancel', act(d, 'cancel')), d.exists && ib('folder', 'Show in folder', act(d, 'show')), !d.live && ib('trash', 'Remove from list', act(d, 'forget')))); }) : el('p', { className: 'empty' }, 'Files you download will be listed here.'));
    scrollTo(0, old);
  },

  async extensions() {
    const all = await call('extensions');
    frame('Extensions', el('p', {}, 'Add extensions from the extension store or from a file. Most work. Ones that change the proxy or block requests themselves do not, because VORTAX handles both.'),
      el('div', { className: 'chips' }, el('button', { className: 'btn main', style: 'background:var(--a);color:var(--ink)', onclick: () => call('open', { url: 'https://chromewebstore.google.com/category/extensions', newTab: true }) }, 'Open the extension store'), el('button', { className: 'btn', style: 'color:var(--text)', onclick: async () => { const r = await call('extensionFile'); if (r) toast(r.error || `${r.name} added`); views.extensions(); } }, 'Install a CRX file'), el('button', { className: 'btn', style: 'color:var(--text)', onclick: () => { location.href = 'vortax://import/'; } }, 'Bring over from your old browser')),
      all.length ? all.map((x) => el('div', { className: `item${x.pinned ? ' pinned' : ''}` }, el('img', { src: `crx://extension-icon/${x.id}/32/2`, width: 26, height: 26, alt: '', onerror: (e) => e.target.replaceWith(letter(x.name, x.name)) }), el('div', { className: 'm', style: 'cursor:default' }, el('span', {}, `${x.name} ${x.version}`), el('small', {}, x.description || '')), el('span', { className: 'a', style: 'opacity:1' }, x.button && ib('pin', x.pinned ? 'Unpin from toolbar' : 'Pin to toolbar', async (e) => { await call('extPin', x.id); views.extensions(); }), x.options && ib('gear', 'Options', () => call('open', { url: x.options, newTab: true })), ib('trash', 'Remove', async () => { await call('extensionRemove', x.id); views.extensions(); })))) : el('p', { className: 'empty' }, 'No extensions yet.'));
  },

  passwords: () => passwordsPage(kit),
  account: () => accountPage(kit),

  async import() {
    const found = await call('importSources');
    if (!found.length) { frame('Import', el('p', { className: 'empty' }, 'No other browser with data to bring over was found on this computer.'), el('h2', {}, 'Passwords'), el('button', { className: 'btn main', onclick: importPw }, 'Choose the passwords file')); return; }
    let src = found.find((x) => x.id === views.from) || found[0];
    const wantCookies = el('input', { type: 'checkbox', className: 'switch', checked: true });
    const out = el('div', {}), ext = el('div', {}), chips = el('div', { className: 'chips' });
    const draw = async () => {
      views.from = src.id;
      chips.replaceChildren(...found.map((x) => el('button', { className: x === src ? 'on' : '', onclick: () => { src = x; out.replaceChildren(); draw(); } }, x.name)));
      if (src.kind === 'firefox') { ext.replaceChildren(el('p', {}, 'Extensions from this browser use another format, so add them again from the extension store.')); return; }
      const mine = src, list = await call('importExtensionList', src.id); if (mine !== src) return;
      if (!list.length) { ext.replaceChildren(el('p', {}, 'No extensions to bring over.')); return; }
      const on = new Set(list.filter((x) => !x.note && !x.have && !x.off).map((x) => x.id)), msg = el('div', {});
      ext.replaceChildren(...list.map((x) => row(x.name.replace(/ for (Chrome|Opera( GX)?|Edge|Brave)\b/i, ''), x.have ? 'Already added' : x.note || (x.off ? 'Was turned off' : null), el('input', { type: 'checkbox', className: 'switch', checked: on.has(x.id), disabled: x.have, onchange: (e) => { if (e.target.checked) on.add(x.id); else on.delete(x.id); } }))),
        el('button', { className: 'btn main', style: 'margin-top:14px', onclick: async (e) => { const b = e.target; b.disabled = true; b.textContent = 'Adding...'; const r = await call('importExtensions', { source: mine.id, ids: [...on] }).catch((x) => ({ ok: [], bad: [x.message] })); b.disabled = false; b.textContent = 'Add selected'; msg.replaceChildren(el('div', { className: 'result' }, el('b', {}, `${r.ok.length} added. `), r.bad.length ? `Could not add: ${r.bad.join('; ')}` : '')); } }, 'Add selected'), msg);
    };
    frame('Import', el('p', {}, 'VORTAX only reads from the other browser. Nothing there is changed or removed. You can import from each one in turn.'), chips,
      el('h2', {}, 'Bookmarks, history, tabs, sign-ins and settings'), el('p', {}, 'Close the other browser first. That lets VORTAX bring the tabs you have open now and your sign-ins, so you stay logged in without signing in again.'),
      row('Bring my sign-ins (stay logged in)', 'Needs the other browser closed. Newer Chrome and Edge lock sign-ins to themselves, so from those two you sign in once to each site here.', wantCookies),
      el('button', { className: 'btn main', onclick: async (e) => { const b = e.target; b.disabled = true; b.textContent = 'Importing...'; const r = await call('importFrom', { id: src.id, cookies: wantCookies.checked }).catch((x) => ({ error: x.message })); b.disabled = false; b.textContent = 'Import again';
        out.replaceChildren(el('div', { className: 'result' }, r.error || [el('b', {}, 'Done. '), `Added ${r.bookmarks} bookmarks and shortcuts, ${r.history.toLocaleString('en')} history entries and ${r.tabs} tabs. `, r.tabs ? (r.where === 'here' ? 'The tabs are in your tab strip, and each one loads when you click it. ' : 'The tabs are in the "Imported" workspace on the left. ') : '', r.extras.length ? `Also set: ${r.extras.join(', ')}. ` : '', signinLine(r.signins), r.stale ? 'That browser is open, so these tabs come from an earlier session. Close it and import again for the latest ones. ' : '', r.errors.length ? `Not read: ${r.errors.join('; ')}` : ''])); } }, 'Import now'), out,
      el('h2', {}, 'Extensions'), el('p', {}, 'Their settings and sign-ins start fresh here.'), ext,
      el('h2', {}, 'Passwords'), el('p', {}, 'Browsers lock their passwords, so export them there first: open its password manager settings, choose to export or download them, then pick that file here.'), el('button', { className: 'btn main', onclick: importPw }, 'Choose the passwords file'));
    await draw();
  },
};
function signinLine(s) {
  if (!s) return '';
  if (s.locked) return 'Your sign-ins were not brought because the other browser is open. Close it and import again to stay logged in. ';
  if (s.error) return `Sign-ins could not be read: ${s.error} `;
  if (!s.ok && s.appBound) return `That browser locks its sign-ins to itself (${s.appBound.toLocaleString('en')} of them), so no other browser can use them. Sign in once to each site here. `;
  if (!s.ok) return 'There were no sign-ins to bring. ';
  return `Brought ${s.ok.toLocaleString('en')} sign-ins, so you stay logged in${s.appBound ? `; ${s.appBound} that ${'the browser'} locks to itself still need a fresh login` : ''}. `;
}
async function importPw() { const r = await call('importPasswords'); if (!r) return; toast(r.error || `${r.count} passwords imported${r.deleted ? ', file deleted' : ''}`); if (!r.error && page === 'passwords') views.passwords(); }

// Slow spiral of points behind the new tab page. Draws at 30 fps and stops
// completely when the tab is not visible.
function sky(motion) {
  document.getElementById('sky')?.remove();
  const c = el('canvas', { id: 'sky', ariaHidden: 'true' }); document.body.prepend(c);
  const g = c.getContext('2d'); let w, h, t = 0, last = 0, born = 0;
  const still = !motion || matchMedia('(prefers-reduced-motion:reduce)').matches; let warp = still ? 0 : 1; // opens with a burst, then settles
  const col = ['--a', '--b'].map((v) => { c.style.color = `var(${v})`; return getComputedStyle(c).color; });
  const pts = Array.from({ length: 420 }, (_, i) => ({ arm: i % 3, r: Math.pow(Math.random(), 0.7), j: (Math.random() - 0.5) * 0.75, s: 0.6 + Math.random() * 1.7, c: Math.random() < 0.7 ? 0 : 1 }));
  const size = () => { const d = Math.min(devicePixelRatio, 1.5); w = innerWidth; h = innerHeight; c.width = w * d; c.height = h * d; g.setTransform(d, 0, 0, d, 0, 0); draw(); };
  const draw = () => {
    g.clearRect(0, 0, w, h); const R = Math.hypot(w, h) * 0.56 * (1 - 0.75 * warp);
    for (const k of [0, 1]) { g.fillStyle = col[k]; for (const p of pts) { if (p.c !== k) continue; const a = p.arm * 2.094 + p.r * 5.2 + p.j + t * (0.5 + 0.7 * (1 - p.r)), r = p.r * R + 40; g.globalAlpha = 0.1 + 0.5 * p.r; g.beginPath(); g.arc(w / 2 + Math.cos(a) * r, h / 2 + Math.sin(a) * r * 0.62, p.s, 0, 7); g.fill(); } }
    g.globalAlpha = 1;
  };
  const loop = (now) => { if (!c.isConnected) return; requestAnimationFrame(loop); born ||= now; if (!warp && now - last < 33) return; warp = Math.pow(Math.max(0, 1 - (now - born) / 1100), 3); t += Math.min(0.1, (now - last) / 1000) * (0.09 + 3 * warp); last = now; draw(); };
  addEventListener('resize', size); size();
  if (!still) requestAnimationFrame(loop);
}

vx.on((name, d) => { if (name === 'scan') views.kitTools?.scanned(d); if (name === 'update') drawUpdate(kit, d); if (name === 'settings') look(d); if (name === page && page === 'passwords') views.passwords(); if (name === page && page === 'account' && !document.querySelector('dialog[open]')) views.account(); if (name === 'place' && page === 'newtab' && !document.querySelector('dialog[open]')) views.newtab(); if (name === page && page === 'downloads') { clearTimeout(views.t); views.t = setTimeout(views.downloads, 250); } if (name === page && page === 'extensions') views.extensions(); });
if (page !== 'newtab') call('home').then((h) => look(h.settings));
(views[page] || views.newtab)();
