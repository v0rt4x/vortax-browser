import { icon, el, fav, host, mb, letter, applyLook, when } from '/icons.js';
const { vx } = window, box = document.getElementById('box');
const call = (c, a) => vx.call(c, a);
let ytTab = 'play', kind = '', D = null, timer = 0;
const COUNTRIES = { de: 'Germany', nl: 'Netherlands', fr: 'France', ch: 'Switzerland', at: 'Austria', se: 'Sweden', fi: 'Finland', pl: 'Poland', ro: 'Romania', cz: 'Czechia', gb: 'United Kingdom', us: 'United States', ca: 'Canada', '': 'Anywhere' };
const toggle = (on, fn) => el('input', { type: 'checkbox', className: 'switch', role: 'switch', checked: on, onchange: (e) => fn(e.target.checked) });
const row = (title, note, control) => el('label', { className: 'row' }, el('div', {}, title, note ? el('small', {}, note) : null), control);
const set = (p) => { call('set', p); Object.assign(D.settings, p); };

function suggest(d) {
  const ic = { search: 'search', go: 'open', past: 'clock', star: 'star', tab: 'tab' };
  box.replaceChildren(el('div', { className: 'sug' }, d.items.map((x, i) => el('button', { className: i === d.sel ? 'on' : '', onmousedown: (e) => { e.preventDefault(); call('pick', { ...x, newTab: e.ctrlKey }); } },
    el('span', { html: icon(ic[x.kind], 16), style: 'display:grid;color:var(--dim)' }), el('span', { className: 't' }, x.title || host(x.url)), el('span', { className: 'u' }, x.kind === 'search' ? `Search with ${x.engine}` : x.kind === 'tab' ? 'Switch to this tab' : x.url.replace(/^https?:\/\/(www\.)?/, ''))))));
}

function shield() {
  const { net: n, settings: s } = D;
  const look = { ready: ['Your IP is hidden', 'var(--good)', 'shield'], connecting: [`Connecting, ${n.progress}%`, 'var(--b)', 'shield'], exposed: ['Fast mode: your IP is visible', 'var(--warn)', 'open'], error: ['Traffic is stopped', 'var(--bad)', 'lock'], off: ['Starting', 'var(--b)', 'shield'] }[n.state];
  const where = n.exit ? `Sites see ${n.exit.ip}${n.exit.country ? `, ${n.exit.country}` : ''}` : n.state === 'exposed' ? 'Ads are still blocked. Sites see your real address.' : n.state === 'ready' ? 'Checking which IP sites see...' : n.mode === 'proxy' && n.detail || 'Nothing leaves until the hidden route is ready.';
  const mode = (id, label) => el('button', { className: n.mode === id ? 'on' : '', onclick: () => set({ mode: id }) }, label);
  box.replaceChildren(el('div', { className: 'pad' },
    el('div', { className: 'head' }, el('span', { className: `orb${n.state === 'connecting' ? ' spin' : ''}`, style: `--c:${look[1]}`, html: icon(look[2], 23) }), el('div', {}, el('h2', {}, look[0]), el('p', {}, where))),
    el('div', { className: 'seg' }, mode('tor', 'Hidden'), mode('proxy', 'My proxy'), mode('direct', 'Fast')),
    n.mode === 'tor' && el('p', { className: 'hint' }, 'Sites can tell you use the hidden network, but never who you are. A hidden IP is a public exit, so checkers flag it as Tor — that is normal and hides nothing about you.'),
    el('div', { className: 'rows' },
      n.mode === 'tor' && row('Appear from', 'Page clocks follow this country', el('select', { onchange: (e) => set({ country: e.target.value }) }, Object.entries(COUNTRIES).map(([v, t]) => el('option', { value: v, selected: v === s.country }, t)))),
      n.mode === 'tor' && el('div', { className: 'row' }, el('div', {}, 'New IP', el('small', {}, 'Takes a new hidden route')), el('button', { className: 'btn', disabled: n.state !== 'ready', onclick: async (e) => { const b = e.target; b.disabled = true; b.textContent = 'Changing...'; await call('newIp').catch(() => {}); } }, 'Change IP')),
      n.mode === 'proxy' && el('div', { className: 'row' }, el('div', {}, 'Proxy address', el('small', {}, s.proxy ? s.proxy.replace(/\/\/.*@/, '//') : 'Not set, so all traffic is stopped')), el('button', { className: 'btn', onclick: () => call('show', 'settings') }, 'Edit')),
      n.mode !== 'direct' && row('YouTube in fast mode', 'YouTube and Google video servers see your real IP', toggle(s.youtube === 'direct', (v) => set({ youtube: v ? 'direct' : 'hidden' }))),
      row('Block ads and trackers', `${D.total.toLocaleString('en')} blocked so far`, toggle(s.adblock, (v) => { set({ adblock: v }); D.adblock = v && !s.adblockOff.includes(D.host.replace(/^www\./, '')); shield(); call('reload'); })),
      s.adblock && D.host && !/^(newtab|settings|history|bookmarks|downloads|extensions|passwords|import|mods|account)$/.test(D.host) && row(`Block ads on ${D.host.replace(/^www\./, '')}`, `${D.blocked} blocked on this page`, toggle(D.adblock, () => { D.adblock = !D.adblock; call('site'); })))));
}

