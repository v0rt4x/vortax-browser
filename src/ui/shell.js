import { icon, APPS, el, fav, host, logo, applyLook } from '/icons.js';
import { play, prepare } from '/sound.js';
const $ = (id) => document.getElementById(id);
const { vx } = window;
let S = null, items = [], sel = 0, editing = false, typed = '';
const call = (c, a) => vx.call(c, a);

for (const [id, n] of Object.entries({ new: 'plus', back: 'back', fwd: 'forward', rel: 'reload', yt: 'play', key: 'key', star: 'star', dl: 'down', menu: 'menu', puz: 'puzzle', findPrev: 'back', findNext: 'forward', findX: 'stop' })) $(id).innerHTML = icon(n, id === 'new' ? 17 : 18);
document.querySelector('#shield .glyph').innerHTML = icon('shield', 19);
let extCss = null;
if (location.search.includes('private')) $('puz').remove();
else {
  const l = document.createElement('browser-action-list'); l.setAttribute('alignment', 'bottom'); $('ext').append(l);
  extCss = document.createElement('style'); l.shadowRoot.append(extCss);
  l.addEventListener('contextmenu', (e) => { const b = e.composedPath().find((n) => n.classList?.contains('action')); if (!b) return; e.stopPropagation(); e.preventDefault(); const r = rectOf(b); call('extMenu', { id: b.id, x: r.x, y: r.y }); }, true);
  $('puz').onclick = (e) => { const r = rectOf(e.currentTarget); call('overlay', { kind: 'extensions', rect: { right: r.right, y: r.y, width: 340 } }); };
}
// Opened from the list: the pop-up hangs from its own button when that is on the bar, else from the puzzle.
function openExt(id) { const b = $('ext').firstChild.shadowRoot.getElementById(id); if (b?.offsetWidth) return b.click(); const r = $('puz').getBoundingClientRect(); globalThis.browserAction.activate('_self', { eventType: 'click', extensionId: id, tabId: S.activeWc, alignment: 'bottom', anchorRect: { x: r.left, y: r.top, width: r.width, height: r.height } }); }

const sound = (n) => play(n, S);
addEventListener('keydown', (e) => { if (e.repeat || e.ctrlKey || e.metaKey || e.target.tagName !== 'INPUT' || S?.keySounds === 'off') return; const k = { ' ': 'space', Enter: 'enter', Backspace: 'back', Delete: 'back' }[e.key] || (e.key.length === 1 && 'key'); if (k) sound(k); }, true);

// ---- tabs: elements are kept between updates so animations stay smooth
const nodes = new Map();
function drawTabs() {
  const box = $('tabs'), ids = new Set(S.tabs.map((t) => t.id));
  for (const [id, n] of nodes) if (!ids.has(id)) { nodes.delete(id); if (n.ws === S.ws && S.motion) { n.classList.add('out'); setTimeout(() => n.remove(), 180); } else n.remove(); }
  S.tabs.forEach((t, i) => {
    let n = nodes.get(t.id);
    if (!n) {
      n = el('div', { className: 'tab', role: 'tab', tabIndex: 0, draggable: true }, el('span', { className: 'ic', style: 'display:grid' }), el('span', { className: 't' }), el('button', { className: 'snd', tabIndex: -1 }), el('button', { className: 'x', html: icon('stop', 13), ariaLabel: 'Close tab' }));
      n.ws = S.ws;
      n.onmousedown = (e) => { if (e.button === 0 && !e.target.closest('button')) { call('select', t.id); } if (e.button === 1) e.preventDefault(); };
      n.onauxclick = (e) => { if (e.button === 1) call('close', t.id); };
      n.onkeydown = (e) => { if (e.key === 'Enter' && e.target === n) call('select', t.id); };
      n.oncontextmenu = () => call('tabMenu', t.id);
      n.querySelector('.x').onclick = () => { call('close', t.id); };
      n.ondragstart = (e) => { e.dataTransfer.setData('text/vx-tab', String(t.id)); e.dataTransfer.effectAllowed = 'move'; };
      n.ondragover = (e) => { if (e.dataTransfer.types.includes('text/vx-tab')) { e.preventDefault(); n.classList.add('drop'); } };
      n.ondragleave = () => n.classList.remove('drop');
      n.ondrop = (e) => { e.preventDefault(); n.classList.remove('drop'); const id = +e.dataTransfer.getData('text/vx-tab'); if (id && id !== t.id) call('move', { id, before: t.id }); };
      nodes.set(t.id, n);
    }
    const at = [...box.children].filter((c) => !c.classList.contains('out'))[i];
    if (at !== n) box.insertBefore(n, at || null);
    n.className = `tab${t.id === S.active ? ' on' : ''}${t.id === S.split ? ' half' : ''}${t.sleeping ? ' sleep' : ''}${t.pinned ? ' pin' : ''}`;
    n.ariaSelected = String(t.id === S.active); n.title = t.title + (t.sleeping ? ' (asleep, opens when clicked)' : '');
    const pic = t.loading ? 'spin' : t.favicon + '|' + host(t.url);
    if (n.pic !== pic) { n.pic = pic; n.firstChild.replaceChildren(t.loading ? el('span', { className: 'spinr' }) : fav(t)); }
    if (n.children[1].textContent !== t.title) n.children[1].textContent = t.title;
    const s = n.children[2]; s.hidden = !(t.audible || t.muted); s.style.display = s.hidden ? 'none' : ''; s.innerHTML = icon(t.muted ? 'mute' : 'sound', 14);
  });
}

