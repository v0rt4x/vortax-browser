import { icon, APPS, el, fav, host, letter, logo, applyLook } from '/icons.js';
import { play, styles, keyboards } from '/sound.js';
const { vx } = window, app = document.getElementById('app'), page = location.hostname;
const call = (c, a) => vx.call(c, a);
const toast = (t) => { const n = document.getElementById('toast'); n.textContent = t; n.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => n.classList.remove('on'), 3200); };
const look = (s) => { applyLook(s); document.body.classList.toggle('still', !s.motion); };
const ib = (i, label, fn) => el('button', { className: 'ib', title: label, ariaLabel: label, html: icon(i, 16), onclick: fn });
const NAV = [['settings', 'gear', 'Settings'], ['history', 'clock', 'History'], ['bookmarks', 'star', 'Bookmarks'], ['downloads', 'down', 'Downloads'], ['extensions', 'puzzle', 'Extensions'], ['passwords', 'key', 'Passwords'], ['import', 'inbox', 'Import']];
const frame = (title, ...kids) => { document.title = title; const main = el('main', {}, el('h1', {}, title), ...kids); app.replaceChildren(el('div', { className: 'wrap' }, el('nav', { className: 'nav' }, NAV.map(([p, i, t]) => el('button', { className: p === page ? 'on' : '', html: icon(i), onclick: () => { location.href = `vortax://${p}/`; } }, t))), main)); return main; };
const row = (t, note, c) => el('label', { className: 'row' }, el('div', {}, t, note ? el('small', {}, note) : null), c);
const go = (url) => (e) => call('open', { url, newTab: e.ctrlKey || e.button === 1 });
const search = (ph, fn) => { let t; return el('input', { type: 'search', placeholder: ph, ariaLabel: ph, oninput: (e) => { clearTimeout(t); t = setTimeout(() => fn(e.target.value), 120); } }); };