const LOOKS = { Natural: { glowPower: 60, glowSize: 160, glowBlur: 80, glowColour: 120 }, Vivid: { glowPower: 85, glowSize: 220, glowBlur: 70, glowColour: 220 }, Cinema: { glowPower: 45, glowSize: 320, glowBlur: 100, glowColour: 140 }, Neon: { glowPower: 80, glowSize: 120, glowBlur: 30, glowColour: 300 } };
function youtube() {
  const s = D.settings, y = s.yt, st = D.state || { rate: 1, boost: 1 };
  const run = async (name, value) => { const r = await call('yt', { name, value }); if (r) { D.state = r; } };
  const sy = (p) => { Object.assign(y, p); call('set', { yt: p }); };
  const slider = (label, min, max, step, val, fmt, fn, end) => { const v = el('span', { className: 'val' }, fmt(val)); return el('div', { className: 'row', style: 'display:block' }, el('div', { style: 'display:flex;justify-content:space-between' }, label, v), el('input', { type: 'range', min, max, step, value: val, ariaLabel: label, oninput: (e) => { v.textContent = fmt(+e.target.value); fn(+e.target.value); }, onchange: (e) => end?.(+e.target.value) })); };
  const pct = (v) => `${Math.round(v)}%`, pick = (list, val, fn) => el('select', { onchange: (e) => fn(e.target.value) }, list.map(([v, t]) => el('option', { value: v, selected: String(v) === String(val) }, t)));
  const act = (c, i, t, on) => el('button', { className: on ? 'on' : '', onclick: async () => { await run(c); if (['loop', 'audio', 'ab'].includes(c)) youtube(); }, html: icon(i, 19) }, t);
  const pic = st.picture || { brightness: 100, contrast: 100, saturate: 100 };
  const tune = (k, t) => slider(t, 50, 160, 5, pic[k], pct, (v) => { pic[k] = v; run('picture', { ...pic }); });
  const views = {
    play: () => [
      el('div', { className: 'grid' }, act('pip', 'pip', 'Pop out'), act('frame', 'shot', 'Save frame'), act('loop', 'reload', 'Loop', st.loop), act('ab', 'split', ['Repeat part', 'Set end', 'Stop part'][st.ab || 0], st.ab)),
      slider('Speed', 0.25, 4, 0.05, st.rate, (v) => `${+v.toFixed(2)}x`, (v) => run('rate', v)),
      row('Quality', `Used for every video, up to the best it offers${st.playing ? `. Now ${st.playing}p` : ''}`, pick([['auto', 'Automatic'], ['highres', 'Highest'], ['hd2160', '4K'], ['hd1440', '1440p'], ['hd1080', '1080p'], ['hd720', '720p'], ['large', '480p'], ['small', '240p']], y.quality, (v) => sy({ quality: v }))),
      st.subs?.length > 0 && row('Subtitles', null, pick([['', 'Off'], ...st.subs.map((x) => [`${x.code}|${x.kind}`, x.name])], st.sub, (v) => { st.sub = v; run('subs', v); })),
      row('Keep watching in other tabs', 'The video pops out when you switch tab', toggle(y.autoPip, (v) => sy({ autoPip: v }))),
      row('Skip sponsors and intros', 'Uses SponsorBlock', toggle(y.sponsor, (v) => sy({ sponsor: v }))),
      row('Never ask "still watching?"', null, toggle(y.stillWatching, (v) => sy({ stillWatching: v }))),
      row('Sleep timer', st.sleep ? `Stops in ${st.sleep} min` : 'Fades out, then pauses', pick([[0, 'Off'], [15, '15 min'], [30, '30 min'], [60, '1 hour'], [90, '1.5 hours']], st.sleep ? [15, 30, 60, 90].find((x) => st.sleep <= x) : 0, (v) => run('sleep', +v))),
      D.net.mode !== 'direct' && row('Fast mode', 'YouTube sees your real IP', toggle(s.youtube === 'direct', (v) => { set({ youtube: v ? 'direct' : 'hidden' }); call('reload'); }))],
    light: () => [
      row('Ambient light', 'The video lights up the page, and fills the black bars in theatre and full screen', toggle(y.ambient, (v) => { sy({ ambient: v }); youtube(); })),
      y.ambient && el('div', { className: 'pills', style: 'padding-bottom:12px' }, [[true, 'Automatic'], [false, 'My settings']].map(([v, t]) => el('button', { className: y.glowAuto === v ? 'on' : '', onclick: () => { sy({ glowAuto: v }); youtube(); } }, t)), y.glowAuto && el('p', { style: 'width:100%' }, 'Follows each scene by itself: brightness, colour, size and black bars.')),
      ...(y.ambient && !y.glowAuto ? [el('div', { className: 'pills', style: 'padding-bottom:12px' }, Object.entries(LOOKS).map(([n, l]) => el('button', { className: Object.keys(l).every((k) => y[k] === l[k]) ? 'on' : '', onclick: () => { sy(l); youtube(); } }, n))),
        slider('Brightness', 10, 100, 5, y.glowPower, pct, () => {}, (v) => sy({ glowPower: v })), slider('Reach', 20, 400, 10, y.glowSize, (v) => `${v}px`, () => {}, (v) => sy({ glowSize: v })), slider('Softness', 0, 100, 5, y.glowBlur, pct, () => {}, (v) => sy({ glowBlur: v })), slider('Colour', 50, 300, 10, y.glowColour, pct, () => {}, (v) => sy({ glowColour: v }))] : []),
      y.ambient && row('Follow the video', null, pick([['sync', 'In sync'], ['smooth', 'Smooth'], ['dreamy', 'Dreamy']], y.glowSync, (v) => sy({ glowSync: v }))),
      y.ambient && row('Pulse with the music', 'The light swells with the bass', toggle(y.glowPulse, (v) => sy({ glowPulse: v }))),
      y.ambient && slider('Change the colours', 0, 350, 10, y.glowShift, (v) => (v ? `${v}°` : 'Off'), () => {}, (v) => sy({ glowShift: v })),
      el('h3', {}, 'This video\'s picture'), tune('brightness', 'Brightness'), tune('contrast', 'Contrast'), tune('saturate', 'Colour'),
      st.picture && el('button', { className: 'btn', onclick: async () => { await run('picture', null); youtube(); } }, 'Reset picture')],
    sound: () => [
      row('Stable volume', 'Evens out loud and quiet parts', toggle(y.stable, (v) => sy({ stable: v }))),
      row('Voice boost', 'Lifts speech above music and noise', toggle(y.voice, (v) => sy({ voice: v }))),
      row('Audio only', 'Turns the picture off and uses less data', toggle(st.audio, () => run('audio'))),
      slider('Volume boost', 1, 4, 0.1, st.boost, (v) => pct(v * 100), (v) => run('boost', v)),
      el('h3', {}, 'Sound mode'), el('div', { className: 'pills' }, [['off', 'Normal'], ['bass', 'Bass'], ['music', 'Music'], ['night', 'Night']].map(([v, t]) => el('button', { className: y.eq === v ? 'on' : '', onclick: () => { sy({ eq: v }); youtube(); } }, t))),
      el('p', {}, y.eq === 'night' ? 'Loud parts are softened and quiet parts lifted.' : 'Applies to every video until you change it.')],
    page: () => [
      row('Always dark', null, toggle(y.dark, (v) => sy({ dark: v }))),
      row('Hide Shorts', null, toggle(y.shorts, (v) => sy({ shorts: v }))),
      row('Focus mode', 'Hides suggestions and comments beside the video', toggle(y.focus, (v) => sy({ focus: v }))),
      row('Hide end cards', 'Nothing covers the last seconds', toggle(y.endCards, (v) => sy({ endCards: v }))),
      row('Open in theatre view', null, toggle(y.theater, (v) => sy({ theater: v }))),
      row('Show dislikes', 'Sends the video ID to returnyoutubedislike.com', toggle(y.dislikes, (v) => sy({ dislikes: v })))],
  };
  box.replaceChildren(el('div', { className: 'pad' }, el('h2', {}, 'YouTube tools'),
    el('div', { className: 'seg' }, [['play', 'Play'], ['light', 'Light'], ['sound', 'Sound'], ['page', 'Page']].map(([k, t]) => el('button', { className: ytTab === k ? 'on' : '', onclick: () => { ytTab = k; youtube(); } }, t))),
    el('div', { className: 'rows' }, views[ytTab]())));
}