let sideKey = '';
function drawSide() {
  const key = JSON.stringify([S.workspaces, S.ws, S.panels, S.panelRects.map((r) => r.name), S.badges]);
  if (key === sideKey) return;
  if (sideKey && !sideKey.includes(`,"${S.ws}",[`)) { $('logo').classList.remove('spin'); void $('logo').offsetWidth; $('logo').classList.add('spin'); }
  sideKey = key;
  $('wss').replaceChildren(...S.workspaces.map((w) => el('button', { className: w.id === S.ws ? 'on' : '', title: `${w.name} (${w.count} tabs)`, ariaLabel: w.name, html: icon(w.icon, 19) + (w.count ? `<span class="count">${w.count}</span>` : ''), onclick: () => { call('workspace', w.id); } })));
  $('apps').replaceChildren(...S.panels.filter((p) => APPS[p]).map((p) => el('button', { className: S.panelRects.some((r) => r.name === p) ? 'on' : '', title: APPS[p][0], ariaLabel: APPS[p][0], onclick: () => call('panel', p), oncontextmenu: () => call('panelMenu', p) }, logo(p), S.badges[p] ? el('span', { className: 'count' }, String(S.badges[p])) : null)));
}
const rectOf = (n) => { const r = n.getBoundingClientRect(); return { x: r.left, right: r.right, y: r.bottom + 6 }; };
$('tools').append(
  el('button', { id: 'gauge', title: 'Control: RAM, CPU, network', ariaLabel: 'Resource control', html: icon('gauge'), onclick: (e) => { const r = e.currentTarget.getBoundingClientRect(); call('overlay', { kind: 'control', rect: { x: 62, y: Math.max(60, r.top - 420), width: 380 } }); } }),
  el('button', { title: 'Split view (Ctrl+Shift+E)', ariaLabel: 'Split view', html: icon('split'), onclick: () => call('split') }),
  el('button', { title: 'Pop out video (Alt+P)', ariaLabel: 'Pop out video', html: icon('pip'), onclick: () => call('pip') }),
  el('button', { title: 'Snapshot (Ctrl+Shift+S)', ariaLabel: 'Snapshot', html: icon('shot'), onclick: () => call('snapshot') }),
  el('button', { title: 'Burn this session (Ctrl+Shift+Delete)', ariaLabel: 'Burn this session', html: icon('fire'), onclick: () => call('burn') }),
  el('button', { title: 'Settings', ariaLabel: 'Settings', html: icon('gear'), onclick: () => call('show', 'settings') }));

