// The Settings and Mods pages.
import { icon, APPS, el, logo } from '/icons.js';
import { play, own, styles, keyboards, EVENTS } from '/sound.js';
import { SCENES } from '/home.js';

const THEMES = { vortex: 'Vortex', violet: 'Violet', neon: 'Neon', rose: 'Rose', candy: 'Candy', crimson: 'Crimson', ember: 'Ember', sunset: 'Sunset', gold: 'Gold', toxic: 'Toxic', forest: 'Forest', abyss: 'Abyss', ice: 'Ice', mono: 'Mono' };
const HEX = /^#[0-9a-f]{6}$/i;
const LOOK = ['scheme', 'accent', 'accentColor', 'accentB', 'inkColor', 'wallpaper', 'soundPack', 'keyStyle', 'tweaks'];
// Ready-made mods. They only set choices that also exist in Settings, so any of them can be changed afterwards.
const MODS = [
  { name: 'Vortex', note: 'The look VORTAX comes with.', accent: 'vortex', wallpaper: 'vortex', soundPack: 'aurora', keyStyle: 'creamy' },
  { name: 'Synthwave', note: 'Pink sunset, electric pulse, clicky keys.', accent: 'neon', wallpaper: 'synth', soundPack: 'pulse', keyStyle: 'clicky' },
  { name: 'Deep space', note: 'Quiet stars and glass sounds.', accent: 'ice', wallpaper: 'stars', soundPack: 'aurora', keyStyle: 'glass' },
  { name: 'Redline', note: 'Carbon and crimson for long game nights.', accent: 'crimson', wallpaper: 'carbon', soundPack: 'pulse', keyStyle: 'clicky' },
  { name: 'Candy shop', note: 'Soft pink and blue with creamy keys.', accent: 'candy', wallpaper: 'candy', soundPack: 'aurora', keyStyle: 'creamy' },
  { name: 'Cabin', note: 'Forest green, wooden sounds.', accent: 'forest', wallpaper: 'forest', soundPack: 'wood', keyStyle: 'soft' },
  { name: 'Golden hour', note: 'Warm light, also on websites.', accent: 'gold', wallpaper: 'sunset', soundPack: 'wood', keyStyle: 'creamy', tweaks: ['warm'] },
  { name: 'Paper', note: 'Light, calm and quiet.', scheme: 'light', accent: 'mono', wallpaper: 'plain', soundPack: 'wood', keyStyle: 'soft', tweaks: ['calm'] },
].map((m) => ({ scheme: 'dark', accentColor: '', accentB: '', inkColor: '', tweaks: [], ...m }));

const colours = (m) => (m.accent === 'custom' && HEX.test(m.accentColor || '') ? { style: `--pa:${m.accentColor};--pb:${HEX.test(m.accentB || '') ? m.accentB : m.accentColor};--di:${HEX.test(m.inkColor || '') ? m.inkColor : '#0b0a14'};color-scheme:${m.scheme === 'light' ? 'light' : 'dark'}` } : { style: `color-scheme:${m.scheme === 'light' ? 'light' : 'dark'}` });
const mini = () => el('span', { className: 'mini' }, el('i'));
const box = (title, rows, extra) => { rows = rows.flat().filter(Boolean); return rows.length ? el('section', { className: 'box' }, el('h2', {}, title, extra), el('div', { className: 'rows' }, rows)) : null; };
const button = (text, onclick, cls = '') => el('button', { className: `btn ${cls}`, onclick }, text);
let find = '';