// The same controls for players on any other site.
function player() {
  const st = D.state;
  if (!st) { box.replaceChildren(el('div', { className: 'pad' }, el('h2', {}, 'Player tools'), el('p', {}, 'No player was found on this page. Start the video, then open this again.'))); return; }
  const take = (r) => { if (r) { D.state = r; } }, run = async (name, value) => take(await call('player', { name, value })), save = async (p) => { take(await call('playerSet', p)); };
  const pick = (list, val, fn) => el('select', { onchange: (e) => fn(+e.target.value) }, list.map(([v, t]) => el('option', { value: v, selected: v === val }, t)));
  const slider = (label, min, max, step, val, fmt, fn) => { const v = el('span', { className: 'val' }, fmt(val)); return el('div', { className: 'row', style: 'display:block' }, el('div', { style: 'display:flex;justify-content:space-between' }, label, v), el('input', { type: 'range', min, max, step, value: val, ariaLabel: label, oninput: (e) => { v.textContent = fmt(+e.target.value); fn(+e.target.value); } })); };
  const act = (c, i, t, on) => el('button', { className: on ? 'on' : '', onclick: async () => { await run(c); player(); }, html: icon(i, 19) }, t);
  box.replaceChildren(el('div', { className: 'pad' }, el('h2', {}, 'Player tools'), el('p', {}, `For ${D.host.replace(/^www\./, '')}. Sound and light choices are remembered for this site.`),
    el('div', { className: 'rows' },
      st.video && el('div', { className: 'grid', style: 'grid-template-columns:1fr 1fr' }, act('pip', 'pip', 'Pop out'), act('loop', 'reload', 'Loop', st.loop)),
      st.sound ? [row('Stable volume', 'Evens out loud and quiet parts', toggle(st.prefs.stable, (v) => save({ stable: v }))),
        row('Voice boost', 'Lifts speech above music and noise', toggle(st.prefs.voice, (v) => save({ voice: v }))),
        slider('Volume boost', 1, 4, 0.1, st.boost, (v) => `${Math.round(v * 100)}%`, (v) => run('boost', v))] : el('p', { className: 'hint' }, 'This player keeps its sound to itself, so stable volume and the boosts cannot be used here.'),
      st.video && row('Ambient light', 'The video lights up the page around it', toggle(st.prefs.ambient, (v) => save({ ambient: v }))),
      st.subs.length > 0 && row('Subtitles', null, pick([[-1, 'Off'], ...st.subs.map((t, i) => [i, t])], st.sub, (v) => run('subs', v))),
      row('Sleep timer', st.sleep ? `Stops in ${st.sleep} min` : 'Fades out, then pauses', pick([[0, 'Off'], [15, '15 min'], [30, '30 min'], [60, '1 hour'], [90, '1.5 hours']], st.sleep ? [15, 30, 60, 90].find((x) => st.sleep <= x) : 0, (v) => run('sleep', v))),
      slider('Speed', 0.25, 4, 0.05, st.rate, (v) => `${+v.toFixed(2)}x`, (v) => run('rate', v)),
      st.quality && row('Quality', null, pick(st.quality.list.map((t, i) => [i, t]), st.quality.at, (v) => run('quality', v))),
      st.video && (!st.quality || !st.subs.length) && el('p', { className: 'hint' }, `${[!st.subs.length && 'Subtitles', !st.quality && 'quality'].filter(Boolean).join(' and ').replace(/^q/, 'Q')}: use the player's own button. This player does not let the browser change ${!st.quality && !st.subs.length ? 'them' : 'it'}.`))));
}