// ---- edges that resize the side panels
const grips = new Map();
function drawGrips() {
  for (const [n, g] of grips) if (!S.panelRects.some((r) => r.name === n)) { g.remove(); grips.delete(n); }
  for (const r of S.panelRects) {
    let g = grips.get(r.name);
    if (!g) {
      const size = (width) => call('panelWidth', { name: r.name, width });
      g = el('div', { role: 'separator', tabIndex: 0, title: 'Drag to resize, double-click to reset', ariaLabel: `Resize ${APPS[r.name][0]}`, ariaOrientation: 'vertical' });
      g.onpointerdown = (e) => { if (e.button) return; g.setPointerCapture(e.pointerId); g.classList.add('go'); const off = e.clientX - g.r.width; let x = 0; g.onpointermove = (m) => { if (!x) requestAnimationFrame(() => { size(x - off); x = 0; }); x = m.clientX; }; };
      g.onlostpointercapture = () => { g.classList.remove('go'); g.onpointermove = null; };
      g.ondblclick = () => size(420);
      g.onkeydown = (e) => { const d = { ArrowLeft: -24, ArrowRight: 24 }[e.key]; if (d) { e.preventDefault(); size(g.r.width + d); } };
      grips.set(r.name, g); $('grips').append(g);
    }
    g.r = r; g.style.left = r.x + r.width + 'px'; g.ariaValueNow = String(r.width);
  }
}

// ---- bookmarks that do not fit move behind a button at the right end
const more = el('button', { id: 'more', title: 'More bookmarks', ariaLabel: 'More bookmarks', html: icon('more', 16) });
let shownMarks = 0, shownFolders = 0;
more.onclick = () => { const r = rectOf(more); call('moreMarks', { marks: shownMarks, folders: shownFolders, x: r.right - 260, y: r.y }); };
function fitMarks() {
  const m = $('marks'); if (m.hidden || !S) return;
  const list = [...m.children].filter((n) => n !== more); for (const n of list) n.style.display = '';
  more.style.display = 'none'; const end = m.getBoundingClientRect().right - 8, rights = list.map((n) => n.getBoundingClientRect().right);
  let fit = list.length;
  if (rights.at(-1) > end) { more.style.display = ''; fit = rights.filter((r) => r <= end - 34).length; list.slice(fit).forEach((n) => { n.style.display = 'none'; }); }
  shownMarks = Math.min(fit, S.bookmarks?.length || 0); shownFolders = fit - shownMarks;
}
new ResizeObserver(fitMarks).observe($('marks'));