export async function settings(kit) {
  const { call, toast, look, row, frame } = kit, again = () => settings(kit);
  const d = await call('settings'), s = d.settings; look(s);
  const set = (p, redraw) => { Object.assign(s, p); look(s); return call('set', p).then(() => { if (redraw) setTimeout(again, 60); }); };
  const flip = (on, fn) => el('input', { type: 'checkbox', role: 'switch', className: 'switch', checked: on, onchange: (e) => fn(e.target.checked) });
  const sw = (k, t, n, redraw) => row(t, n, flip(s[k], (v) => set({ [k]: v }, redraw)));
  const list = (value, opts, fn) => el('select', { onchange: (e) => fn(opts.find(([v]) => String(v) === e.target.value)[0]) }, opts.map(([v, l]) => el('option', { value: v, selected: v === value }, l)));
  const pick = (k, t, n, opts, redraw) => row(t, n, list(s[k], opts, (v) => set({ [k]: v }, redraw)));
  const line = (t, n, ...kids) => el('div', { className: 'row' }, el('div', {}, t, n && el('small', {}, n)), ...kids);
  const video = (k, t, n) => row(t, n, flip(s.yt[k], (v) => { s.yt[k] = v; call('set', { yt: { [k]: v } }); }));
  const range = (k, t, n, min, max, step, text) => { const v = el('b', {}, text(s[k])); return row(t, n, el('span', { className: 'acts', style: 'align-items:center;gap:12px' }, v, el('input', { type: 'range', min, max, step, value: s[k], ariaLabel: t, style: 'width:200px', oninput: (e) => { v.textContent = text(+e.target.value); }, onchange: (e) => set({ [k]: +e.target.value }) }))); };
  const mb = (n) => (n ? (n >= 1024 ? `${(n / 1024).toFixed(1)} GB` : `${n} MB`) : 'No limit');

  const colour = (k, t, n, now) => line(t, n, el('input', { type: 'text', spellcheck: false, maxLength: 7, value: now, ariaLabel: `${t}, code`, style: 'width:100px', onchange: (e) => { const v = e.target.value.trim(); if (!HEX.test(v)) return toast('Write it like #8b7bff'); paint(k, v); } }), el('input', { type: 'color', className: 'col', value: now, ariaLabel: t, onchange: (e) => paint(k, e.target.value) }));
  const paint = (k, v) => set({ accent: 'custom', accentColor: main, accentB: second, inkColor: deep, [k]: v }, true);
  const css = getComputedStyle(document.documentElement), read = (v, or) => { const x = css.getPropertyValue(v).trim(); return HEX.test(x) ? x : or; };
  const main = read('--pa', '#8b7bff'), second = read('--pb', '#5fd6ea'), deep = read('--di', '#0b0a14');

  const proxy = el('input', { type: 'text', value: s.proxy, placeholder: 'socks5://127.0.0.1:1080', ariaLabel: 'Proxy address', style: 'width:250px' });
  const address = el('input', { type: 'text', value: s.engineUrl, placeholder: 'https://example.com/search?q=%s', ariaLabel: 'Search address', style: 'width:290px' });
  const site = el('input', { type: 'text', placeholder: 'example.com, or * for every website', ariaLabel: 'Website', style: 'width:290px' }), code = el('textarea', { placeholder: 'header { display: none !important }', spellcheck: false, ariaLabel: 'CSS' });
  const clear = { history: true, cookies: true, cache: true };
  const HOUR = 36e5, SPANS = [[HOUR, 'Last hour'], [4 * HOUR, 'Last 4 hours'], [24 * HOUR, 'Last 24 hours'], [7 * 24 * HOUR, 'Last 7 days'], [28 * 24 * HOUR, 'Last 4 weeks'], [0, 'All time'], ['dates', 'Choose dates...']];
  const clearing = () => {
    let span = HOUR; const go = button('Clear now', erase, 'bad'), calm = () => { go.sure = false; go.textContent = 'Clear now'; };
    const local = (t) => new Date(t - new Date(t).getTimezoneOffset() * 6e4).toISOString().slice(0, 16), when = (t, name) => el('input', { type: 'datetime-local', value: local(t), max: local(Date.now() + 24 * HOUR), ariaLabel: name, oninput: calm });
    const from = when(Date.now() - 24 * HOUR, 'From'), to = when(Date.now(), 'To'), dates = line('From and to', null, el('span', { className: 'acts' }, from, to)); dates.hidden = true;
    const note = el('small', {}), tell = () => { note.textContent = span === 0 ? 'Signs you out everywhere.' : 'Cookies and sign-ins made in that time go. Files and stored data go for the sites you opened then, so some of them may ask you to sign in again.'; }; tell();
    async function erase() {
      const chosen = span === 'dates' ? { since: Date.parse(from.value), until: Date.parse(to.value) + 59999 } : { since: span && Date.now() - span };
      if (span === 'dates' && !(chosen.since < chosen.until)) return toast('Choose a start that is before the end.');
      if (!Object.values(clear).some(Boolean)) return toast('Choose what to clear first.');
      if (!go.sure) { go.sure = true; go.textContent = 'Click again to erase'; return; }
      go.disabled = true; try { await call('clear', { ...clear, ...chosen }); toast(`Cleared: ${span === 'dates' ? 'the dates you chose' : SPANS.find(([v]) => v === span)[1].toLowerCase()}`); } catch { toast('That did not work. Try again.'); } go.disabled = false; calm();
    }
    return [line('Time', null, list(span, SPANS, (v) => { span = v; dates.hidden = v !== 'dates'; tell(); calm(); })), dates,
      el('div', { className: 'chips' }, [['history', 'History'], ['cookies', 'Cookies and sign-ins'], ['cache', 'Cached files'], ['downloads', 'Download list']].map(([k, t]) => el('button', { className: clear[k] ? 'on' : '', ariaPressed: String(!!clear[k]), onclick: (e) => { clear[k] = !clear[k]; e.target.className = clear[k] ? 'on' : ''; e.target.ariaPressed = String(clear[k]); calm(); } }, t))), el('div', { className: 'row' }, note, go)];
  };

  const loud = async (n) => { const x = { ...s, sounds: true, soundVolume: s.soundVolume || 50 }; play(n, x); };
  const choose = async (n) => {
    const r = await call('ownSound', { name: n }); if (!r) return; if (r.error) return toast(r.error);
    try { await own(n, { ownSounds: r }); s.ownSounds = r; loud(n); toast('Sound set'); } catch { await call('ownSound', { name: n, clear: true }); toast('VORTAX cannot play that file. Try an MP3 or WAV with sound in it.'); }
    again();
  };

  const parts = {
    look: ['brush', 'Appearance', () => [
      box('Theme', [
        el('div', { className: 'themes' }, Object.entries(THEMES).map(([k, t]) => el('button', { 'data-accent': k, className: s.accent === k ? 'on' : '', onclick: () => set({ accent: k }, true) }, mini(), t))),
        el('div', { className: 'seg', role: 'group', ariaLabel: 'Light or dark' }, [['light', 'Light'], ['auto', 'Same as Windows'], ['dark', 'Dark']].map(([k, t]) => el('button', { className: s.scheme === k ? 'on' : '', onclick: () => set({ scheme: k }, true) }, t)))],
      button('Surprise me', () => { const l = Object.keys(THEMES).filter((k) => k !== s.accent); set({ accent: l[Math.floor(Math.random() * l.length)] }, true); })),
      box('My own colours', [colour('accentColor', 'Main colour', 'Buttons, switches and the active tab', main), colour('accentB', 'Second colour', 'Used beside the main one', second), colour('inkColor', 'Window colour', 'The darkest colour, used in the dark look', deep)]),
      box('New tab background', [el('div', { className: 'themes' }, Object.entries(SCENES).map(([k, t]) => el('button', { className: s.wallpaper === k ? 'on' : '', style: `--scene:${HEX.test(s.home.color) ? s.home.color : '#1d2a4a'}`, onclick: async () => { if (k === 'custom') { if (await call('wallpaper')) again(); } else set({ wallpaper: k }, true); } }, el('i', { className: `sc sc-${k}` }), t))), line('Clock, weather, news and sites', 'Press Customise on a new tab.', button('Open a new tab', () => call('new')))]),
      box('Window', [sw('showBookmarks', 'Bookmarks bar'), sw('motion', 'Animations'), sw('intro', 'Opening animation', 'Plays when VORTAX starts. Click to skip it.'), sw('gestures', 'Mouse gestures', 'Hold the right button and drag: left goes back, right goes forward, down opens a tab, up reloads.')])]],
    sound: ['sound', 'Sounds', () => [
      box('Sounds', [sw('sounds', 'Interface sounds', 'Opening, closing and switching tabs, finished downloads and more.', true),
        s.sounds && row('Volume', null, el('input', { type: 'range', min: 5, max: 100, step: 5, value: s.soundVolume, style: 'width:220px', onchange: (e) => { set({ soundVolume: +e.target.value }); play('open', s); } })),
        s.sounds && pick('keySounds', 'Typing sounds', null, [['all', 'Everywhere I type'], ['bar', 'Address bar only'], ['off', 'Off']]),
        s.sounds && line('Style', 'Click one to hear it', el('div', { className: 'chips' }, Object.entries(styles).map(([k, t]) => el('button', { className: s.soundPack === k ? 'on' : '', onclick: () => { set({ soundPack: k }, true); ['open', 'select', 'close', 'done'].forEach((n, i) => setTimeout(() => play(n, s), i * 480)); } }, t)))),
        s.sounds && line('Keyboard', 'Click one to hear it', el('div', { className: 'chips' }, Object.entries(keyboards).map(([k, t]) => el('button', { className: s.keyStyle === k ? 'on' : '', onclick: () => { set({ keyStyle: k }, true); ['key', 'key', 'key', 'space', 'key', 'key', 'back', 'key', 'enter'].forEach((n, i) => setTimeout(() => play(n, s), i * 125 + Math.random() * 30)); } }, t))))]),
      s.sounds && box('Use my own sounds', Object.entries(EVENTS).map(([n, t]) => { const mine = s.ownSounds[n]; return line(t, mine ? mine.file : n === 'key' ? 'Short sounds work best. Yours is used for every key you do not set below.' : s.ownSounds.key && ['space', 'enter', 'back'].includes(n) ? 'Uses your typing sound' : null, el('span', { className: 'acts' }, el('button', { className: 'ib', title: 'Play', ariaLabel: `Play: ${t}`, html: icon('go', 16), onclick: () => loud(n) }), mine && el('button', { className: 'ib', title: 'Back to the built-in sound', ariaLabel: `Remove my sound: ${t}`, html: icon('trash', 16), onclick: async () => { await call('ownSound', { name: n, clear: true }); again(); } }), button(mine ? 'Change' : 'Upload', () => choose(n)))); }))]],
    speed: ['bolt', 'Speed', () => [
      box('Fast browsing', [
        sw('fastLinks', 'Get links ready before I click', `Resting on a link opens the line to that site early, so it can see that you were about to visit.${s.mode === 'direct' ? '' : ' Works only in Fast mode, so it is resting now.'}`),
        pick('sleepMinutes', 'Put unused tabs to sleep', 'A sleeping tab opens again when you click it.', [[0, 'Never'], [10, 'After 10 minutes'], [30, 'After 30 minutes'], [120, 'After 2 hours']]),
        line('Ad blocker', s.adblock ? 'On. Pages load less.' : 'Off. Pages load slower.', button('Open', () => open('ads')))]),
      box('Limits', [range('ramLimit', 'Memory', 'Tabs you do not use go to sleep when VORTAX passes it.', 0, 16384, 256, mb), range('netLimit', 'Internet speed', 'Leaves room for games and calls.', 0, 200, 5, (v) => (v ? `${v} Mbit/s` : 'No limit')), sw('gameMode', 'Game mode', 'Sleeps background tabs and gives your game priority.')])]],
    video: ['play', 'Video', () => [
      box('Every YouTube video', [row('Quality', 'Used up to the best the video offers', list(s.yt.quality, [['auto', 'Automatic'], ['highres', 'Highest'], ['hd2160', '4K'], ['hd1440', '1440p'], ['hd1080', '1080p'], ['hd720', '720p'], ['large', '480p'], ['small', '240p']], (v) => { s.yt.quality = v; call('set', { yt: { quality: v } }); })),
        video('ambient', 'Ambient light', 'The video lights up the page around it.'), video('sponsor', 'Skip sponsors and intros'), video('autoPip', 'Keep watching in other tabs', 'The video pops out when you switch tab.'), video('stillWatching', 'Never ask "still watching?"'), video('theater', 'Always wide player'), video('endCards', 'Hide cards at the end')]),
      box('Sound', [video('stable', 'Stable volume', 'Evens out loud and quiet parts.'), video('voice', 'Voice boost', 'Lifts speech above music and noise.')]),
      box('YouTube pages', [video('dark', 'Always dark'), video('shorts', 'Hide Shorts'), video('focus', 'Focus mode', 'Hides suggestions and comments beside the video.'), video('dislikes', 'Show dislikes'), line('More', 'Speed, equaliser, light looks and tools for other players are in the play button beside the address bar.')])]],
    panels: ['split', 'Side panels', () => [box('Apps in the side bar', [el('div', { className: 'chips' }, d.panels.map((p) => el('button', { className: s.panels.includes(p) ? 'on' : '', onclick: () => set({ panels: s.panels.includes(p) ? s.panels.filter((x) => x !== p) : [...s.panels, p] }, true) }, logo(p, 16), APPS[p]?.[0] || p)))])]],
    search: ['search', 'Search and start', () => [
      box('Search engine', [el('div', { className: 'chips' }, [...d.engines, { id: 'own', name: 'My own' }].map((e) => el('button', { className: s.engine === e.id ? 'on' : '', onclick: () => set({ engine: e.id }, true) }, e.name))),
        s.engine === 'own' && line('Search address', 'Put %s where the words go. Until it is saved, Google is used.', address, button('Save', async () => { if (!await call('validEngine', address.value.trim())) return toast('Write it like https://example.com/search?q=%s'); set({ engineUrl: address.value.trim() }); toast('Search engine saved'); }, 'main')),
        s.engine === 'google' && s.mode === 'tor' && line('Good to know', 'Google often asks to prove you are human, or refuses, while your IP is hidden. The others mind less.')]),
      box('Start', [pick('startup', 'When VORTAX opens', null, [['restore', 'Bring back my tabs'], ['new', 'Open a new tab']]), line('Default browser', 'Windows opens its own settings, where you choose VORTAX.', button('Open Windows settings', () => call('defaultBrowser')))])]],
    hide: ['mask', 'Hide my IP', () => [box('Connection', [
      pick('mode', 'How VORTAX connects', { tor: 'All traffic goes through the VORTAX hidden network. If it drops, everything stops instead of leaking.', proxy: 'All traffic goes through the proxy or VPN address below.', direct: 'Fastest. Sites see your real IP address.' }[s.mode], [['tor', 'Hidden'], ['proxy', 'My own proxy'], ['direct', 'Fast, not hidden']], true),
      s.mode === 'proxy' && line('Proxy address', 'http, https, socks4 or socks5', proxy, button('Save', async () => { if (proxy.value && !await call('validProxy', proxy.value)) return toast('Write it like socks5://host:1080'); set({ proxy: proxy.value.trim() }); toast('Proxy saved'); }, 'main')),
      s.mode === 'tor' && pick('bridges', 'Get past blocking', 'Use this only if the hidden network cannot connect where you are.', [['none', 'Automatic'], ['obfs4', 'Disguised route 1'], ['snowflake', 'Disguised route 2']]),
      s.mode !== 'direct' && pick('youtube', 'YouTube', 'Fast mode shows your real IP to YouTube and Google video servers only.', [['ask', 'Ask me'], ['direct', 'Fast'], ['hidden', 'Hidden']]),
      sw('hideTimezone', 'Match time zone and language to my IP', `Pages currently see ${d.net.zone || 'your real time zone'}.`),
      s.mode === 'direct' && sw('directCalls', 'Allow direct voice and video calls', 'Turn this on if calls do not connect. Sites can then see more of your network address.')])]],
    ads: ['shield', 'Ad blocker', () => [box('Ad blocker', [
      sw('adblock', 'Block ads and trackers', 'Also hides the blocker from sites that look for one.'), sw('cookieBanners', 'Remove cookie banners and pop-over nags'), sw('popups', 'Block pop-up windows'), sw('stripTracking', 'Remove tracking codes from links'),
      line('Filter lists', d.filters ? `Updated ${new Date(d.filters).toLocaleString()}` : 'Using the lists that came with VORTAX. They update by themselves every day.', button('Update now', async (e) => { e.target.disabled = true; e.target.textContent = 'Updating...'; const r = await call('updateFilters'); toast(r.error ? `Could not update: ${r.error}` : 'Filter lists are up to date'); again(); })),
      s.adblockOff.length > 0 && line('Ads allowed on', null, el('div', { className: 'chips' }, s.adblockOff.map((h) => el('button', { className: 'on', title: 'Block ads here again', onclick: () => set({ adblockOff: s.adblockOff.filter((x) => x !== h) }, true) }, `${h}  ×`))))])]],
    privacy: ['lock', 'Privacy', () => [
      box('Privacy', [sw('httpsFirst', 'Always use encrypted connections', 'Warns before opening a site that has no encryption.'), sw('forgetOnExit', 'Forget everything when I close VORTAX', 'Erases history, cookies and tabs. You will be signed out each time.'), line('Passwords', 'Saved on this PC, and in your VORTAX account when you are signed in.', button('Open', () => { location.href = 'vortax://passwords/'; }))]),
      box('Clear browsing data', clearing()),
      box('Site permissions', d.permissions.map((p) => line(p.origin, `${p.name}: ${p.allow ? 'allowed' : 'blocked'}`, button('Forget', () => call('forgetPermission', p).then(again)))))]],
    sites: ['globe', 'Websites', () => [
      box('Reading', [pick('pageZoom', 'Page zoom', 'Used on every website you have not zoomed yourself.', [0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2].map((v) => [v, `${Math.round(v * 100)}%`])), pick('fontSize', 'Text size', 'For websites that leave the size to you.', [[14, 'Small'], [16, 'Normal'], [18, 'Large'], [22, 'Very large']]), pick('minFont', 'Smallest text allowed', null, [[0, 'Off'], [10, '10'], [12, '12'], [14, '14'], [16, '16']]), pick('fontFamily', 'Font', 'For websites that leave the font to you.', [['', 'Automatic'], ...['Segoe UI', 'Bahnschrift', 'Verdana', 'Georgia', 'Calibri', 'Arial', 'Times New Roman', 'Comic Sans MS'].map((f) => [f, f])]), line('Good to know', 'Text size and font change in tabs you open from now on.')]),
      box('Dark websites', [sw('forceDark', 'Dark mode on every website', 'Needs a restart.', true)]),
      box('Page tweaks', d.tweaks.map((t) => row(t.name, t.note, flip(s.tweaks.includes(t.id), (v) => set({ tweaks: v ? [...s.tweaks, t.id] : s.tweaks.filter((x) => x !== t.id) }))))),
      box('My own page styles', [s.siteCss.map((x, i) => line(x.site === '*' ? 'Every website' : x.site, x.css.replace(/\s+/g, ' ').slice(0, 90), flip(x.on, (v) => set({ siteCss: s.siteCss.map((y, n) => (n === i ? { ...y, on: v } : y)) })), el('button', { className: 'ib', title: 'Remove', ariaLabel: 'Remove', html: icon('trash', 16), onclick: () => set({ siteCss: s.siteCss.filter((_, n) => n !== i) }, true) }))),
        el('div', { className: 'row', style: 'display:grid;gap:10px' }, el('div', {}, 'Add a style', el('small', {}, 'CSS that changes how a website looks. Only paste CSS you trust.')), site, code, el('div', {}, button('Add', () => { const h = site.value.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').split('/')[0]; if (h !== '*' && !/^[^\s.]+(\.[^\s.]+)+$/.test(h)) return toast('Write a website like example.com, or *'); if (!code.value.trim()) return toast('Write some CSS first'); set({ siteCss: [...s.siteCss, { site: h, css: code.value.slice(0, 50000), on: true }] }, true); }, 'main')))])]],
    downloads: ['down', 'Downloads', () => [box('Downloads', [sw('askDownload', 'Ask where to save each download'), line('Files you downloaded', null, button('Open the list', () => { location.href = 'vortax://downloads/'; }))])]],
    about: ['info', 'Updates and reset', () => [el('div', { id: 'upd' }),
      box('Reset', [line('Put all settings back', 'Bookmarks, history, passwords and saved mods stay.', button('Reset settings', async () => { if (await call('resetSettings')) { toast('Settings are back to the start'); again(); } }, 'bad'))]),
      el('p', {}, `VORTAX ${d.version}. Open-source notices are in the licenses folder where VORTAX is installed.`)]],
  };
  const open = (k) => { find = ''; history.replaceState(null, '', `#${k}`); scrollTo(0, 0); again(); };
  const now = parts[location.hash.slice(1)] ? location.hash.slice(1) : 'look', body = el('div');
  const side = el('nav', { className: 'side', ariaLabel: 'Settings' }, Object.entries(parts).flatMap(([k, [i, t]]) => [['search', 'about'].includes(k) && el('hr'), el('button', { className: k === now && !find ? 'on' : '', html: icon(i), onclick: () => open(k) }, t)]));
  const draw = () => {
    const words = find.toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) body.replaceChildren(...parts[now][2]().filter(Boolean));
    else {
      // the group name counts too, so "theme" or "sounds" finds the whole group
      const hits = Object.values(parts).flatMap(([, t, make]) => make().filter((n) => n?.className === 'box').filter((b) => { const head = `${t} ${b.firstChild.textContent}`.toLowerCase(), rows = [...b.lastChild.children]; for (const r of rows) if (!words.every((w) => (head + r.textContent.toLowerCase()).includes(w))) r.remove(); return b.lastChild.children.length; }));
      body.replaceChildren(...(hits.length ? hits : [el('p', { className: 'empty' }, 'Nothing matches that search.')]));
    }
    drawUpdate(kit);
  };
  const old = scrollY, typing = document.activeElement?.type === 'search';
  const seek = kit.search('Search settings', (v) => { find = v; draw(); }); seek.value = find;
  frame('Settings', d.restart && el('div', { className: 'result' }, el('b', {}, 'Restart VORTAX to finish a change. '), button('Restart now', () => call('restart'), 'main')), el('div', { className: 'set' }, side, el('div', {}, seek, body)));
  draw(); scrollTo(0, old); if (typing) seek.focus();
}

export async function modsPage(kit) {
  const { call, toast, look, frame } = kit, again = () => modsPage(kit);
  const { settings: s, tweaks } = await call('settings'); look(s);
  const name = el('input', { type: 'text', placeholder: 'Name', maxLength: 40, ariaLabel: 'Name of the mod', style: 'width:220px' });
  const same = (m) => LOOK.every((k) => m[k] === undefined || JSON.stringify(m[k]) === JSON.stringify(s[k])) && (m.color === undefined || m.color === s.home.color);
  const use = async ({ name: n, note, color, ...m }) => { await call('set', { ...m, ...(color && { home: { color } }) }); toast(`${n} is on`); if (s.sounds) ['open', 'select', 'done'].forEach((x, i) => setTimeout(() => play(x, { ...s, ...m }), i * 420)); again(); };
  const says = (m) => [THEME(m), SCENES[m.wallpaper], styles[m.soundPack], ...(m.tweaks || []).map((k) => tweaks.find((t) => t.id === k)?.name)].filter(Boolean).join(', ');
  const card = (m, i) => el('article', { className: `mod${same(m) ? ' on' : ''}`, 'data-accent': m.accent, ...colours(m) }, el('i', { className: `sc sc-${m.wallpaper || 'plain'}`, style: `display:block;--scene:${m.color || '#1d2a4a'}` }, mini()), el('div', {}, el('b', {}, m.name), el('small', {}, m.note || says(m)), el('span', { className: 'acts' }, button(same(m) ? 'On' : 'Use', () => use(m), 'main'), i != null && el('button', { className: 'ib', title: 'Save to a file', ariaLabel: `Save ${m.name} to a file`, html: icon('up', 16), onclick: async () => { if (await call('modSave', m)) toast('Saved. Send the file to anyone who has VORTAX.'); } }), i != null && el('button', { className: 'ib', title: 'Remove', ariaLabel: `Remove ${m.name}`, html: icon('trash', 16), onclick: async () => { await call('set', { mods: s.mods.filter((_, n) => n !== i) }); again(); } }))));
  const save = async () => {
    if (!name.value.trim()) { name.focus(); return toast('Give it a name first'); }
    const m = { name: name.value.trim(), ...Object.fromEntries(LOOK.map((k) => [k, s[k]])), ...(s.wallpaper === 'color' && { color: s.home.color }) }; if (m.wallpaper === 'custom') delete m.wallpaper;
    await call('set', { mods: [...s.mods, m] }); toast('Mod saved'); again();
  };
  frame('Mods', el('p', {}, 'A mod changes colours, background and sounds in one click. Mods run no code in your pages, so browsing stays as fast.'),
    el('section', { className: 'box' }, el('h2', {}, 'Ready to use'), el('div', { className: 'mods' }, MODS.map((m) => card(m)))),
    s.mods.length > 0 && el('section', { className: 'box' }, el('h2', {}, 'Mine'), el('div', { className: 'mods' }, s.mods.map(card))),
    box('Make your own', [
      el('div', { className: 'row' }, el('div', {}, 'Save how VORTAX looks and sounds now', el('small', {}, 'Your own picture and your own sound files stay on this computer and are not part of a mod.')), name, button('Save as a mod', save, 'main')),
      el('div', { className: 'row' }, el('div', {}, 'Change the look first'), el('span', { className: 'acts' }, button('Colours', () => { location.href = 'vortax://settings/#look'; }), button('Sounds', () => { location.href = 'vortax://settings/#sound'; }), button('Page tweaks', () => { location.href = 'vortax://settings/#sites'; }))),
      el('div', { className: 'row' }, el('div', {}, 'Add a mod from a file', el('small', {}, 'Files end in .vortaxmod')), button('Choose a file', async () => { const m = await call('modOpen'); if (!m) return; if (m.error) return toast(m.error); await call('set', { mods: [...s.mods, m] }); toast(`${m.name} added`); again(); }))]));
}
const THEME = (m) => (m.accent === 'custom' ? 'Own colours' : THEMES[m.accent]);

export async function drawUpdate({ call }, u) {
  const at = document.getElementById('upd'); if (!at) return;
  u = u === undefined ? await call('update') : u; if (!u) return;
  const text = { none: 'VORTAX checks by itself every few hours.', checking: 'Checking...', latest: 'You have the newest version.', loading: `Downloading version ${u.version}, ${u.percent}%`, ready: `Version ${u.version} is ready to install.`, error: `Could not check: ${u.text}` }[u.state];
  at.replaceChildren(box('Updates', [el('div', { className: 'row' }, el('div', {}, 'New versions', el('small', {}, text)), el('button', { className: `btn${u.state === 'ready' ? ' main' : ''}`, disabled: /checking|loading/.test(u.state), onclick: () => call('update', u.state === 'ready' ? 'restart' : 'check') }, u.state === 'ready' ? 'Restart and update' : 'Check now'))]));
}