async function control(now) {
  const m = now || await call('metrics'); if (kind !== 'control') return;
  const s = D.settings, first = !box.querySelector('.ctl');
  if (first) {
    const range = (id, label, max, step, fmt) => { const v = el('span', { className: 'val' }, fmt(s[id])); return el('div', { className: 'row', style: 'display:block' }, el('div', { style: 'display:flex;justify-content:space-between' }, label, v), el('input', { type: 'range', min: 0, max, step, value: s[id], ariaLabel: label, oninput: (e) => { v.textContent = fmt(+e.target.value); }, onchange: (e) => set({ [id]: +e.target.value }) })); };
    box.replaceChildren(el('div', { className: 'pad ctl' }, el('h2', {}, 'Control'),
      el('div', { className: 'bars', style: 'margin-top:12px' }, ['ram', 'cpu'].map((k) => el('div', {}, el('small', { style: 'color:var(--soft)' }, k === 'ram' ? 'Memory used by VORTAX' : 'Processor'), el('div', { className: 'big', id: k }), el('div', { className: 'meter' }, el('i', { id: k + 'm' }))))),
      el('div', { className: 'hot', id: 'hot' }), el('p', { id: 'zz' }),
      el('div', { className: 'rows' },
        range('ramLimit', 'Memory limit', Math.min(16384, m.total), 256, (v) => (v ? mb(v) : 'Off')),
        range('netLimit', 'Network limit', 200, 5, (v) => (v ? `${v} Mbit/s` : 'Off')),
        row('Game mode', 'Sleeps background tabs and gives your game priority', toggle(s.gameMode, (v) => set({ gameMode: v }))))));
  }
  const q = (i) => document.getElementById(i);
  q('ram').textContent = mb(m.ram); q('ramm').style.width = Math.min(100, (m.ram / (s.ramLimit || m.total)) * 100) + '%';
  q('cpu').textContent = m.cpu + '%'; q('cpum').style.width = Math.min(100, m.cpu) + '%';
  q('zz').textContent = m.sleeping ? `${m.sleeping} tabs asleep, using no memory` : '';
  q('hot').replaceChildren(...m.tabs.map((t) => el('div', {}, fav({ ...t, url: t.title }), el('span', { className: 't' }, t.title), el('em', {}, `${mb(t.ram)}  ${t.cpu}%`), el('button', { title: t.active ? 'Close tab' : 'Put to sleep', ariaLabel: t.active ? 'Close tab' : 'Put to sleep', html: icon(t.active ? 'stop' : 'moon', 15), onclick: () => call('kill', t.id).then(() => control()) }))));
}

function extensions() {
  const l = D.extensions || [], name = (x) => x.name.replace(/ for (Chrome|Opera( GX)?|Edge|Brave)\b/i, '');
  const small = (i, label, fn, on) => el('button', { className: on ? 'on' : '', title: label, ariaLabel: label, html: icon(i, 16), onclick: fn });
  box.replaceChildren(el('div', { className: 'pad exts' }, el('h2', {}, 'Extensions'),
    l.length ? el('p', {}, 'Click one to open it. The pin keeps its button on the toolbar.') : el('p', {}, 'You have no extensions yet.'),
    el('div', { className: 'list' }, l.map((x) => el('div', {},
      el('button', { className: 'm', title: x.name, onclick: () => (x.button ? call('extOpen', x.id) : x.options ? call('openUrl', { url: x.options, newTab: true }) : call('show', 'extensions')) }, el('img', { src: `crx://extension-icon/${x.id}/32/2`, width: 20, height: 20, alt: '', onerror: (e) => e.target.replaceWith(letter(x.name, x.name)) }), el('span', {}, name(x))),
      x.options && small('gear', `Options for ${name(x)}`, () => { call('hideOverlay'); call('openUrl', { url: x.options, newTab: true }); }),
      small('trash', `Remove ${name(x)}`, () => call('extRemove', x.id)),
      x.button && small('pin', x.pinned ? `Unpin ${name(x)}` : `Pin ${name(x)}`, async () => { D.extensions = await call('extPin', x.id); extensions(); }, x.pinned)))),
    el('div', { className: 'ends' }, el('button', { className: 'btn', onclick: () => call('show', 'extensions') }, 'Manage extensions'))));
}

// ---- the tabs of a workspace, while the mouse is on its button
async function tabs() {
  const ws = D.ws, l = await call('wsTabs', ws.id); if (kind !== 'tabs' || D.ws.id !== ws.id) return;
  box.replaceChildren(el('div', { className: 'pad' }, el('h2', {}, ws.name), l.length ? el('p', {}, `${l.length} ${l.length === 1 ? 'tab' : 'tabs'}. Right-click its button to close them all.`) : el('p', {}, 'No tabs open here.'),
    l.length > 0 && el('div', { className: 'cards' }, l.map((t) => el('div', { className: `card${t.on ? ' on' : ''}` },
      el('button', { title: t.title, onclick: () => call('select', t.id) }, el('span', { className: 'shot' }, t.pic ? el('img', { src: t.pic, alt: '' }) : fav(t)), el('span', { className: 'cap' }, fav(t), el('span', {}, t.title))),
      el('button', { className: 'x', title: 'Close tab', ariaLabel: `Close ${t.title}`, html: icon('stop', 13), onclick: async () => { await call('close', t.id); setTimeout(() => kind === 'tabs' && tabs(), 150); } }))))));
}
document.documentElement.addEventListener('pointerenter', () => { if (kind === 'tabs') call('peekKeep'); });
document.documentElement.addEventListener('pointerleave', () => { if (kind === 'tabs') call('peekEnd'); });