const views = {
  async newtab() {
    document.title = 'New tab';
    const h = await call('home'); look(h.settings);
    const clock = el('div', { className: 'clock' }); const tick = () => { const d = new Date(); clock.textContent = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; }; tick(); setInterval(tick, 1000);
    const input = el('input', { ariaLabel: 'Search', placeholder: h.priv ? 'Search privately' : 'Search without being followed', autocomplete: 'off', spellcheck: false });
    const dial = (d) => el('button', { className: 'dial', title: d.url, onclick: go(d.url), onauxclick: go(d.url) }, fav(d), el('span', {}, d.title));
    const add = () => {
      const u = el('input', { type: 'text', placeholder: 'example.com', required: true, ariaLabel: 'Address' }), t = el('input', { type: 'text', placeholder: 'Name (optional)', ariaLabel: 'Name' });
      const dlg = el('dialog', {}, el('form', { onsubmit: async (e) => { e.preventDefault(); if (await call('addDial', { url: u.value, title: t.value })) { dlg.close(); views.newtab(); } else toast('That is not a web address.'); } }, el('h2', {}, 'Add a shortcut'), u, t, el('div', { className: 'r' }, el('button', { type: 'button', className: 'btn', onclick: () => dlg.close() }, 'Cancel'), el('button', { className: 'btn main' }, 'Add'))));
      dlg.onclose = () => dlg.remove(); document.body.append(dlg); dlg.showModal();
    };
    const n = el('span', {}, el('b', {}, h.blocked.toLocaleString('en')), ' ads and trackers blocked');
    app.replaceChildren(el('div', { className: 'home' }, clock,
      el('form', { className: 'seek', onsubmit: (e) => { e.preventDefault(); if (input.value.trim()) call('search', input.value); } }, el('span', { html: icon('search', 20), style: 'display:grid;color:var(--a)' }), input),
      !h.welcomed && !h.priv && el('div', { className: 'hello' }, el('div', {}, el('b', {}, 'Bring everything from your old browser'), el('p', {}, 'Bookmarks, speed dials, history, open tabs, extensions and passwords. Your old browser stays as it is.')), el('button', { className: 'btn main', onclick: () => { call('welcomed'); location.href = 'vortax://import/'; } }, 'Import'), ib('stop', 'Dismiss', () => { call('welcomed'); document.querySelector('.hello').remove(); })),
      !h.priv && el('div', { className: 'dials' }, [...h.dials, ...h.top].map(dial), el('button', { className: 'dial', onclick: add }, el('span', { className: 'plus', html: icon('plus', 20) }), el('span', {}, 'Add'))),
      el('div', { className: 'foot' }, h.priv ? 'Private window: nothing here is saved when you close it.' : n)));
    document.body.classList.toggle('wall', h.settings.wallpaper === 'custom');
    if (h.settings.wallpaper === 'vortex') sky(h.settings.motion);
  },

  async settings() {
    const d = await call('settings'), s = d.settings; look(s);
    const set = (p, again) => { Object.assign(s, p); look(s); call('set', p).then(() => again && setTimeout(views.settings, 60)); };
    const sw = (k, t, n, again) => row(t, n, el('input', { type: 'checkbox', role: 'switch', className: 'switch', checked: s[k], onchange: (e) => set({ [k]: e.target.checked }, again) }));
    const pick = (k, t, n, opts, num) => row(t, n, el('select', { onchange: (e) => set({ [k]: num ? +e.target.value : e.target.value }, k === 'mode') }, opts.map(([v, l]) => el('option', { value: v, selected: v === s[k] }, l))));
    const proxy = el('input', { type: 'text', value: s.proxy, placeholder: 'socks5://127.0.0.1:1080', ariaLabel: 'Proxy address', style: 'width:270px' });
    const COL = { vortex: ['#8b7bff', '#5fd6ea', 'Vortex'], ember: ['#ff8a4c', '#ffd166', 'Ember'], toxic: ['#7fe05a', '#e4f76b', 'Toxic'], ice: ['#58b7ff', '#b8f1ff', 'Ice'], rose: ['#ff6f9f', '#ffb3a7', 'Rose'], mono: ['#dcdce4', '#8e8e9c', 'Mono'] };
    const clear = { history: true, cookies: true, cache: true };
    const old = scrollY;
    frame('Settings',
      d.restart && el('div', { className: 'result' }, el('b', {}, 'Restart VORTAX to finish a change. '), el('button', { className: 'btn main', onclick: () => call('restart') }, 'Restart now')),
      el('h2', { style: 'margin-top:0' }, 'Hide my IP'),
      pick('mode', 'Connection', { tor: 'All traffic goes through the VORTAX hidden network. If it drops, everything stops instead of leaking.', proxy: 'All traffic goes through the proxy or VPN address below.', direct: 'Fastest. Sites see your real IP address.' }[s.mode], [['tor', 'Hidden'], ['proxy', 'My own proxy'], ['direct', 'Fast, not hidden']]),
      s.mode === 'proxy' && el('div', { className: 'row' }, el('div', {}, 'Proxy address', el('small', {}, 'http, https, socks4 or socks5. Example: socks5://host:1080')), proxy, el('button', { className: 'btn main', onclick: async () => { if (proxy.value && !await call('validProxy', proxy.value)) return toast('Write it like socks5://host:1080'); set({ proxy: proxy.value.trim() }); toast('Proxy saved'); } }, 'Save')),
      s.mode === 'tor' && pick('bridges', 'Get past blocking', 'Use this only if the hidden network cannot connect where you are.', [['none', 'Automatic'], ['obfs4', 'Disguised route 1'], ['snowflake', 'Disguised route 2']]),
      s.mode !== 'direct' && pick('youtube', 'YouTube', 'Fast mode shows your real IP to YouTube and Google video servers only.', [['ask', 'Ask me'], ['direct', 'Fast'], ['hidden', 'Hidden']]),
      sw('hideTimezone', 'Match time zone and language to my IP', `Pages currently see ${d.net.zone || 'your real time zone'}.`),
      s.mode === 'direct' && sw('directCalls', 'Allow direct voice and video calls', 'Turn this on if calls do not connect. Sites can then see more of your network address.'),
      sw('httpsFirst', 'Always use encrypted connections', 'Warns before opening a site that has no encryption.'),
      sw('forgetOnExit', 'Forget everything when I close VORTAX', 'Erases history, cookies and tabs. You will be signed out each time.'),
      el('h2', {}, 'Ad blocker'),
      sw('adblock', 'Block ads and trackers', 'Also hides the blocker from sites that look for one.'),
      sw('cookieBanners', 'Remove cookie banners and pop-over nags'), sw('popups', 'Block pop-up windows'), sw('stripTracking', 'Remove tracking codes from links'),
      el('div', { className: 'row' }, el('div', {}, 'Filter lists', el('small', {}, d.filters ? `Updated ${new Date(d.filters).toLocaleString()}` : 'Using the lists that came with VORTAX. They update by themselves every day.')), el('button', { className: 'btn', onclick: async (e) => { e.target.disabled = true; e.target.textContent = 'Updating...'; const r = await call('updateFilters'); toast(r.error ? `Could not update: ${r.error}` : 'Filter lists are up to date'); views.settings(); } }, 'Update now')),
      s.adblockOff.length > 0 && el('div', { className: 'row' }, el('div', {}, 'Ads allowed on'), el('div', { className: 'chips' }, s.adblockOff.map((h) => el('button', { className: 'on', title: 'Block ads here again', onclick: () => set({ adblockOff: s.adblockOff.filter((x) => x !== h) }, true) }, `${h}  ×`)))),
      el('h2', {}, 'Look'),
      el('div', { className: 'row' }, el('div', {}, 'Colour'), el('div', { className: 'sw' },
        Object.entries(COL).map(([k, [p, q, t]]) => el('button', { className: s.accent === k ? 'on' : '', style: `--p:${p};--q:${q}`, title: t, ariaLabel: t, onclick: () => set({ accent: k }, true) })),
        el('label', { className: s.accent === 'custom' ? 'on' : '', title: 'Custom colour', style: `--p:${/^#[0-9a-fA-F]{6}$/.test(s.accentColor || '') ? s.accentColor : '#8b7bff'};--q:#ffffff;position:relative;overflow:hidden` }, el('input', { type: 'color', value: /^#[0-9a-fA-F]{6}$/.test(s.accentColor || '') ? s.accentColor : '#8b7bff', style: 'position:absolute;inset:-6px;width:200%;height:200%;opacity:0;cursor:pointer', oninput: (e) => set({ accent: 'custom', accentColor: e.target.value }) })))),
      el('div', { className: 'row' }, el('div', {}, 'Hex code'), el('input', { type: 'text', spellcheck: false, maxLength: 7, placeholder: '#8b7bff', value: s.accent === 'custom' ? (s.accentColor || '') : '', style: 'width:120px;background:var(--lift);border:1px solid var(--line);border-radius:8px;color:var(--text);padding:8px 11px', oninput: (e) => { const v = e.target.value.trim(); if (/^#[0-9a-fA-F]{6}$/.test(v)) set({ accent: 'custom', accentColor: v }); } })),
      pick('wallpaper', 'New tab background', null, [['vortex', 'Vortex'], ['plain', 'Plain'], ['custom', 'My picture']]),
      s.wallpaper === 'custom' && el('div', { className: 'row' }, el('div', {}, 'Picture'), el('button', { className: 'btn', onclick: async () => { if (await call('wallpaper')) toast('Background changed'); } }, 'Choose a picture')),
      sw('forceDark', 'Dark mode on every website', 'Needs a restart.', true), sw('motion', 'Animations'), sw('intro', 'Opening animation', 'Plays when VORTAX starts. Click to skip it.'), sw('showBookmarks', 'Show the bookmarks bar'), sw('gestures', 'Mouse gestures', 'Hold the right button and drag: left goes back, right goes forward, down opens a tab, up reloads.'),
      el('h2', {}, 'Sounds'),
      sw('sounds', 'Interface sounds', 'Opening, closing and switching tabs, finished downloads and more.', true),
      s.sounds && el('div', { className: 'row' }, el('div', {}, 'Style', el('small', {}, 'Click one to hear it')), el('div', { className: 'chips' }, Object.entries(styles).map(([k, t]) => el('button', { className: s.soundPack === k ? 'on' : '', onclick: () => { set({ soundPack: k }, true); ['open', 'select', 'close', 'done'].forEach((n, i) => setTimeout(() => play(n, s), i * 480)); } }, t)))),
      s.sounds && el('div', { className: 'row' }, el('div', {}, 'Keyboard', el('small', {}, 'Click one to hear it')), el('div', { className: 'chips' }, Object.entries(keyboards).map(([k, t]) => el('button', { className: s.keyStyle === k ? 'on' : '', onclick: () => { set({ keyStyle: k }, true); ['key', 'key', 'key', 'space', 'key', 'key', 'back', 'key', 'enter'].forEach((n, i) => setTimeout(() => play(n, s), i * 125 + Math.random() * 30)); } }, t)))),
      s.sounds && row('Volume', null, el('input', { type: 'range', min: 5, max: 100, step: 5, value: s.soundVolume, style: 'width:220px', onchange: (e) => { set({ soundVolume: +e.target.value }); play('open', s); } })),
      s.sounds && pick('keySounds', 'Typing sounds', null, [['all', 'Everywhere I type'], ['bar', 'Address bar only'], ['off', 'Off']]),
      el('h2', {}, 'Side panels'), el('div', { className: 'chips' }, d.panels.map((p) => el('button', { className: s.panels.includes(p) ? 'on' : '', onclick: () => set({ panels: s.panels.includes(p) ? s.panels.filter((x) => x !== p) : [...s.panels, p] }, true) }, logo(p, 16), APPS[p]?.[0] || p))),
      el('h2', {}, 'Search and start'),
      pick('engine', 'Search engine', null, d.engines.map((e) => [e.id, e.name])), pick('startup', 'When VORTAX opens', null, [['restore', 'Bring back my tabs'], ['new', 'Open a new tab']]), sw('askDownload', 'Ask where to save each download'),
      pick('sleepMinutes', 'Put unused tabs to sleep', 'Keeps VORTAX fast. A sleeping tab opens again when you click it.', [[0, 'Never'], [10, 'After 10 minutes'], [30, 'After 30 minutes'], [120, 'After 2 hours']], true),
      el('div', { className: 'row' }, el('div', {}, 'Default browser', el('small', {}, 'Windows opens its own settings, where you choose VORTAX.')), el('button', { className: 'btn', onclick: () => call('defaultBrowser') }, 'Open Windows settings')),
      el('h2', {}, 'Clear browsing data'),
      el('div', { className: 'chips' }, [['history', 'History'], ['cookies', 'Cookies and sign-ins'], ['cache', 'Cached files'], ['downloads', 'Download list']].map(([k, t]) => el('button', { className: clear[k] ? 'on' : '', onclick: (e) => { clear[k] = !clear[k]; e.target.className = clear[k] ? 'on' : ''; } }, t)), el('button', { className: 'btn bad', onclick: async (e) => { if (!e.target.sure) { e.target.sure = true; e.target.textContent = 'Click again to erase'; return; } await call('clear', clear); toast('Cleared'); e.target.sure = false; e.target.textContent = 'Clear now'; } }, 'Clear now')),
      d.permissions.length > 0 && el('h2', {}, 'Site permissions'), d.permissions.map((p) => el('div', { className: 'row' }, el('div', {}, p.origin, el('small', {}, `${p.name}: ${p.allow ? 'allowed' : 'blocked'}`)), el('button', { className: 'btn', onclick: () => call('forgetPermission', p).then(views.settings) }, 'Forget'))),
      el('div', { id: 'upd' }),
      el('p', { style: 'margin-top:40px' }, `VORTAX ${d.version}. Open-source notices are in the licenses folder where VORTAX is installed.`));
    drawUpdate();
    scrollTo(0, old);
  },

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
      all.length ? all.map((x) => el('div', { className: 'item' }, el('img', { src: `crx://extension-icon/${x.id}/32/2`, width: 26, height: 26, alt: '', onerror: (e) => e.target.replaceWith(letter(x.name, x.name)) }), el('div', { className: 'm', style: 'cursor:default' }, el('span', {}, `${x.name} ${x.version}`), el('small', {}, x.description || '')), el('span', { className: 'a', style: 'opacity:1' }, x.button && ib('pin', x.pinned ? 'Unpin from toolbar' : 'Pin to toolbar', async (e) => { await call('extPin', x.id); views.extensions(); }), x.options && ib('gear', 'Options', () => call('open', { url: x.options, newTab: true })), ib('trash', 'Remove', async () => { await call('extensionRemove', x.id); views.extensions(); })))) : el('p', { className: 'empty' }, 'No extensions yet.'));
  },

  async passwords() {
    const d = await call('passwords'); const list = el('div', {});
    const draw = (q = '') => list.replaceChildren(...d.items.filter((i) => (i.origin + i.user).toLowerCase().includes(q.toLowerCase())).sort((a, b) => host(a.origin).localeCompare(host(b.origin))).map((i) => { const it = el('div', { className: 'item' }, fav({ url: i.origin }), el('div', { className: 'm', style: 'cursor:default' }, el('span', {}, host(i.origin)), el('small', {}, i.user || 'No name')), el('span', { className: 'a' }, ib('copy', 'Copy password', async () => { await call('passwordCopy', i); toast('Copied. The clipboard clears in 30 seconds.'); }), ib('trash', 'Delete', async (e) => { const b = e.currentTarget; if (!b.sure) { b.sure = true; b.style.color = 'var(--bad)'; toast('Click again to delete'); return; } await call('passwordRemove', i); d.items.splice(d.items.indexOf(i), 1); it.remove(); }))); return it; }));
    frame('Passwords', el('p', {}, 'Saved on this computer only, encrypted with your Windows account.'), d.locked && el('div', { className: 'result' }, 'These passwords were saved by another Windows account and cannot be opened here.'),
      el('div', { className: 'chips' }, el('button', { className: 'btn', style: 'color:var(--text)', onclick: importPw }, 'Import from a file')), d.items.length > 0 && search('Search passwords', draw), list, !d.items.length && el('p', { className: 'empty' }, 'VORTAX offers to save a password when you sign in to a site.')); draw();
  },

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
  const css = getComputedStyle(document.documentElement), col = [css.getPropertyValue('--a').trim(), css.getPropertyValue('--b').trim()];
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

async function drawUpdate(u) {
  const box = document.getElementById('upd'); if (!box) return;
  u = u === undefined ? await call('update') : u; if (!u) return;
  const text = { none: 'VORTAX checks by itself every few hours.', checking: 'Checking...', latest: 'You have the newest version.', loading: `Downloading version ${u.version}, ${u.percent}%`, ready: `Version ${u.version} is ready to install.`, error: `Could not check: ${u.text}` }[u.state];
  box.replaceChildren(el('h2', {}, 'Updates'), el('div', { className: 'row' }, el('div', {}, 'New versions', el('small', {}, text)), el('button', { className: `btn${u.state === 'ready' ? ' main' : ''}`, disabled: /checking|loading/.test(u.state), onclick: () => call('update', u.state === 'ready' ? 'restart' : 'check') }, u.state === 'ready' ? 'Restart and update' : 'Check now')));
}
vx.on((name, d) => { if (name === 'update') drawUpdate(d); if (name === 'settings') look(d); if (name === page && page === 'downloads') { clearTimeout(views.t); views.t = setTimeout(views.downloads, 250); } if (name === page && page === 'extensions') views.extensions(); });
if (page !== 'newtab') call('home').then((h) => look(h.settings));
(views[page] || views.newtab)();
