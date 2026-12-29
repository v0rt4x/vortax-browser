// The new tab page: clock, weather, search, shortcuts and news, all changeable in place.
import { icon, el, fav, host } from '/icons.js';
export const SCENES = { vortex: 'Vortex', aurora: 'Aurora', sunset: 'Sunset', ocean: 'Ocean', forest: 'Forest', night: 'Night city', synth: 'Synthwave', stars: 'Deep space', carbon: 'Carbon', candy: 'Candy', plain: 'Plain', color: 'My colour', custom: 'My picture' };
const TOPIC = { '': 'Top stories', WORLD: 'World', NATION: 'My country', BUSINESS: 'Business', TECHNOLOGY: 'Technology', ENTERTAINMENT: 'Entertainment', SPORTS: 'Sport', SCIENCE: 'Science', HEALTH: 'Health' };
const SKY = (c, day = true) => (c === 0 ? [day ? 'sun' : 'moon', 'Clear'] : c <= 2 ? [day ? 'partly' : 'cloud', 'Partly cloudy'] : c === 3 ? ['cloud', 'Cloudy'] : c <= 48 ? ['fog', 'Fog'] : c <= 57 ? ['rain', 'Drizzle'] : c <= 67 ? ['rain', 'Rain'] : c <= 77 ? ['snow', 'Snow'] : c <= 82 ? ['rain', 'Showers'] : c <= 86 ? ['snow', 'Snow showers'] : ['storm', 'Thunderstorm']);
const ago = (t) => { const m = Math.max(1, Math.round((Date.now() - t) / 60000)); return !t ? '' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`; };
const country = (cc) => { try { return new Intl.DisplayNames('en', { type: 'region' }).of(cc); } catch { return cc; } };
let H = null, live = null, ticking = 0, panel = null;

export async function newtab({ call, toast, look, sky }) {
  document.title = 'New tab';
  H = await call('home'); look(H.settings);
  const s = H.settings, o = s.home, app = document.getElementById('app');
  const again = () => newtab({ call, toast, look, sky });
  const set = async (patch) => { await call('set', patch); await again(); drawPanel(); };
  const setHome = (patch) => set({ home: patch });
  const go = (url) => (e) => call('open', { url, newTab: e.ctrlKey || e.button === 1 });
  const temp = (c) => `${Math.round(o.unit === 'f' ? c * 1.8 + 32 : c)}°`;

  // ---- dialogs
  const dialog = (title, ...kids) => { const d = el('dialog', {}, el('h2', {}, title), ...kids); d.onclose = () => d.remove(); d.onclick = (e) => { if (e.target === d) d.close(); }; document.body.append(d); d.showModal(); return d; };
  function edit(t) { // t: an existing tile, or nothing for a new one
    const top = t && !t.dial;
    const u = el('input', { type: 'text', placeholder: 'example.com', required: true, ariaLabel: 'Address', value: t?.url || '' }), n = el('input', { type: 'text', placeholder: 'Name (optional)', ariaLabel: 'Name', value: t?.title || '' });
    const save = async (url, title) => { const ok = t?.dial ? await call('dialEdit', { url: t.url, to: { url, title } }) : await call('addDial', { url, title }); if (!ok) return toast('That is not a web address, or it is already here.'); d.close(); again(); };
    const list = el('div', { className: 'pick' }), marks = (H.marks || []);
    const find = (q = '') => { const l = q.toLowerCase(); list.replaceChildren(...marks.filter((b) => (b.title + b.url).toLowerCase().includes(l)).slice(0, 40).map((b) => el('button', { type: 'button', title: b.url, onclick: () => save(b.url, b.title) }, fav(b), el('span', {}, b.title || host(b.url))))); };
    const d = dialog(t ? 'Edit shortcut' : 'Add a shortcut', el('form', { onsubmit: (e) => { e.preventDefault(); save(u.value, n.value); } }, u, n,
      el('div', { className: 'r' }, t && el('button', { type: 'button', className: 'btn bad', style: 'margin-right:auto', onclick: async () => { if (top) await call('hideTop', host(t.url)); else await call('bookmarkRemove', { url: t.url, folder: 'dial' }); d.close(); again(); } }, top ? 'Do not show' : 'Remove'), el('button', { type: 'button', className: 'btn', onclick: () => d.close() }, 'Cancel'), el('button', { className: 'btn main' }, top ? 'Keep it here' : t ? 'Save' : 'Add')),
      !t && marks.length > 0 && el('input', { type: 'search', placeholder: 'Or choose from your bookmarks', ariaLabel: 'Search your bookmarks', style: 'margin:6px 0 0', oninput: (e) => find(e.target.value) }), !t && marks.length > 0 && list));
    if (!t) find();
  }
  function choosePlace() {
    let timer, n = 0; const list = el('div', { className: 'pick' });
    const use = (place) => { d.close(); setHome({ place }); };
    const input = el('input', { type: 'search', placeholder: 'City or town', ariaLabel: 'City or town', oninput: () => { clearTimeout(timer); const q = input.value.trim(), mine = ++n; if (q.length < 2) return list.replaceChildren(); timer = setTimeout(async () => { const r = await call('placeSearch', q); if (mine !== n) return; list.replaceChildren(...(r.error ? [el('p', {}, r.error)] : r.length ? r.map((p) => el('button', { onclick: () => use(p) }, el('span', {}, p.name), el('small', {}, p.area))) : [el('p', {}, 'No place with that name.')])); }, 350); } });
    const d = dialog('Weather and time for', el('button', { className: `btn${o.place ? '' : ' main'}`, style: 'margin:12px 0;width:100%', onclick: () => use(null) }, 'Where my IP address is'), input, list);
    input.focus();
  }

  // ---- pieces
  const input = el('input', { ariaLabel: 'Search', placeholder: H.priv ? 'Search privately' : 'Search the web', autocomplete: 'off', spellcheck: false });
  // Typing anywhere on the page starts a search.
  addEventListener('keydown', (e) => { if (e.target === document.body && e.key.length === 1 && e.key !== ' ' && !e.ctrlKey && !e.altKey && !e.metaKey) input.focus(); });
  let dragged = null;
  const dial = (d) => {
    const n = el('div', { className: 'dial', draggable: !!d.dial }, el('button', { className: 'go', title: d.url, onclick: go(d.url), onauxclick: (e) => e.button === 1 && go(d.url)(e) }, fav(d), el('span', {}, d.title)), el('button', { className: 'pen', title: `Edit ${d.title}`, ariaLabel: `Edit ${d.title}`, html: icon('edit', 14), onclick: () => edit(d) }));
    n.oncontextmenu = (e) => { e.preventDefault(); edit(d); };
    if (d.dial) { n.ondragstart = (e) => { dragged = d.url; e.dataTransfer.effectAllowed = 'move'; }; n.ondragover = (e) => { if (dragged && dragged !== d.url) { e.preventDefault(); n.classList.add('drop'); } }; n.ondragleave = () => n.classList.remove('drop'); n.ondrop = async (e) => { e.preventDefault(); const url = dragged; dragged = null; if (url) { await call('dialMove', { url, before: d.url }); again(); } }; }
    return n;
  };
  const clock = el('div', { className: 'clock' }), date = el('div', { className: 'date' }), wx = el('button', { className: 'wx', title: 'Change place', onclick: choosePlace }), feed = el('section', { className: 'feed', ariaLabel: 'News' });
  const tick = () => {
    const zone = (o.clockFrom === 'place' && live?.place?.zone) || H.pcZone, now = new Date();
    clock.textContent = now.toLocaleTimeString('en-GB', { timeZone: zone, hour: '2-digit', minute: '2-digit' });
    date.textContent = now.toLocaleDateString('en-GB', { timeZone: zone, weekday: 'long', day: 'numeric', month: 'long' }) + (zone !== H.pcZone && live?.place ? ` in ${live.place.name}` : '');
  };
  const drawLive = () => {
    tick(); const w = live?.weather, p = live?.place;
    wx.hidden = !o.weather || H.priv; feed.hidden = !o.news || H.priv;
    if (w) { const [i, t] = SKY(w.code, w.day); wx.replaceChildren(el('span', { className: 'now' }, el('span', { className: 'ic', html: icon(i, 34) }), el('b', {}, temp(w.now)), el('span', { className: 'what' }, t, el('small', {}, `${p.name}, feels ${temp(w.feels)}`))), ...w.days.slice(1, 5).map((d) => el('span', { className: 'day' }, el('small', {}, new Date(d.date + 'T12:00Z').toLocaleDateString('en-GB', { weekday: 'short', timeZone: 'UTC' })), el('span', { html: icon(SKY(d.code)[0], 20), title: SKY(d.code)[1] }), el('small', {}, `${temp(d.max)} ${temp(d.min)}`)))); }
    else wx.replaceChildren(el('span', { className: 'what' }, !live || live.waiting ? 'Loading the weather...' : p ? 'The weather is not available right now' : 'Choose a place for the weather'));
    feed.replaceChildren(el('div', { className: 'top' }, el('h2', {}, TOPIC[o.newsTopic] || TOPIC['']), live?.country && el('small', {}, country(live.country))),
      live?.news?.length ? el('div', { className: 'cards' }, live.news.map((x) => el('button', { className: 'card', title: x.title, onclick: go(x.url), onauxclick: (e) => e.button === 1 && go(x.url)(e) }, el('small', {}, [x.source, ago(x.at)].filter(Boolean).join('  ·  ')), el('span', {}, x.title)))) : el('p', {}, !live || live.waiting ? 'Loading the news...' : 'The news is not available right now. It is tried again when you open a new tab.'));
  };
  app.replaceChildren(el('div', { className: `home${o.news && !H.priv ? ' tall' : ''}` },
    o.clock && el('div', { className: 'when' }, clock, date), wx,
    el('form', { className: 'seek', onsubmit: (e) => { e.preventDefault(); if (input.value.trim()) call('search', input.value); } }, el('span', { html: icon('search', 20), style: 'display:grid;color:var(--a)' }), input, el('select', { title: 'Search engine', ariaLabel: 'Search engine', onchange: (e) => { s.engine = e.target.value; call('set', { engine: s.engine }); input.focus(); } }, H.engines.map(([id, t]) => el('option', { value: id, selected: id === s.engine }, t)))),
    !H.welcomed && !H.priv && el('div', { className: 'hello' }, el('div', {}, el('b', {}, 'Bring everything from your old browser'), el('p', {}, 'Bookmarks, speed dials, history, open tabs, extensions and passwords. Your old browser stays as it is.')), el('button', { className: 'btn main', onclick: () => { call('welcomed'); location.href = 'vortax://import/'; } }, 'Import'), el('button', { className: 'ib', title: 'Dismiss', ariaLabel: 'Dismiss', html: icon('stop', 16), onclick: () => { call('welcomed'); document.querySelector('.hello').remove(); } })),
    !H.priv && (o.dials || o.top) && el('div', { className: 'dials' }, o.dials && H.dials.map((d) => dial({ ...d, dial: true })), o.top && H.top.map(dial), el('button', { className: 'dial go', onclick: () => edit() }, el('span', { className: 'plus', html: icon('plus', 20) }), el('span', {}, 'Add'))),
    feed,
    H.priv ? el('div', { className: 'foot' }, 'Private window: nothing here is saved when you close it.') : o.stats && el('div', { className: 'foot' }, el('span', {}, el('b', {}, H.blocked.toLocaleString('en')), ' ads and trackers blocked'))),
    !H.priv && el('button', { className: 'tune', title: 'Customise this page', onclick: () => { panel = panel ? null : true; drawPanel(); } , html: `${icon('edit', 16)}<span>Customise</span>` }));

  // ---- background
  const b = document.body; b.dataset.scene = s.wallpaper; b.style.setProperty('--scene', /^#[0-9a-f]{6}$/i.test(o.color) ? o.color : '#1d2a4a');
  b.classList.toggle('wall', s.wallpaper === 'custom');
  if (s.wallpaper === 'vortex') { if (!document.getElementById('sky')) sky(s.motion); } else document.getElementById('sky')?.remove();

  // ---- customise panel
  function drawPanel() {
    document.getElementById('cust')?.remove(); if (!panel) return;
    const sw = (k, t) => el('label', { className: 'row' }, el('div', {}, t), el('input', { type: 'checkbox', role: 'switch', className: 'switch', checked: o[k], onchange: (e) => setHome({ [k]: e.target.checked }) }));
    const pick = (t, k, opts) => el('label', { className: 'row' }, el('div', {}, t), el('select', { onchange: (e) => setHome({ [k]: e.target.value }) }, opts.map(([v, l]) => el('option', { value: v, selected: v === o[k] }, l))));
    const box = el('aside', { id: 'cust', ariaLabel: 'Customise this page' }, el('div', { className: 'top' }, el('h2', {}, 'Customise'), el('button', { className: 'ib', title: 'Close', ariaLabel: 'Close', html: icon('stop', 16), onclick: () => { panel = null; drawPanel(); } })),
      el('h3', {}, 'Background'), el('div', { className: 'scenes' }, Object.entries(SCENES).map(([k, t]) => el('button', { className: s.wallpaper === k ? 'on' : '', onclick: async () => { if (k === 'custom') { if (await call('wallpaper')) { await again(); drawPanel(); } } else set({ wallpaper: k }); } }, el('i', { className: `sc sc-${k}` }), el('span', {}, t)))),
      s.wallpaper === 'color' && el('label', { className: 'row' }, el('div', {}, 'Colour'), el('input', { type: 'color', value: /^#[0-9a-f]{6}$/i.test(o.color) ? o.color : '#1d2a4a', onchange: (e) => setHome({ color: e.target.value }) })),
      el('h3', {}, 'Time and weather'), sw('clock', 'Clock'), o.clock && pick('Clock shows', 'clockFrom', [['place', 'Time at the place'], ['pc', 'This computer']]), sw('weather', 'Weather'), pick('Temperature', 'unit', [['c', 'Celsius'], ['f', 'Fahrenheit']]),
      el('div', { className: 'row' }, el('div', {}, 'Place', el('small', {}, o.place ? `${o.place.name}, ${o.place.area}` : `From my IP${live?.place ? `: ${live.place.name}` : ''}`)), el('button', { className: 'btn', onclick: choosePlace }, 'Change')),
      el('h3', {}, 'Sites'), sw('dials', 'My shortcuts'), sw('top', 'Sites I visit most'), o.hidden.length > 0 && el('div', { className: 'row' }, el('div', {}, `${o.hidden.length} hidden sites`), el('button', { className: 'btn', onclick: () => setHome({ hidden: [] }) }, 'Show again')), el('p', {}, 'Point at a site and press the pencil to rename, change or remove it. Drag your shortcuts to reorder them.'),
      el('h3', {}, 'News'), sw('news', 'News'), o.news && pick('Topic', 'newsTopic', Object.entries(TOPIC)), o.news && pick('Country', 'newsCountry', [['', 'Same as the place'], ...H.editions.map((c) => [c, country(c)]).sort((x, y) => x[1].localeCompare(y[1]))]),
      el('h3', {}, 'Other'), sw('stats', 'Blocked ads counter'));
    box.onscroll = () => { panel = box.scrollTop || true; };
    const at = panel === true ? 0 : panel; app.append(box); box.scrollTop = at;
  }
  drawPanel(); drawLive();
  clearInterval(ticking); ticking = setInterval(tick, 1000);
  if (!H.priv && (o.weather || o.news || o.clock)) { const mine = H; const r = await call('homeLive').catch(() => ({})); if (mine === H) { live = r; drawLive(); } }
}