// ---- main menu: the logo opens a tab, the places you go circle around it, then tools for this page
const AROUND = [['history', 'clock', 'History', 'Ctrl+H'], ['bookmarks', 'star', 'Bookmarks'], ['downloads', 'down', 'Downloads', 'Ctrl+J'], ['passwords', 'key', 'Passwords'], ['settings', 'gear', 'Settings'], ['extensions', 'puzzle', 'Extensions'], ['tools', 'wrench', 'Tools'], ['private', 'mask', 'Private', 'Ctrl+Shift+N'], ['window', 'win', 'New window', 'Ctrl+N']];
const HERE = [['find', 'search', 'Find', 'Ctrl+F'], ['split', 'split', 'Split view', 'Ctrl+Shift+E'], ['record', 'rec', 'Record'], ['snapshot', 'shot', 'Snapshot', 'Ctrl+Shift+S'], ['pip', 'pip', 'Pop out video', 'Alt+P'], ['print', 'print', 'Print', 'Ctrl+P']];
const REST = [['tab', 'plus', 'New tab', 'Ctrl+T'], ['control', 'gauge', 'Memory and processor'], ['burn', 'fire', 'Burn this session', 'Ctrl+Shift+Delete'], ['exit', 'power', 'Close VORTAX']];
function menu() {
  const run = (id) => call('act', id), tip = (x) => x[2] + (x[3] ? ` (${x[3]})` : '');
  const say = el('p', { className: 'say1', ariaHidden: 'true' }), tell = (x) => say.replaceChildren(el('b', {}, x[2]), x[3] ? el('kbd', {}, x[3]) : ''), first = REST[0];
  const button = (x, cls, ...kids) => el('button', { className: cls, title: '', ariaLabel: tip(x), onclick: () => run(x[0]), onpointerenter: () => tell(x), onfocus: () => tell(x), onpointerleave: () => tell(first) }, ...kids);
  const orbit = el('div', { className: 'orbit' }, el('div', { className: 'ring' }, AROUND.map((x, i) => { const a = (i / AROUND.length) * 2 * Math.PI - Math.PI / 2; return el('span', { className: 'at', style: `left:${50 + 39 * Math.cos(a)}%;top:${50 + 39 * Math.sin(a)}%` }, button(x, `moon${x[0] === 'private' ? ' dusk' : ''}`, el('i', { html: icon(x[1], 20) }), el('span', {}, x[2]))); })),
    button(first, 'core', el('img', { src: '/icon.png', alt: '' }), el('i', { html: icon('plus', 22) })));
  const zoomed = el('b', { role: 'status' }, `${D.zoom}%`), zoom = (d) => async () => { zoomed.textContent = `${await call('zoom', d)}%`; };
  const body = el('div', {}, orbit, say, el('div', { className: 'here' }, HERE.map((x) => button(x, '', el('i', { html: icon(x[1], 18) }), x[2]))),
    el('div', { className: 'foot' }, el('div', { className: 'zoom', role: 'group', ariaLabel: 'Page zoom' }, el('button', { title: 'Zoom out', ariaLabel: 'Zoom out', html: icon('minus', 15), onclick: zoom(-1) }), el('button', { title: 'Back to 100%', ariaLabel: 'Reset zoom', onclick: zoom(0) }, zoomed), el('button', { title: 'Zoom in', ariaLabel: 'Zoom in', html: icon('plus', 15), onclick: zoom(1) })),
      button(REST[1], 'mini', el('i', { html: icon('gauge', 18) })), button(REST[2], 'mini hotly', el('i', { html: icon('fire', 18) })), button(REST[3], 'mini', el('i', { html: icon('power', 18) }))));
  const found = el('div', { className: 'sug', hidden: true }), all = [first, ...AROUND, ...HERE, ...REST.slice(1)]; let hits = [], at = 0;
  const mark = () => [...found.children].forEach((b, i) => b.classList.toggle('on', i === at));
  const ask = el('input', { type: 'text', placeholder: 'What do you want to do?', ariaLabel: 'Search the menu', spellcheck: false, oninput: () => {
    const q = ask.value.trim().toLowerCase(); hits = q ? all.filter((x) => `${x[2]} ${x[0]}`.toLowerCase().includes(q)) : []; at = 0; body.hidden = !!q; found.hidden = !q;
    found.replaceChildren(...(hits.length ? hits.map((x) => el('button', { onclick: () => run(x[0]) }, el('span', { html: icon(x[1], 17), style: 'display:grid' }), el('span', { className: 't' }, x[2]), el('span', { className: 'u' }), x[3] && el('kbd', {}, x[3]))) : [el('p', { className: 'hint' }, 'Nothing here does that.')])); mark();
  }, onkeydown: (e) => { const d = { ArrowDown: 1, ArrowUp: -1 }[e.key]; if (hits.length && d) { e.preventDefault(); e.stopPropagation(); at = (at + d + hits.length) % hits.length; mark(); } else if (e.key === 'Enter' && hits[at]) run(hits[at][0]); } });
  box.replaceChildren(el('div', { className: 'pad deck' }, el('label', { className: 'ask1' }, el('span', { html: icon('search', 16) }), ask), found, body)); tell(first); ask.focus();
}
// Arrow keys go to the nearest button that way.
addEventListener('keydown', (e) => {
  const v = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key], from = document.activeElement; if (kind !== 'menu' || !v || (from.tagName === 'INPUT' && v[0])) return;
  const mid = (n) => { const r = n.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }, [x, y] = mid(from);
  const to = [...box.querySelectorAll('button,input')].filter((n) => n !== from && n.offsetWidth).map((n) => { const [a, b] = mid(n), along = (a - x) * v[0] + (b - y) * v[1], off = Math.abs((a - x) * v[1]) + Math.abs((b - y) * v[0]); return { n, d: along > 4 ? along + 2 * off : Infinity }; }).sort((a, b) => a.d - b.d)[0];
  if (to && to.d < Infinity) { e.preventDefault(); to.n.focus(); }
});

