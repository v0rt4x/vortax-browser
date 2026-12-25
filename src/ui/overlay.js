import { icon, el, fav, host, mb, letter, applyLook } from '/icons.js';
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
      s.adblock && D.host && !/^(newtab|settings|history|bookmarks|downloads|extensions|passwords|import)$/.test(D.host) && row(`Block ads on ${D.host.replace(/^www\./, '')}`, `${D.blocked} blocked on this page`, toggle(D.adblock, () => { D.adblock = !D.adblock; call('site'); })))));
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

async function control() {
  const m = await call('metrics'); if (kind !== 'control') return;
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
  q('hot').replaceChildren(...m.tabs.map((t) => el('div', {}, fav({ ...t, url: t.title }), el('span', { className: 't' }, t.title), el('em', {}, `${mb(t.ram)}  ${t.cpu}%`), el('button', { title: t.active ? 'Close tab' : 'Put to sleep', ariaLabel: t.active ? 'Close tab' : 'Put to sleep', html: icon(t.active ? 'stop' : 'moon', 15), onclick: () => call('kill', t.id).then(control) }))));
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

new ResizeObserver(() => { if (kind) call('overlaySize', box.offsetHeight); }).observe(box);
addEventListener('keydown', (e) => { if (e.key === 'Escape') { if (kind === 'ask') call('asked', false); else call('hideOverlay'); } });
vx.on(async (name, d) => {
  if (name === 'show') {
    const same = kind === d.kind; kind = d.kind; D = d; clearInterval(timer);
    if (d.settings) { applyLook(d.settings); document.body.className = d.settings.motion ? '' : 'still'; }
    document.body.classList.toggle('ask', kind === 'ask');
    if (kind === 'ask') ask();
    if (kind === 'suggest') suggest(d);
    if (kind === 'shield') { box.replaceChildren(); shield(); }
    if (kind === 'youtube') { D.state = await call('yt', { name: 'state' }); youtube(); }
    if (kind === 'extensions') extensions();
    if (kind === 'player') { box.replaceChildren(); D.state = await call('player', { name: 'state' }); player(); }
    if (kind === 'control') { box.replaceChildren(); await control(); timer = setInterval(control, 1500); }
    if (!same) { box.classList.remove('in'); void box.offsetWidth; box.classList.add('in'); }
    call('overlaySize', box.offsetHeight);
  }
  if (name === 'sel') box.querySelectorAll('.sug button').forEach((b, i) => { b.classList.toggle('on', i === d); });
  if (name === 'net' && kind === 'shield') { D.net = d; shield(); }
  if (name === 'hide') { kind = ''; clearInterval(timer); }
});