const pretty = (u) => (/^vortax:\/\/newtab/.test(u) ? '' : u.replace(/^https:\/\/(www\.)?/, '').replace(/^([^/?#]+)\/$/, '$1'));
let markKey = '', barId = 0, lastState = '';
function draw() {
  applyLook(S);
  document.body.className = `${S.priv ? 'priv' : ''} ${S.motion ? '' : 'still'}`;
  drawTabs(); drawSide(); drawGrips();
  if (extCss) { const css = S.extHidden.map((id) => `[id="${id}"]{display:none}`).join(''); if (extCss.textContent !== css) extCss.textContent = css; }
  $('back').disabled = !S.back; $('fwd').disabled = !S.forward;
  const cur = S.tabs.find((t) => t.id === S.active), loading = !!cur?.loading;
  if ($('rel').on !== loading) { $('rel').on = loading; $('rel').innerHTML = icon(loading ? 'stop' : 'reload'); $('load').className = loading ? 'go' : ''; }
  if (!editing) $('addr').value = pretty(S.url);
  $('star').className = S.starred ? 'on' : ''; $('star').hidden = !/^http/.test(S.url); $('star').style.display = $('star').hidden ? 'none' : '';
  $('yt').style.display = S.youtube || S.media ? '' : 'none'; $('yt').title = $('yt').ariaLabel = S.youtube ? 'YouTube tools' : 'Player tools'; $('key').style.display = S.hasLogin ? '' : 'none';
  $('zoom').style.display = S.zoom === 100 ? 'none' : ''; $('zoom').textContent = S.zoom + '%';
  const n = S.net, sh = $('shield');
  sh.dataset.s = n.state;
  const label = { ready: S.priv ? 'Private' : 'Hidden', connecting: `${n.progress}%`, exposed: 'IP visible', error: 'Blocked' }[n.state] || '...';
  $('route').textContent = label + (S.blocked ? ` · ${S.blocked}` : '');
  sh.title = { ready: 'Your IP is hidden', connecting: `Hiding your IP, ${n.progress}% done`, exposed: 'Fast mode: sites see your real IP', error: `Traffic is stopped until your IP is hidden` }[n.state] + `. ${S.blocked} ads and trackers blocked on this page.`;
  if (lastState === 'connecting' && n.state === 'ready') { sh.classList.remove('pop'); void sh.offsetWidth; sh.classList.add('pop'); sound('shield'); }
  lastState = n.state;
  $('dl').innerHTML = icon('down') + (S.downloads.active ? `<span class="p" style="--p:${Math.round(S.downloads.progress * 100)}%"></span>` : '');
  const mk = JSON.stringify([S.bookmarks, S.folders]);
  if (mk !== markKey) {
    markKey = mk; $('marks').hidden = !S.bookmarks?.length && !S.folders?.length;
    $('marks').replaceChildren(...(S.bookmarks || []).map((b) => el('button', { title: `${b.title}\n${b.url}`, onclick: (e) => call('openUrl', { url: b.url, newTab: e.ctrlKey }), onauxclick: (e) => e.button === 1 && call('openUrl', { url: b.url, newTab: true }), oncontextmenu: () => call('bookmarkMenu', b.url) }, fav(b), el('span', {}, b.title))), ...(S.folders || []).map((f) => el('button', { title: f, onclick: (e) => { const r = rectOf(e.currentTarget); call('folderMenu', { name: f, x: r.x, y: r.y }); } }, el('span', { className: 'ic', html: icon('folder', 15) }), el('span', {}, f))), more);
    fitMarks();
  }
  if ((S.bar?.id || 0) !== barId) {
    barId = S.bar?.id || 0; const f = $('note'); f.hidden = !S.bar;
    if (S.bar) {
      const b = S.bar, send = (v) => call('answer', { id: b.id, value: v });
      const user = b.fields && el('input', { placeholder: 'Name', ariaLabel: 'Name' }), pass = b.fields && el('input', { type: 'password', placeholder: 'Password', ariaLabel: 'Password' });
      const val = (v) => (b.fields && v ? { user: user.value, pass: pass.value } : v);
      f.replaceChildren(...[el('span', { className: 'm' }, b.text), user, pass, ...b.buttons.map(([l, v], i) => el('button', { type: i ? 'button' : 'submit', className: i ? '' : 'main', onclick: i ? () => send(val(v)) : null }, l)), el('button', { type: 'button', ariaLabel: 'Dismiss', html: icon('stop', 14), style: 'background:none;padding:0 6px', onclick: () => send(null) })].filter(Boolean));
      f.onsubmit = (e) => { e.preventDefault(); if (b.buttons.length) send(val(b.buttons[0][1])); };
      f.style.animation = 'none'; void f.offsetWidth; f.style.animation = '';
    }
  }
}

// ---- address bar
const addr = $('addr');
const omniRect = () => { const r = $('omni').getBoundingClientRect(); return { x: r.left, y: r.bottom + 6, width: r.width }; };
let seq = 0;
addr.onfocus = () => { if (!editing) { editing = true; addr.value = /^vortax:\/\/newtab/.test(S?.url || '') ? '' : S?.url || ''; setTimeout(() => addr.select()); } };
addr.onblur = () => { setTimeout(() => { if (document.activeElement !== addr) { editing = false; if (S) addr.value = pretty(S.url); } }, 120); };
addr.oninput = async () => { typed = addr.value; const n = ++seq; const r = await call('suggest', { q: typed, rect: omniRect() }); if (n === seq) { items = r; sel = 0; } };
addr.onkeydown = (e) => {
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { if (!items.length) return; e.preventDefault(); sel = (sel + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length; addr.value = items[sel].kind === 'search' ? items[sel].title : items[sel].url; call('suggestSel', sel); }
  else if (e.key === 'Enter') { const x = items[sel]; seq++; const t = addr.value; done(); if (sel > 0 && x) call('pick', { ...x, newTab: e.altKey }); else if (t.trim()) call('go', { text: e.ctrlKey && /^[\w-]+$/.test(t) ? `${t}.com` : t, newTab: e.altKey }); sel = 0; }
  else if (e.key === 'Escape') { if (items.length) { items = []; sel = 0; call('hideOverlay'); } else { addr.value = S.url; addr.select(); } }
};
function done() { items = []; editing = false; addr.blur(); }

$('new').onclick = () => { call('new'); };
$('tabs').parentElement.ondblclick = (e) => { if (e.target.id === 'tabs') call('new'); };
$('back').onclick = () => call('back'); $('fwd').onclick = () => call('forward'); $('rel').onclick = () => call(S.tabs.find((t) => t.id === S.active)?.loading ? 'stop' : 'reload');
$('logo').onclick = () => call('home'); $('star').onclick = () => call('star'); $('key').onclick = () => call('login'); $('dl').onclick = () => call('show', 'downloads'); $('zoom').onclick = () => call('zoomReset');
$('shield').onclick = (e) => { const r = rectOf(e.currentTarget); call('overlay', { kind: 'shield', rect: { x: r.x, y: r.y, width: 372 } }); };
$('yt').onclick = (e) => { const r = rectOf(e.currentTarget); call('overlay', { kind: S.youtube ? 'youtube' : 'player', rect: { right: r.right, y: r.y, width: 350 } }); };
$('menu').onclick = (e) => { const r = rectOf(e.currentTarget); call('menu', { x: r.x - 220, y: r.y }); };

// ---- find in page
const ft = $('findText');
let lastFind = '';
const find = (forward = true) => { const next = ft.value === lastFind; lastFind = ft.value; call('find', { text: ft.value, forward, next }); if (!ft.value) $('findN').textContent = ''; };
const endFind = () => { $('find').hidden = true; lastFind = ''; call('findStop'); };
ft.oninput = () => find(); $('findNext').onclick = () => find(true); $('findPrev').onclick = () => find(false); $('findX').onclick = endFind;
$('find').onsubmit = (e) => { e.preventDefault(); find(true); };
ft.onkeydown = (e) => { if (e.key === 'Escape') endFind(); if (e.key === 'Enter' && e.shiftKey) { e.preventDefault(); find(false); } };

vx.on((name, d) => {
  if (name === 'state') { const first = !S; const moved = S && S.active !== d.active, grew = S ? d.tabs.length - S.tabs.length : 0, sameWs = S?.ws === d.ws; S = d; if (first) { if (!S.intro) sound('start'); prepare(S); } else if (sameWs && grew) sound(grew > 0 ? 'open' : 'close'); else if (moved || !sameWs) sound('select'); if (moved) { if (/^vortax:\/\/newtab/.test(d.url)) addr.value = ''; else { editing = false; addr.blur(); } } draw(); if (first) document.body.style.opacity = 1; }
  if (name === 'focus-address') { editing = false; addr.focus(); addr.onfocus(); }
  if (name === 'overlay-hidden') { items = []; sel = 0; }
  if (name === 'find') { $('find').hidden = false; ft.focus(); ft.select(); }
  if (name === 'found') $('findN').textContent = d.n ? `${d.i} of ${d.n}` : 'No matches';
  if (name === 'ext-open') openExt(d);
  if (name === 'sound') sound(d);
  if (name === 'burned') sound('burn');
  if (name === 'burned' && S.motion) { $('burn').hidden = false; setTimeout(() => { $('burn').hidden = true; }, 950); }
});
new ResizeObserver(() => { $('grips').style.top = $('head').offsetHeight + 'px'; call('height', $('head').offsetHeight); }).observe($('head'));
call('ready');