// ---- split view: a small map of the pages, and what else could be there
function split(s = D.split) {
  if (kind !== 'split') return;
  const run = async (c, a) => split(await call(c, a)), many = s.cells.length > 1, map = el('div', { className: 'map', style: `aspect-ratio:${Math.max(1, Math.min(2.4, s.wide))}` });
  s.cells.forEach((c, i) => {
    const n = el('div', { className: c.on ? 'on' : '', style: `left:${c.x * 100}%;top:${c.y * 100}%;width:${c.w * 100}%;height:${c.h * 100}%` },
      el('div', { className: 'cell', tabIndex: many ? 0 : -1, title: c.title, ariaLabel: `${c.title}, place ${i + 1}${many ? '. Arrow keys move it.' : ''}` }, fav(c), el('span', { className: 't' }, c.title), many && el('button', { title: 'Take out', ariaLabel: `Take out ${c.title}`, html: icon('stop', 13), onclick: () => run('splitDrop', c.id) })));
    n.dataset.id = c.id; const under = (e) => { const x = document.elementFromPoint(e.clientX, e.clientY)?.closest('.map>div'); return x && x !== n ? x : null; };
    const mark = (x) => map.querySelectorAll('.to').forEach((o) => o !== x && o.classList.remove('to'));
    n.onpointerdown = (e) => { if (!many || e.button || e.target.closest('button')) return; n.setPointerCapture(e.pointerId); n.classList.add('up'); };
    n.onpointermove = (e) => { if (!n.classList.contains('up')) return; const x = under(e); mark(x); x?.classList.add('to'); };
    n.onpointerup = (e) => { if (!n.classList.contains('up')) return; const x = under(e); if (x) run('arrange', { swap: [c.id, +x.dataset.id] }); };
    n.onlostpointercapture = () => { n.classList.remove('up'); mark(null); };
    n.onkeydown = async (e) => { const o = s.cells[i + ({ ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key] || 0)]; if (!many || !o || o === c) return; e.preventDefault(); await run('arrange', { swap: [c.id, o.id] }); box.querySelector(`.map>[data-id="${c.id}"] .cell`)?.focus(); };
    map.append(n);
  });
  box.replaceChildren(el('div', { className: 'pad' }, el('h2', {}, 'Split view'), el('p', {}, many ? 'Drag a page onto another to swap them. On the screen, drag the edges between pages to resize.' : 'Add a page to see it next to this one, up to six at once.'), map,
    many && el('div', { className: 'seg' }, [['cols', 'Side by side'], ['rows', 'Stacked'], ['grid', 'Grid'], ['main', 'One large']].map(([k, t]) => el('button', { className: s.layout === k ? 'on' : '', ariaPressed: String(s.layout === k), onclick: () => run('arrange', { layout: k }) }, t))),
    el('h3', {}, s.room ? 'Add a page' : 'Six pages is the most. Take one out to add another.'),
    s.room && el('div', { className: 'add' }, s.others.map((t) => el('button', { title: t.title, onclick: () => run('splitAdd', t.id) }, fav(t), el('span', { className: 't' }, t.title), el('span', { html: icon('plus', 15), style: 'display:grid' }))), el('button', { onclick: () => run('splitAdd') }, el('span', { html: icon('plus', 16), style: 'display:grid' }), el('span', { className: 't' }, 'New tab'))),
    many && el('div', { className: 'row2' }, el('button', { className: 'btn', onclick: () => run('arrange', { even: true }) }, 'Even sizes'), el('button', { className: 'btn', onclick: () => call('split').then(() => call('hideOverlay')) }, 'Leave split view'))));
}

// ---- screen recorder
const R = { id: 'tab', sound: true, mic: false, fps: 30 };
async function record() {
  R.id = 'tab';
  const draw = (list) => {
    const top = box.querySelector('.pickrec')?.scrollTop || 0;
    const card = (id, title, pic) => el('div', { className: `card whole${R.id === id ? ' on' : ''}` }, el('button', { title, ariaPressed: String(R.id === id), onclick: () => { R.id = id; draw(list); } }, el('span', { className: 'shot' }, pic), el('span', { className: 'cap' }, el('span', {}, title))));
    box.replaceChildren(el('div', { className: 'pad' }, el('h2', {}, 'Record the screen'), el('p', {}, 'Choose what to record. Videos are saved in your Videos folder, under VORTAX.'),
      el('div', { className: 'cards pickrec' }, card('tab', 'This tab', fav(D.tab)), (list || []).map((s) => card(s.id, s.name, el('img', { src: s.pic, alt: '' })))), !list && el('p', { className: 'hint' }, 'Looking for screens and windows...'),
      el('div', { className: 'rows' }, row('Sound', R.id === 'tab' ? 'What this tab plays' : 'Everything this computer plays', toggle(R.sound, (v) => { R.sound = v; })), row('Microphone', 'Adds your voice', toggle(R.mic, (v) => { R.mic = v; })),
        row('Smoothness', '60 is best for games and video, with larger files', el('select', { onchange: (e) => { R.fps = +e.target.value; } }, [30, 60].map((n) => el('option', { value: n, selected: R.fps === n }, `${n} a second`))))),
      el('button', { className: 'btn main wide', onclick: () => call('recStart', { ...R }) }, 'Start recording')));
    box.querySelector('.pickrec').scrollTop = top;
  };
  draw(null); const l = await call('recSources').catch(() => []); if (kind === 'record') draw(l);
}

function ask() {
  const shown = performance.now(), done = (yes) => call('asked', yes);
  const no = el('button', { className: 'btn', onclick: () => done(false) }, D.no || 'Cancel');
  const pic = () => el('span', { className: 'orb', style: `--c:var(--${D.danger ? 'bad' : 'a'})`, html: icon(D.icon, 23) });
  box.replaceChildren(el('div', { className: 'pad', role: 'alertdialog', ariaModal: 'true' },
    el('div', { className: 'head' }, D.image ? el('img', { src: D.image, alt: '', width: 44, height: 44, onerror: (e) => e.target.replaceWith(pic()) }) : pic(), el('h2', { id: 'q' }, D.title)),
    el('div', { id: 'why' }, D.text && el('p', { className: 'say' }, D.text), D.warn && el('p', { className: 'say warn' }, D.warn),
      D.perms && el('div', { className: 'perms' }, el('h3', {}, D.perms.length ? 'Permissions' : 'It asks for no special permissions'), D.perms.slice(0, 14).map((x) => el('span', {}, x)), D.perms.length > 14 && el('span', {}, `and ${D.perms.length - 14} more`))),
    // a click already on its way to the page must not confirm
    el('div', { className: 'ends' }, no, el('button', { className: `btn ${D.danger ? 'bad' : 'main'}`, onclick: () => { if (performance.now() - shown > 400) done(true); } }, D.yes))));
  const card = box.firstChild; card.setAttribute('aria-labelledby', 'q'); card.setAttribute('aria-describedby', 'why'); no.focus();
}
document.addEventListener('mousedown', (e) => { if (kind === 'ask' && !box.contains(e.target)) call('asked', false); });

// The box never grows past this view, so its content says how tall the view should be.
async function account() {
  const a = await call('account'); if (kind !== 'account') return; const page = () => call('show', 'account');
  const line = (n, t, note, fn, bad) => el('button', { className: 'aline', onclick: fn }, el('span', { html: icon(n, 20) }), el('span', { className: 'two' }, el('span', { className: 't' }, t), el('small', { className: bad ? 'bad' : '' }, note)));
  if (!a.name) return box.replaceChildren(el('div', { className: 'pad hi' }, el('span', { className: 'face', html: icon('user', 40) }), el('h2', {}, 'Your VORTAX account'), el('p', {}, a.error || 'One account for all your PCs. Sign in on any of them and your passwords, bookmarks and settings are there.'), el('button', { className: 'btn main', onclick: () => call('show', 'account') }, 'Sign in or create one')));
  const wait = a.need || a.locked;
  box.replaceChildren(el('div', { className: 'pad hi' }, el('button', { className: 'act out', title: 'Sign out', ariaLabel: 'Sign out', html: icon('leave', 19), onclick: page }), el('span', { className: 'face' }, a.name[0].toUpperCase()), el('h2', {}, `Hello ${a.name.split('@')[0]}!`),
    el('div', { className: 'alines' }, line('sync', 'Sync', a.busy ? 'Saving...' : a.error || when(a.last), () => call('accountSync'), a.error), line('key', 'Passwords', wait ? 'Waiting for your master password' : 'Open your vault', () => (a.need ? page() : call('pwOpen')), wait), line('gear', 'Manage account', 'What is saved, your PCs, password', page))));
}

// The quick vault behind the toolbar button.
const TYPES = { all: 'Everything', login: 'Passwords', card: 'Cards', identity: 'Personal details', note: 'Notes' };
let vaultType = 'all', vaultSort = 'used';
async function vault() {
  const v = await call('vault'); if (kind !== 'vault') return;
  if (v.foreign) return box.replaceChildren(el('div', { className: 'pad' }, el('h2', {}, 'Passwords'), el('p', {}, 'These passwords belong to another Windows account.')));
  if (v.locked) return locked((s) => call('vaultOpen', s), vault);
  const names = (i) => i.title || (i.type === 'login' ? host(i.origin) : i.type === 'card' ? 'Card' : 'Untitled'), out = el('div', { className: 'list' }), said = el('span', { className: 'said', ariaLive: 'polite' });
  const say = (t) => { said.textContent = t; clearTimeout(say.t); say.t = setTimeout(() => { said.textContent = ''; }, 2500); };
  const copy = async (i, field, t) => { await call('vaultCopy', { id: i.id, field }); say(`${t} copied`); };
  const page = (go) => call('pwOpen', go), act = (n, label, fn) => el('button', { className: 'act', title: label, ariaLabel: label, html: icon(n, 17), onclick: fn });
  const item = (i, here) => {
    const more = el('div', { className: 'more', hidden: true }, [i.type === 'login' && ['Copy name or email', () => copy(i, 'user', 'Name')], i.type === 'login' && ['Copy password', () => copy(i, 'pass', 'Password')], i.code && ['Copy 6-digit code', () => copy(i, 'code', 'Code')], i.type === 'card' && ['Copy card number', () => copy(i, 'number', 'Card number')], ['Edit', () => page({ id: i.id })], i.type === 'login' && ['Password history', () => page({ id: i.id, view: 'past' })], ['Move to trash', async () => { await call('vaultDrop', i.id); await vault(); }, 'bad']].filter(Boolean).map(([t, fn, c = '']) => el('button', { className: c, onclick: () => { more.hidden = true; fn(); } }, t)));
    return el('div', { className: 'it' }, el('div', { className: 'top' }, el('button', { className: 'main', title: here ? 'Fill it in on this page' : '', onclick: () => (here ? call('vaultFill', i.id) : page({ id: i.id })) }, i.type === 'login' ? fav({ url: i.origin, title: i.title }) : el('span', { className: 'ic', html: icon({ card: 'card', identity: 'user', note: 'note' }[i.type], 20) }), el('span', { className: 'two' }, el('span', { className: 't' }, names(i)), el('small', {}, i.hint || ''))),
      i.type === 'login' && act('open', 'Open the website', () => call('vaultSite', i.id)), act('dots', `More for ${names(i)}`, () => { const was = more.hidden; for (const m of box.querySelectorAll('.more')) m.hidden = true; more.hidden = !was; if (was) more.scrollIntoView({ block: 'nearest' }); })), more);
  };
  const find = el('input', { type: 'search', placeholder: 'Search all items', ariaLabel: 'Search all items', oninput: () => draw() });
  const draw = () => {
    const q = find.value.trim().toLowerCase(), all = v.items.filter((i) => (vaultType === 'all' || i.type === vaultType) && (!q || `${names(i)} ${i.hint} ${i.origin || ''}`.toLowerCase().includes(q)));
    all.sort((a, b) => (vaultSort === 'used' ? (b.used || b.at) - (a.used || a.at) : 0) || names(a).localeCompare(names(b)));
    const here = q ? [] : all.filter((i) => i.here), tips = q ? [] : [!v.master && ['lock', 'Set a master password', { view: 'safety' }], v.bad && ['shield', `${v.bad} ${v.bad === 1 ? 'password needs' : 'passwords need'} a look`, { view: 'health' }]].filter(Boolean);
    out.replaceChildren(...[tips.length > 0 && el('div', { className: 'tips' }, tips.map(([n, t, go]) => el('button', { onclick: () => page(go) }, el('span', { html: icon(n, 19) }), t))), here.length > 0 && el('h3', {}, 'For this website'), here.map((i) => item(i, true)),
      all.length > 0 && el('button', { className: 'sort', title: 'Change the order', onclick: () => { vaultSort = vaultSort === 'used' ? 'name' : 'used'; draw(); } }, vaultSort === 'used' ? 'Last used first' : 'By name', el('span', { html: icon('down', 13) })), all.map((i) => item(i)), !all.length && el('p', { className: 'none' }, q ? 'Nothing matches.' : 'Nothing saved here yet.')].flat().filter(Boolean));
  };
  draw();
  box.replaceChildren(el('div', { className: 'safe' }, el('div', { className: 'bar' }, el('h2', {}, 'Vault'), el('select', { ariaLabel: 'What to show', onchange: (e) => { vaultType = e.target.value; draw(); } }, Object.entries(TYPES).map(([k, t]) => el('option', { value: k, selected: k === vaultType }, t))), said), find, out,
    el('div', { className: 'foot' }, act('gear', 'Safety and backup', () => page({ view: 'safety' })), act('bolt', 'Password generator', () => page({ view: 'make' })), act('plus', 'Add a password', () => page({ type: 'login' })), v.master && act('lock', 'Lock now', () => call('vaultShut')), el('button', { className: 'btn main', onclick: () => page({}) }, 'Full page'))));
  find.focus();
}
function locked(open, then) {
  const secret = el('input', { type: 'password', placeholder: 'Master password', ariaLabel: 'Master password', autocomplete: 'off' }), said = el('p', { ariaLive: 'polite' }), go = el('button', { className: 'btn main' }, 'Unlock');
  box.replaceChildren(el('form', { className: 'pad unlock', onsubmit: async (e) => { e.preventDefault(); go.disabled = true; said.textContent = ''; const ok = await open(secret.value).catch(() => false); go.disabled = false; if (ok) then?.(); else { said.textContent = 'That is not the master password or the recovery code.'; secret.select(); } } }, el('h2', {}, 'Your passwords are locked'), el('div', { className: 'try' }, secret, go), said));
  secret.focus({ preventScroll: true });
}

// Saved sign-ins, cards and details for the field in front. The page cannot see any of it.
function passwords() {
  const { kind: k, items, locked: shut, fresh } = D.pw;
  if (shut) {
    locked((s) => call('pwUnlock', s));
    if (fresh) box.append(strong(fresh)); return;
  }
  box.replaceChildren(el('div', { className: 'sug pws' }, items.map((x) => el('button', { onclick: () => call('pwPick', { id: x.id }) }, x.type === 'login' ? fav({ url: x.url, title: x.title }) : el('span', { className: 'ic', html: icon(x.type === 'card' ? 'card' : 'user', 18) }), el('span', { className: 'two' }, el('span', { className: 't' }, x.title), el('small', {}, k === 'code' ? 'Fill the 6-digit code' : x.sub)))), fresh && strong(fresh), el('button', { className: 'low', onclick: () => call('pwOpen') }, 'Open Passwords')));
}
const strong = (pass) => el('button', { className: 'fresh', onclick: () => call('pwFresh', pass) }, el('span', { className: 'ic', html: icon('key', 18) }), el('span', { className: 'two' }, el('span', { className: 't' }, 'Use a strong password'), el('small', { className: 'mono' }, pass)));

// Measured without the scrollbar, which would make pictures narrower and lower and so keep itself.
const fit = () => { if (!kind || kind === 'ask') return; box.style.overflow = 'hidden'; const h = box.scrollHeight; box.style.overflow = ''; call('overlaySize', h + 3); };
new ResizeObserver(fit).observe(box); new MutationObserver(fit).observe(box, { childList: true, subtree: true });
const wait = (title) => box.replaceChildren(el('div', { className: 'pad' }, el('h2', {}, title), el('p', {}, 'One moment...')));
addEventListener('keydown', (e) => { if (e.key === 'Escape') { if (kind === 'ask') call('asked', false); else call('hideOverlay'); } });
vx.on(async (name, d) => {
  if (name === 'show') {
    const same = kind === d.kind; kind = d.kind; D = d; clearInterval(timer);
    if (d.settings) { applyLook(d.settings); document.body.className = d.settings.motion ? '' : 'still'; }
    document.body.classList.toggle('ask', kind === 'ask');
    if (kind === 'ask') ask();
    if (kind === 'suggest') suggest(d);
    if (kind === 'shield') { box.replaceChildren(); shield(); }
    if (kind === 'youtube') { wait('YouTube tools'); const st = await call('yt', { name: 'state' }); if (kind !== 'youtube') return; D.state = st; youtube(); }
    if (kind === 'extensions') extensions();
    if (kind === 'player') { wait('Player tools'); const st = await call('player', { name: 'state' }); if (kind !== 'player') return; D.state = st; player(); }
    if (kind === 'control') { box.replaceChildren(); control(d.metrics); timer = setInterval(control, 1500); }
    if (kind === 'tabs') { if (!same) box.replaceChildren(); tabs(); }
    if (kind === 'split') split();
    if (kind === 'menu') menu();
    if (kind === 'record') record();
    if (kind === 'pw') passwords();
    if (kind === 'account') { box.replaceChildren(); account(); }
    if (kind === 'vault') { box.replaceChildren(); vault(); }
    if (!same) { box.classList.remove('in'); void box.offsetWidth; box.classList.add('in'); }
    fit();
  }
  if (name === 'sel') box.querySelectorAll('.sug button').forEach((b, i) => { b.classList.toggle('on', i === d); });
  if (name === 'net' && kind === 'shield') { D.net = d; shield(); }
  if (name === 'account' && kind === 'account') account();
  if (name === 'hide') { kind = ''; clearInterval(timer); }
});
