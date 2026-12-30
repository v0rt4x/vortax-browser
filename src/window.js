// One browser window: its tabs, layout, side panel and pop-overs.
const { BrowserWindow, WebContentsView, Menu, MenuItem, clipboard, dialog, shell, nativeImage, nativeTheme } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const yt = require('./youtube.js');
const player = require('./player.js');
const { hostOf } = require('./blocker.js');
const tiles = require('./split.js');

const SIDEBAR = 56, GAP = 8, PANEL = 420, PANEL_MIN = 280, PAGE_MIN = 320;
const PRELOAD = path.join(__dirname, 'dist');
const NEWTAB = 'vortax://newtab/';
const { cssFor } = require('./mods.js');
const dark = (priv) => priv || nativeTheme.shouldUseDarkColors, ink = (priv) => (dark(priv) ? '#0b0a14' : '#f3f1fa'), symbols = (priv) => (dark(priv) ? '#b9b5d3' : '#4a4660');
const PANELS = {
  whatsapp: 'https://web.whatsapp.com/', telegram: 'https://web.telegram.org/a/', discord: 'https://discord.com/app',
  instagram: 'https://www.instagram.com/', messenger: 'https://www.messenger.com/', x: 'https://x.com/', tiktok: 'https://www.tiktok.com/',
  twitch: 'https://www.twitch.tv/', spotify: 'https://open.spotify.com/', ytmusic: 'https://music.youtube.com/',
  claude: 'https://claude.ai/', chatgpt: 'https://chatgpt.com/', gemini: 'https://gemini.google.com/',
};
let nextId = 1;

class Win {
  constructor(ctx, { priv = false, intro = false } = {}) {
    this.ctx = ctx;
    this.priv = priv;
    this.ses = priv ? ctx.privateSession() : ctx.session;
    this.tabs = [];
    this.active = null;
    this.split = null; // { ids, layout, ...sizes }: shown whenever one of its pages is the active one
    this.ws = ctx.settings.workspaces[0].id;
    this.lastInWs = {};
    this.closed = [];
    this.bars = [];
    this.panels = new Map();
    this.shownPanels = []; // left to right
    this.panelRects = [];
    this.top = 118;
    const b = ctx.windowBounds();
    this.bw = new BrowserWindow({
      ...b, minWidth: 760, minHeight: 480, show: false, backgroundColor: ink(priv), title: 'VORTAX',
      icon: path.join(__dirname, 'ui', 'icon.png'),
      titleBarStyle: 'hidden', titleBarOverlay: { color: '#00000000', symbolColor: symbols(priv), height: 42 },
      webPreferences: { preload: path.join(PRELOAD, 'ui.js'), session: this.ses, sandbox: true, contextIsolation: true, autoplayPolicy: 'no-user-gesture-required' },
    });
    if (b.maximized) this.bw.maximize();
    this.overlay = new WebContentsView({ webPreferences: { preload: path.join(PRELOAD, 'ui.js'), session: this.ses, sandbox: true, focusOnNavigation: false } });
    this.overlay.setBackgroundColor('#00000000');
    this.overlay.setVisible(false);
    this.bw.contentView.addChildView(this.overlay);
    const q = priv ? '?private' : '';
    if (intro && ctx.settings.intro && ctx.settings.motion && nativeTheme.shouldRenderReducedMotion !== true) this.playIntro();
    this.bw.loadURL('vortax://shell/' + q);
    this.overlay.webContents.loadURL('vortax://overlay/' + q);
    this.bw.once('ready-to-show', () => { this.bw.show(); this.layout(); });
    for (const wc of [this.bw.webContents, this.overlay.webContents]) {
      this.keys(wc);
      wc.on('will-navigate', (e) => e.preventDefault());
      wc.setWindowOpenHandler(() => ({ action: 'deny' }));
      wc.setWebRTCIPHandlingPolicy('disable_non_proxied_udp');
    }
    this.overlay.webContents.on('blur', () => { if (this.overlayKind && this.overlayKind !== 'suggest' && !this.asking) { this.blurred = { kind: this.overlayKind, at: Date.now() }; this.hideOverlay(); } });
    this.bw.on('resize', () => { if (this.asking) this.fitAsk(); else this.hideOverlay(); this.layout(); });
    this.bw.on('focus', () => { ctx.last = this; if (this.asking) this.overlay.webContents.focus(); });
    this.bw.on('leave-full-screen', () => { const t = this.fsTab; if (t) { this.fsTab = null; t.view?.webContents.executeJavaScript('document.exitFullscreen?.()').catch(() => {}); } this.layout(); });
    this.bw.on('app-command', (_e, c) => { if (c === 'browser-backward') this.back(); if (c === 'browser-forward') this.forward(); });
    this.bw.on('close', () => { if (!this.gone) { ctx.beforeClose(this); this.dispose(); } });
    this.bw.on('closed', () => ctx.closed(this));
    // shortcut: right after start the engine now and then swaps which page is visible by itself; this puts it back. Drop it once an Electron update stops that.
    this.recheck = setInterval(() => { if (this.tabs.some((t) => t.view && this.onScreen(t.id) && !t.view.getVisible())) this.layout(); }, 1000);
  }

  dispose() {
    this.gone = true; clearInterval(this.recheck); clearTimeout(this.peekTimer); this.asking?.(false);
    for (const b of this.bars) b.done?.(null);
    for (const t of this.tabs) { t.wc = null; t.view?.webContents?.close(); }
    for (const v of this.panels.values()) v.webContents?.close();
    this.overlay.webContents.close();
  }

  // ---- tabs -------------------------------------------------------------
  tab(id) { return this.tabs.find((t) => t.id === id); }
  get current() { return this.tab(this.active); }
  get wc() { return this.current?.view?.webContents; }
  inWs(ws = this.ws) { return this.tabs.filter((t) => t.ws === ws); }

  open(url = NEWTAB, { background = false, after = null, ws = this.ws, title = '', favicon = '', pinned = false, adopt = null, asleep = false } = {}) {
    const t = { id: nextId++, url, title: title || (url === NEWTAB ? 'New tab' : hostOf(url) || url), favicon, ws, pinned, view: null, loading: false, blocked: 0, used: Date.now(), muted: false, audible: false };
    const i = after ? this.tabs.indexOf(after) : -1;
    if (i >= 0) this.tabs.splice(i + 1, 0, t); else this.tabs.push(t);
    if (adopt) this.attach(t, adopt); else if (!asleep) this.wake(t);
    if (background) { this.push(); this.layout(); } else this.select(t.id);
    return t;
  }

  attach(t, adopt) {
    const { ctx } = this;
    const view = t.view = new WebContentsView(adopt ? { webContents: adopt.webContents, webPreferences: adopt.webPreferences } : { webPreferences: this.prefs() });
    view.setBackgroundColor(/^vortax:/.test(t.url) ? this.ink : '#ffffff');
    view.setBorderRadius(10);
    view.setVisible(false); if (this.area) view.setBounds(this.area);
    this.bw.contentView.addChildView(view, 0);
    const wc = view.webContents;
    t.wc = wc; wc.vxTab = t; wc.vxWin = this;
    this.wire(wc, t);
    if (!this.priv && ctx.extensions) { // the library makes every tab it is given the active one; a tab opened behind must stay there
      this.adding = true; try { ctx.extensions.addTab(wc, this.bw); } finally { this.adding = false; }
      if (this.wc && this.wc !== wc) ctx.extensions.selectTab(this.wc);
    }
    return wc;
  }

  prefs() {
    const s = this.ctx.settings;
    return { preload: path.join(PRELOAD, 'tab.js'), session: this.ses, sandbox: true, contextIsolation: true, nodeIntegrationInSubFrames: true, plugins: true, spellcheck: true, focusOnNavigation: false, defaultFontSize: s.fontSize, minimumFontSize: s.minFont, ...(s.fontFamily && { defaultFontFamily: { standard: s.fontFamily, sansSerif: s.fontFamily } }) }; // a page that loads must not take the keyboard from the address bar
  }

  // A pointer resting on a link opens the line to that site, so the click has less to wait for.
  warm(t, url) {
    clearTimeout(this.warming); const s = this.ctx.settings; if (!s.fastLinks || s.mode !== 'direct' || !/^https?:/.test(url)) return;
    const { origin } = new URL(url); if (origin === t.warmed || t.url.startsWith(origin + '/')) return;
    this.warming = setTimeout(() => { t.warmed = origin; this.ses.preconnect({ url: origin, numSockets: 1 }); }, 65);
  }

  async tweak(t) {
    const wc = t.view.webContents, url = t.url, turn = t.tweaking = {}, old = t.cssKey, css = cssFor(url, this.ctx.settings); t.cssKey = null;
    try { if (old) await wc.removeInsertedCSS(old); if (css && t.tweaking === turn) { const key = await wc.insertCSS(css, { cssOrigin: 'user' }); if (t.url === url) t.cssKey = key; } } catch {} // the page went away
  }

  get ink() { return ink(this.priv); }
  paint() { this.bw.setTitleBarOverlay({ color: '#00000000', symbolColor: symbols(this.priv), height: 42 }); this.bw.setBackgroundColor(this.ink); for (const t of this.tabs) if (/^vortax:/.test(t.url)) t.view?.setBackgroundColor(this.ink); }

  wake(t) {
    if (t.view) return;
    const wc = this.attach(t); if (t.muted) wc.setAudioMuted(true);
    if (t.nav) { wc.navigationHistory.restore(t.nav).catch(() => {}); t.nav = null; } else wc.loadURL(t.url).catch(() => {});
  }

  sleep(t) {
    if (!t.view || this.onScreen(t.id) || t.audible || t.capturing) return false;
    const wc = t.view.webContents;
    t.nav = { entries: wc.navigationHistory.getAllEntries(), index: wc.navigationHistory.getActiveIndex() };
    t.sleeping = true; t.loading = false;
    const v = t.view; t.view = null; t.wc = null;
    this.bw.contentView.removeChildView(v);
    wc.close();
    this.push();
    return true;
  }

  select(id) {
    const t = this.tab(id);
    if (!t) return;
    if (id !== this.active && this.ctx.settings.yt.autoPip) for (const [x, fn] of [[this.current, 'away'], [t, 'home']]) if (x?.view && yt.isYouTube(x.url)) x.view.webContents.executeJavaScript(`window.__vtx?.${fn}()`, true).catch(() => {});
    this.active = id; t.used = Date.now();
    for (const x of this.tabs) if (this.onScreen(x.id)) { x.sleeping = false; this.wake(x); }
    this.ws = t.ws; this.lastInWs[t.ws] = id;
    this.hideOverlay();
    this.layout();
    if (!this.priv) this.ctx.extensions?.selectTab(t.view.webContents);
    if (/^vortax:\/\/downloads/.test(t.url)) this.ctx.seenDownloads(this.priv);
    if (t.url === NEWTAB) this.address(); else t.view.webContents.focus();
    this.push();
  }

  close(id = this.active) {
    const t = this.tab(id);
    if (!t) return;
    if (t.view?.webContents) this.act(t, () => t.view.webContents.close({ waitForBeforeUnload: true }), () => t.view?.webContents?.close()); else this.removed(t);
  }

  removed(t) {
    const i = this.tabs.indexOf(t);
    if (i < 0 || this.gone) return;
    if (t.view) try { this.bw.contentView.removeChildView(t.view); } catch {}
    this.tabs.splice(i, 1);
    this.bars = this.bars.filter((b) => { if (b.tab !== t.id) return true; b.done?.(null); return false; });
    if (/^https?:/.test(t.url)) { this.closed.push({ url: t.url, title: t.title, ws: t.ws }); if (this.closed.length > 50) this.closed.shift(); }
    if (this.fsTab === t) { this.fsTab = null; this.bw.setFullScreen(false); }
    const was = this.active; this.dropSplit(t.id);
    if (this.active !== was) this.select(this.active);
    else if (was === t.id) {
      this.active = null;
      const rest = this.inWs(t.ws);
      const next = this.tabs.slice(i).find((x) => x.ws === t.ws) || rest[rest.length - 1];
      if (next) this.select(next.id); else if (this.tabs.length === 0 && this.ctx.wins.size > 1) { this.bw.close(); return; } else this.open(NEWTAB, { ws: t.ws });
    }
    this.layout(); this.push(); this.ctx.saveSession();
  }

  reopen() { const c = this.closed.pop(); if (c) this.open(c.url, { ws: c.ws }); }
  cycle(d) { const l = this.inWs(); const i = l.findIndex((t) => t.id === this.active); if (l.length) this.select(l[(i + d + l.length) % l.length].id); }
  workspace(ws) { this.ws = ws; const id = this.lastInWs[ws]; const t = this.tab(id) || this.inWs(ws)[0]; if (t) this.select(t.id); else this.open(NEWTAB, { ws }); }
  closeAll(ws) {
    const l = this.inWs(ws);
    if (ws === this.ws) this.open(NEWTAB, { ws }); // first, so the window never runs out of tabs and no sleeping one is woken
    for (const t of l) this.close(t.id);
  }
  // What a workspace holds, with a picture of each page that is awake.
  wsTabs(ws) {
    return Promise.all(this.inWs(ws).map(async (t, i) => {
      const o = { id: t.id, title: t.title, url: t.url, favicon: t.favicon, on: t.id === this.lastInWs[ws], pic: '' };
      if (!t.view || i > 23) return o; // shortcut: pictures for the first 24 tabs, raise it if anyone scrolls that far
      const img = await Promise.race([t.view.webContents.capturePage(undefined, { stayHidden: true }).catch(() => null), new Promise((r) => { setTimeout(r, 700, null); })]);
      if (img && !img.isEmpty()) o.pic = `data:image/jpeg;base64,${img.resize({ width: 320 }).toJPEG(72).toString('base64')}`;
      return o;
    }));
  }
  mute(id) { const t = this.tab(id); if (!t) return; t.muted = !t.muted; t.view?.webContents.setAudioMuted(t.muted); this.push(); }
  move(id, before) {
    const t = this.tab(id); if (!t) return;
    this.tabs.splice(this.tabs.indexOf(t), 1);
    const i = before == null ? -1 : this.tabs.findIndex((x) => x.id === before);
    if (i < 0) this.tabs.push(t); else this.tabs.splice(i, 0, t);
    this.tabs.sort((a, b) => b.pinned - a.pinned);
    this.push(); this.ctx.saveSession();
  }

  // ---- split view -------------------------------------------------------
  get shared() { return this.split?.ids.includes(this.active) ? this.split : null; }
  onScreen(id) { return id === this.active || !!this.shared?.ids.includes(id); }
  toggleSplit() {
    if (this.shared) { this.split = null; this.layout(); this.push(); return; }
    const t = this.inWs().filter((x) => x.id !== this.active).sort((a, b) => b.used - a.used)[0]; if (t) this.addSplit(t.id);
  }
  addSplit(id) {
    const t = this.tab(id); if (!t || !this.current || t.ws !== this.current.ws || this.onScreen(id)) return;
    if (!this.shared) this.split = { ids: [this.active], layout: this.split?.layout || 'cols' };
    if (this.split.ids.length >= tiles.MAX) return;
    this.split.ids.push(id); t.used = Date.now(); t.sleeping = false; this.wake(t);
    this.layout(); this.push();
  }
  dropSplit(id) {
    const s = this.split; if (!s?.ids.includes(id)) return;
    s.ids = s.ids.filter((x) => x !== id);
    if (this.active === id) { this.active = s.ids[0]; this.lastInWs[this.ws] = this.active; }
    if (s.ids.length < 2) this.split = null;
    this.layout(); this.push();
  }
  arrange({ layout, swap, grip, at, even }) {
    const s = this.shared; if (!s) return;
    if (Object.hasOwn(tiles.LAYOUTS, layout ?? '')) s.layout = layout;
    if (swap) { const [a, b] = swap.map((x) => s.ids.indexOf(x)); if (a >= 0 && b >= 0) [s.ids[a], s.ids[b]] = [s.ids[b], s.ids[a]]; }
    if (grip != null) tiles.resize(s, this.area, grip, at);
    if (even) s.key = null;
    this.layout(); this.push();
  }
  splitInfo() {
    const s = this.shared, a = this.area, brief = (t) => ({ id: t.id, title: t.title, url: t.url, favicon: t.favicon });
    const cells = s ? tiles.place(s, a).cells : [a];
    return { layout: s?.layout, wide: a.width / a.height, room: !s || s.ids.length < tiles.MAX,
      cells: (s?.ids || [this.active]).map((id, i) => ({ ...brief(this.tab(id)), on: id === this.active, x: (cells[i].x - a.x) / a.width, y: (cells[i].y - a.y) / a.height, w: cells[i].width / a.width, h: cells[i].height / a.height })),
      others: this.inWs().filter((t) => !this.onScreen(t.id)).map(brief) };
  }

  go(input, { newTab = false } = {}) {
    const url = this.ctx.resolve(input);
    if (!url) return;
    if (newTab || !this.current) { this.open(url); return; }
    this.current.url = url;
    const wc = this.wc; this.act(this.current, () => wc.loadURL(url).catch(() => {}));
    this.wc.focus();
    this.push();
  }
  back() { const h = this.wc?.navigationHistory; if (h?.canGoBack()) this.act(this.current, () => h.goBack()); }
  forward() { const h = this.wc?.navigationHistory; if (h?.canGoForward()) this.act(this.current, () => h.goForward()); }
  reload(hard, t = this.current) { const wc = t?.view?.webContents; if (wc) this.act(t, () => (hard ? wc.reloadIgnoringCache() : wc.reload())); }
  // Remembered so it can be done again if the page first asks to stay.
  act(t, run, redo = run) { t.redo = { redo, at: Date.now() }; run(); }
  // The page needs its answer at once, so it stays until the user has chosen; then what was under way is repeated.
  async askLeave(t, wc) {
    const at = Date.now(), own = t.redo && at - t.redo.at < 3000 ? t.redo.redo : null; t.redo = null;
    t.url = wc.getURL(); this.push(); // the address bar may already show where it was going
    if (t.asked) return; t.asked = true;
    const yes = await this.ask({ icon: 'open', title: 'Leave this page?', text: `Changes you made on ${hostOf(t.url) || 'this page'} may not be saved.`, yes: 'Leave', no: 'Stay' });
    t.asked = false; if (!yes || wc.isDestroyed()) return;
    t.leaveOk = Date.now(); if (own) own(); else wc.send('leave', at);
  }

  // ---- events from pages ------------------------------------------------
  wire(wc, t) {
    const { ctx } = this;
    const upd = () => this.push();
    this.keys(wc);
    ctx.applyWebRTC(wc); ctx.applyZone(wc);
    wc.on('destroyed', () => { if (t.wc === wc) this.removed(t); }); // false when only put to sleep
    wc.on('page-title-updated', (_e, title) => { t.title = title; if (!this.priv && /^https?:/.test(t.url)) ctx.history.setTitle(t.url, title); upd(); });
    wc.on('page-favicon-updated', (_e, icons) => { t.favicon = icons.find((i) => /^(https?|data):/.test(i)) || ''; upd(); if (!this.priv && !t.failed) ctx.keepIcon(wc, t.favicon); });
    wc.on('did-start-loading', () => { t.loading = true; upd(); });
    wc.on('did-stop-loading', () => { t.loading = false; if (!t.failed) t.title = wc.getTitle() || t.title; upd(); }); // a page that reloads itself does not announce its title twice
    wc.on('did-start-navigation', (d) => {
      if (!d.isMainFrame || d.isSameDocument) return;
      t.blocked = 0; t.hasLogin = false; t.failed = false; t.media = false;
      this.bars = this.bars.filter((b) => { if (b.tab !== t.id || b.sticky) return true; b.done?.(null); return false; });
    });
    const navigated = (url, same) => {
      const newPage = url !== t.url, was = t.url;
      t.url = url;
      if (!same) { if (hostOf(url) !== hostOf(was)) t.favicon = ''; t.title = hostOf(url) || url; t.view?.setBackgroundColor(/^vortax:/.test(url) ? this.ink : '#ffffff'); t.cssKey = null; if (this.ctx.settings.tweaks.length || this.ctx.settings.siteCss.length) this.tweak(t); }
      if (!this.priv && /^https?:/.test(url) && !t.failed && (newPage || !same)) ctx.history.add(url, same ? t.title : '');
      const id = yt.videoId(url);
      const z = !same && /^https?:/.test(url) && (ctx.settings.zooms[hostOf(url)] || (ctx.settings.pageZoom !== 1 && ctx.settings.pageZoom)); if (z) wc.setZoomFactor(z);
      if (id && id !== t.video) { t.video = id; ctx.youtubeVideo(t, id); } else if (!id) t.video = null;
      // Google refuses password sign-in in browsers built the way this one is; a sign-in made elsewhere can be brought over.
      this.dropBar('gsignin', t.id);
      if (!this.priv && /^https:\/\/accounts\.google\.com\/(v\d+\/)?signin\/rejected\b/.test(url)) this.bar({ tab: t.id, key: 'gsignin', sticky: true, text: 'Google does not allow signing in here. Sign in to Google in your old browser, close it, then import your sign-ins.', buttons: [['Import sign-ins', 1]], done: (v) => v && this.show('import') });
      ctx.saveSession(); upd();
    };
    wc.on('did-navigate', (_e, url) => navigated(url, false));
    wc.on('did-navigate-in-page', (_e, url, main) => { if (main) navigated(url, true); });
    wc.on('dom-ready', () => { if (yt.isYouTube(wc.getURL())) wc.executeJavaScript(yt.script(ctx.settings.yt)).catch(() => {}); });
    wc.on('did-fail-load', (_e, code, desc, url, main) => { if (main && code !== -3) { t.failed = true; ctx.loadFailed(this, t, code, desc, url); } });
    wc.on('audio-state-changed', (e) => { t.audible = e.audible; upd(); });
    wc.on('media-started-playing', () => { if (/^https?:/.test(t.url) && !yt.isYouTube(t.url)) { t.media = true; upd(); const p = this.playerPrefs(t.url); if (p) player.apply(wc, p); } if (yt.isYouTube(t.url) && t.video) ctx.youtubeVideo(t, t.video); });
    wc.on('render-process-gone', (_e, d) => { if (d.reason !== 'clean-exit' && !this.gone) this.bar({ tab: t.id, text: 'This page stopped working.', buttons: [['Reload', 1]], done: (v) => v && wc.reload() }); });
    wc.on('unresponsive', () => this.bar({ tab: t.id, key: 'hang', sticky: true, text: 'This page is not responding.', buttons: [['Wait', 0], ['Close it', 1]], done: (v) => v && wc.forcefullyCrashRenderer() }));
    wc.on('responsive', () => this.dropBar('hang', t.id));
    wc.on('will-prevent-unload', (e) => {
      if (Date.now() - t.leaveOk < 5000) { t.leaveOk = 0; e.preventDefault(); } else this.askLeave(t, wc); // preventDefault means: leave
    });
    wc.on('enter-html-full-screen', () => { this.fsTab = t; this.bw.setFullScreen(true); this.layout(); });
    wc.on('leave-html-full-screen', () => { this.fsTab = null; this.bw.setFullScreen(false); this.layout(); });
    wc.on('zoom-changed', (_e, dir) => this.zoom(dir === 'in' ? 1 : -1, wc));
    wc.on('found-in-page', (_e, r) => this.send('found', { n: r.matches, i: r.activeMatchOrdinal }));
    wc.on('update-target-url', (_e, url) => { this.send('hover', url); this.warm(t, url); });
    wc.on('focus', () => { this.hideOverlay(); if (t.id !== this.active && this.onScreen(t.id)) { this.active = this.lastInWs[t.ws] = t.id; t.used = Date.now(); this.layout(); this.push(); if (!this.priv) ctx.extensions?.selectTab(wc); } });
    wc.on('input-event', (_e, i) => { if (i.type === 'mouseDown' || i.type === 'rawKeyDown' || i.type === 'touchStart' || i.type === 'gestureTap') t.gesture = Date.now(); });
    wc.on('context-menu', (_e, p) => this.contextMenu(wc, t, p));
    this.guard(wc);
    wc.setWindowOpenHandler((d) => this.popup(t, d));
  }

  guard(wc) {
    // Web pages may never open VORTAX's own pages or local files.
    const stop = (e) => {
      const internal = /^vortax:/.test(wc.getURL());
      if (/^(vortax|file|crx):/.test(e.url) && !(internal && e.isMainFrame && /^vortax:/.test(e.url))) e.preventDefault();
    };
    wc.on('will-frame-navigate', stop);
    wc.on('will-redirect', stop);
  }

  popup(t, { url, disposition, frameName, features }) {
    if (!/^(https?:|about:blank|blob:|chrome-extension:)/.test(url || 'about:blank')) return { action: 'deny' };
    const { ctx } = this;
    const page = t.url;
    if (ctx.settings.popups && /^https?:/.test(page)) {
      const fresh = t.gesture && Date.now() - t.gesture < 5000;
      const site = hostOf(page);
      const allowed = ctx.popupsAllowed.has(site);
      if (!allowed && (!fresh || ctx.blocker.isAdPopup(url, page))) {
        t.blocked++; ctx.countBlocked();
        if (!ctx.blocker.isAdPopup(url, page)) this.bar({ tab: t.id, key: 'popup', text: `Pop-up blocked on ${site}`, buttons: [['Open it', 1], ['Always allow here', 2]], done: (v) => { if (!v) return; if (v === 2) ctx.popupsAllowed.add(site); this.open(url, { after: t }); } });
        return { action: 'deny' };
      }
      t.gesture = 0; // one window per click: the second one is always an ad
    }
    return {
      action: 'allow', outlivesOpener: true, overrideBrowserWindowOptions: { webPreferences: this.prefs() },
      createWindow: (options) => {
        const nt = this.open(url || 'about:blank', { after: t, background: disposition === 'background-tab', adopt: options.webContents ? options : null });
        return nt.view.webContents;
      },
    };
  }

  playIntro() {
    const s = this.ctx.settings, v = this.intro = new WebContentsView({ webPreferences: { session: this.ses, sandbox: true, autoplayPolicy: 'no-user-gesture-required', focusOnNavigation: false } });
    const fit = () => { const [width, height] = this.bw.getContentSize(); v.setBounds({ x: 0, y: 0, width, height }); };
    const end = () => { if (!this.intro) return; this.intro = null; this.bw.off('resize', fit); if (this.gone || this.bw.isDestroyed()) return; v.setVisible(false); this.push(); if (this.current?.url === NEWTAB) this.address(); setTimeout(() => { if (this.gone || this.bw.isDestroyed()) return; this.bw.contentView.removeChildView(v); v.webContents.close(); }, 2500); }; // its sound rings out
    v.setBackgroundColor('#00000000'); fit(); this.bw.on('resize', fit); this.bw.contentView.addChildView(v);
    v.webContents.on('page-title-updated', (_e, t) => { if (t === 'done') end(); }); v.webContents.on('render-process-gone', end); setTimeout(end, 7000);
    v.webContents.loadURL(`vortax://intro/?accent=${s.accent}&color=${encodeURIComponent(s.accentColor)}&second=${encodeURIComponent(s.accentB)}&ink=${encodeURIComponent(s.inkColor)}&own=${encodeURIComponent(JSON.stringify(s.ownSounds.intro ? { intro: s.ownSounds.intro } : {}))}&sounds=${s.sounds ? 1 : 0}&volume=${s.soundVolume}`);
  }

  // ---- layout -----------------------------------------------------------
  layout() {
    if (this.gone || this.bw.isDestroyed()) return;
    const [w, h] = this.bw.getContentSize();
    const full = this.fsTab?.view && this.fsTab.id === this.active;
    const shown = new Set();
    const put = (t, r) => { if (!t?.view) return; shown.add(t.id); t.view.setBorderRadius(full ? 0 : 10); t.view.setBounds(Object.fromEntries(Object.entries(r).map(([k, v]) => [k, Math.max(0, Math.round(v))]))); t.view.setVisible(true); };
    const rects = full ? [] : this.fitPanels(w), last = rects.at(-1);
    const left = last ? last.x + last.width + GAP : SIDEBAR;
    if (JSON.stringify(rects) !== JSON.stringify(this.panelRects)) { this.panelRects = rects; this.push(); }
    const s = this.shared, area = this.area = { x: left, y: this.top, width: Math.max(1, w - left - GAP), height: Math.max(1, h - this.top - GAP) }, was = JSON.stringify(this.frame);
    this.frame = null;
    if (full) put(this.current, { x: 0, y: 0, width: w, height: h });
    else if (s) { const p = tiles.place(s, area); s.ids.forEach((id, i) => put(this.tab(id), p.cells[i])); this.frame = { grips: p.grips, ring: p.cells[s.ids.indexOf(this.active)] }; }
    else put(this.current, area);
    if (JSON.stringify(this.frame) !== was) this.push();
    for (const t of this.tabs) if (t.view && !shown.has(t.id)) t.view.setVisible(false);
    for (const [k, v] of this.panels) { const r = rects.find((x) => x.name === k); v.setVisible(!!r); if (r) v.setBounds({ x: r.x, y: this.top, width: r.width, height: Math.max(0, h - this.top - GAP) }); }
  }

  // Side panels share what is left after the page keeps its minimum; the oldest gives way first.
  fitPanels(w) {
    const max = w - SIDEBAR - GAP - PAGE_MIN, names = [...this.shownPanels];
    while (names.length > 1 && names.length * (PANEL_MIN + GAP) > max) names.shift();
    let widths = names.map((n) => Math.max(PANEL_MIN, this.ctx.settings.panelWidths[n] || PANEL));
    const room = max - names.length * GAP, floor = names.length * PANEL_MIN, sum = widths.reduce((a, b) => a + b, 0);
    if (sum > room) { const k = Math.max(0, room - floor) / Math.max(1, sum - floor); widths = widths.map((v) => PANEL_MIN + (v - PANEL_MIN) * k); }
    let x = SIDEBAR;
    return names.map((name, i) => { const r = { name, x, width: Math.floor(widths[i]) }; x += r.width + GAP; return r; });
  }
  panelWidth(name, width) {
    const [w] = this.bw.getContentSize(), others = this.panelRects.filter((r) => r.name !== name);
    if (!Number.isFinite(width) || others.length === this.panelRects.length) return;
    for (const r of others) this.ctx.settings.panelWidths[r.name] = r.width; // only the dragged one moves
    const max = w - SIDEBAR - GAP - PAGE_MIN - GAP - others.reduce((a, r) => a + r.width + GAP, 0);
    this.ctx.settings.panelWidths[name] = Math.round(Math.max(PANEL_MIN, Math.min(max, width)));
    this.ctx.saveSettings(); this.layout();
  }

  togglePanel(name) {
    if (this.shownPanels.includes(name)) this.shownPanels = this.shownPanels.filter((n) => n !== name);
    else {
      const url = PANELS[name]; if (!url) return;
      if (!this.panels.has(name)) {
        const v = new WebContentsView({ webPreferences: this.prefs() });
        v.setBorderRadius(10);
        this.bw.contentView.addChildView(v, 0);
        const wc = v.webContents; wc.vxWin = this;
        this.keys(wc); this.guard(wc); this.ctx.applyWebRTC(wc); this.ctx.applyZone(wc);
        wc.on('focus', () => this.hideOverlay());
        wc.on('did-fail-load', (_e, code, desc, u, main) => { if (main && code !== -3) this.ctx.panelFailed(wc, code); });
        wc.on('page-title-updated', (_e, title) => { const n = +(title.match(/^\((\d+)\)/)?.[1] || 0); (this.badges ||= {})[name] = n; this.push(); });
        wc.setWindowOpenHandler((d) => { if (/^https?:/.test(d.url)) this.open(d.url); return { action: 'deny' }; });
        wc.loadURL(url).catch(() => {});
        this.panels.set(name, v);
      }
      this.shownPanels.push(name);
      this.shownPanels = this.fitPanels(this.bw.getContentSize()[0]).map((r) => r.name);
    }
    this.layout(); this.push();
  }
  closePanel(name) { const v = this.panels.get(name); if (!v) return; this.shownPanels = this.shownPanels.filter((n) => n !== name); this.panels.delete(name); this.bw.contentView.removeChildView(v); v.webContents.close(); this.layout(); this.push(); }

  // ---- questions ----------------------------------------------------------
  // VORTAX's own dialog, over the whole window. One at a time; resolves true only for the confirm button.
  ask(d) {
    const next = () => new Promise((done) => {
      if (this.gone) { done(false); return; }
      this.hideOverlay(); this.overlayKind = 'ask';
      this.asking = (yes) => { this.asking = null; this.hideOverlay(); if (!this.gone) this.wc?.focus(); done(yes); };
      this.fitAsk(); this.bw.contentView.addChildView(this.overlay); this.overlay.setVisible(true);
      this.overlay.webContents.send('ui-event', 'show', { kind: 'ask', settings: this.ctx.settings, ...d }); this.overlay.webContents.focus();
    });
    return (this.asks = (this.asks || Promise.resolve()).then(next));
  }
  fitAsk() { const [width, height] = this.bw.getContentSize(); this.overlay.setBounds({ x: 0, y: 0, width, height }); }

  // A panel hangs from `y`, or stands on `bottom` and grows upwards.
  showOverlay(kind, { x, y = 8, width, right, bottom }, data) {
    if (this.asking) return;
    const [w, h] = this.bw.getContentSize();
    const vw = width || 360;
    const left = Math.max(8, Math.min(w - vw - 8, right != null ? right - vw : x));
    this.overlayKind = kind;
    this.overlayRect = { x: Math.round(left), y: Math.round(y), width: Math.round(vw), bottom };
    this.overlaySize(620);
    this.bw.contentView.addChildView(this.overlay); // keep on top
    this.overlay.setVisible(true);
    this.overlay.webContents.send('ui-event', 'show', { kind, ...data });
    if (kind !== 'suggest' && kind !== 'tabs' && kind !== 'pw') this.overlay.webContents.focus();
  }
  overlaySize(want) {
    if (!this.overlayKind || this.asking) return;
    const [, h] = this.bw.getContentSize(), { bottom, ...r } = this.overlayRect, height = Math.max(20, Math.min(h - r.y - 8, Math.ceil(want) || 0));
    this.overlay.setBounds({ ...r, height, y: bottom == null ? r.y : Math.round(Math.max(8, Math.min(h - 8, bottom) - height)) });
  }
  hideOverlay() { if (this.asking) { this.overlay.webContents.focus(); return; } if (!this.overlayKind) return; this.overlayKind = null; this.overlay.setVisible(false); this.overlay.webContents.send('ui-event', 'hide'); this.send('overlay-hidden'); }

  // ---- message bars -----------------------------------------------------
  bar(b) {
    if (b.key) this.dropBar(b.key, b.tab);
    this.bars.push({ id: nextId++, ...b });
    this.push();
  }
  dropBar(key, tab) { this.bars = this.bars.filter((b) => { if (b.key !== key || b.tab !== tab) return true; b.done?.(null); return false; }); this.push(); }
  answer(id, value) { const b = this.bars.find((x) => x.id === id); this.bars = this.bars.filter((x) => x !== b); b?.done?.(value); this.push(); }

  // ---- state for the frame ----------------------------------------------
  send(name, data) { if (!this.gone && !this.bw.isDestroyed()) this.bw.webContents.send('ui-event', name, data); }
  push() {
    if (this.pushing || this.gone) return;
    this.pushing = setTimeout(() => { this.pushing = null; if (!this.gone) this.send('state', this.state()); }, 12);
  }
  state() {
    const { ctx } = this, c = this.current, h = this.wc?.navigationHistory;
    const bar = this.bars.find((b) => b.tab === this.active || !b.tab);
    return {
      tabs: this.inWs().map((t) => ({ id: t.id, wc: t.view?.webContents.id, title: t.title, url: t.url, favicon: t.favicon, loading: t.loading, audible: t.audible, muted: t.muted, pinned: t.pinned, sleeping: !t.view })),
      active: this.active, split: this.shared?.ids || [], frame: this.frame, activeWc: this.wc?.id, priv: this.priv,
      ws: this.ws, workspaces: ctx.settings.workspaces.map((w) => ({ ...w, count: this.inWs(w.id).length })),
      accounts: ctx.accounts, url: c?.url || '', back: !!h?.canGoBack(), forward: !!h?.canGoForward(), blocked: c?.blocked || 0, hasLogin: !!c?.hasLogin, youtube: yt.isYouTube(c?.url || ''), media: !!c?.media, accentColor: ctx.settings.accentColor,
      zoom: this.wc ? Math.round(this.wc.getZoomFactor() * 100) : 100,
      starred: !!c && ctx.bookmarks.some((b) => b.url === c.url), bookmarks: ctx.settings.showBookmarks ? ctx.bookmarks.filter((b) => b.folder === 'bar').slice(0, 120) : null, folders: ctx.settings.showBookmarks ? ctx.barFolders() : [],
      panelRects: this.panelRects, panels: ctx.settings.panels, extHidden: ctx.settings.extHidden, badges: this.badges || {},
      net: ctx.netState(), adblock: c ? ctx.blocker.isOn(c.url) : true, downloads: ctx.downloadState(this.priv),
      bar: bar ? { id: bar.id, text: bar.text, buttons: bar.buttons, fields: bar.fields } : null,
      accent: ctx.settings.accent, accentB: ctx.settings.accentB, inkColor: ctx.settings.inkColor, ownSounds: ctx.settings.ownSounds, motion: ctx.settings.motion, sounds: ctx.settings.sounds, intro: !!this.intro, soundPack: ctx.settings.soundPack, keyStyle: ctx.settings.keyStyle, soundVolume: ctx.settings.soundVolume, keySounds: ctx.settings.keySounds, full: !!this.fsTab,
    };
  }

  // ---- actions ----------------------------------------------------------
  zoom(d, wc = this.wc) { if (!wc) return; wc.setZoomFactor(d === 0 ? this.ctx.settings.pageZoom : Math.min(5, Math.max(0.25, Math.round((wc.getZoomFactor() + d * 0.1) * 10) / 10))); this.push();
    const host = hostOf(wc.getURL()); if (wc === this.wc && host && !this.priv) { const f = wc.getZoomFactor(), z = this.ctx.settings.zooms; if (Math.abs(f - this.ctx.settings.pageZoom) < 0.01) delete z[host]; else z[host] = f; this.ctx.saveSettings(); } }

  async snapshot() {
    const img = await this.wc?.capturePage(); if (!img || img.isEmpty()) return;
    clipboard.writeImage(img);
    this.savePicture(img, 'snapshot');
  }
  async savePicture(img, kind) {
    const dir = path.join(this.ctx.app.getPath('pictures'), 'VORTAX');
    await fs.promises.mkdir(dir, { recursive: true });
    const file = path.join(dir, `${kind}-${new Date().toISOString().replace(/[:.]/g, '-')}.png`);
    await fs.promises.writeFile(file, img.toPNG());
    this.bar({ tab: this.active, key: 'snap', text: 'Picture saved and copied to the clipboard.', buttons: [['Show file', 1]], done: (v) => v && shell.showItemInFolder(file) });
  }

  async youtube(name, value) {
    const wc = this.wc; if (!wc || !yt.isYouTube(wc.getURL())) return null;
    const r = await wc.executeJavaScript(`window.__vtx?.cmd(${JSON.stringify(name)},${JSON.stringify(value ?? null)})`, true).catch(() => null);
    if (name === 'frame' && r) this.savePicture(nativeImage.createFromDataURL(r), 'youtube');
    return name === 'frame' ? null : r;
  }
  // Players on other sites. Choices are kept per site; a private window forgets them.
  get playerStore() { return this.priv ? (this.privPlayers ||= {}) : this.ctx.settings.players; }
  playerPrefs(url) { return this.playerStore[hostOf(url)]; }
  async player(name, value) {
    const wc = this.wc, url = this.current?.url || ''; if (!wc || !/^https?:/.test(url) || yt.isYouTube(url)) return null;
    const prefs = { ...player.OFF, ...this.playerPrefs(url) };
    if (name === 'state') await player.apply(wc, prefs);
    const state = await player.command(wc, name, value);
    return state && { ...state, prefs };
  }
  async playerSet(patch) {
    const url = this.current?.url || '', host = hostOf(url); if (!host || yt.isYouTube(url)) return null;
    const p = { ...player.OFF, ...this.playerStore[host] }; for (const k of Object.keys(player.OFF)) if (typeof patch[k] === 'boolean') p[k] = patch[k];
    if (Object.values(p).some(Boolean)) this.playerStore[host] = p; else delete this.playerStore[host];
    if (!this.priv) this.ctx.saveSettings();
    await player.apply(this.wc, p); return this.player('state');
  }
  pip() { this.wc?.executeJavaScript(`(()=>{if(document.pictureInPictureElement)return document.exitPictureInPicture().then(()=>1);const v=[...document.querySelectorAll('video')].filter(v=>v.readyState>1).sort((a,b)=>b.clientWidth*b.clientHeight-a.clientWidth*a.clientHeight)[0];return v?v.requestPictureInPicture().then(()=>1):0})()`, true).then((ok) => { if (!ok) this.bar({ tab: this.active, key: 'pip', text: 'No video is playing on this page.', buttons: [] }); }).catch(() => {}); }

  contextMenu(wc, t, p) {
    const m = []; const add = (label, click, extra) => m.push({ label, click, ...extra }); const sep = () => { if (m.length && m[m.length - 1].type !== 'separator') m.push({ type: 'separator' }); };
    if (/^https?:/.test(p.linkURL)) {
      add('Open link in new tab', () => this.open(p.linkURL, { after: t, background: true }));
      add('Open link in private window', () => this.ctx.newWindow({ priv: true }).open(p.linkURL));
      add('Open link in split view', () => { const n = this.open(p.linkURL, { after: t, background: true }); this.addSplit(n.id); });
      add('Copy link', () => clipboard.writeText(p.linkURL));
      add('Save link as...', () => { this.ctx.askNext(p.linkURL); wc.downloadURL(p.linkURL); }); sep();
    }
    if (p.mediaType === 'image' && p.srcURL) {
      add('Open image in new tab', () => this.open(p.srcURL, { after: t }), { visible: /^https?:/.test(p.srcURL) });
      add('Save image as...', () => { this.ctx.askNext(p.srcURL); wc.downloadURL(p.srcURL); });
      add('Copy image', () => wc.copyImageAt(p.x, p.y)); sep();
    }
    if (p.mediaType === 'video') { add('Pop out video', () => this.pip()); sep(); }
    for (const s of p.dictionarySuggestions || []) add(s, () => wc.replaceMisspelling(s));
    if (p.misspelledWord) sep();
    if (p.isEditable) { add('Undo', () => wc.undo(), { enabled: p.editFlags.canUndo }); add('Cut', () => wc.cut(), { enabled: p.editFlags.canCut }); add('Copy', () => wc.copy(), { enabled: p.editFlags.canCopy }); add('Paste', () => wc.paste(), { enabled: p.editFlags.canPaste }); add('Paste as plain text', () => wc.pasteAndMatchStyle(), { enabled: p.editFlags.canPaste }); add('Select all', () => wc.selectAll()); sep(); }
    else if (p.selectionText.trim()) {
      const s = p.selectionText.trim();
      add('Copy', () => wc.copy());
      add(`Search for "${s.length > 28 ? s.slice(0, 28) + '...' : s}"`, () => this.open(this.ctx.searchUrl(s), { after: t })); sep();
    }
    if (!p.linkURL && !p.isEditable && !p.selectionText && p.mediaType === 'none') {
      const h = wc.navigationHistory;
      add('Back', () => this.back(), { enabled: h.canGoBack() }); add('Forward', () => this.forward(), { enabled: h.canGoForward() }); add('Reload', () => this.reload()); sep();
      add('Snapshot', () => this.snapshot()); add('Print...', () => wc.print()); add('Save page as...', () => this.savePage(wc)); sep();
    }
    if (!this.priv) { const ext = this.ctx.extensions?.getContextMenuItems(wc, p) || []; if (ext.length) { m.push(...ext); sep(); } }
    add('Inspect', () => { wc.inspectElement(p.x, p.y); });
    const menu = new Menu();
    for (const i of m) menu.append(i instanceof MenuItem ? i : new MenuItem(i));
    menu.popup({ window: this.bw });
  }

  async savePage(wc) {
    const name = (wc.getTitle() || 'page').replace(/[\\/:*?"<>|]/g, ' ').slice(0, 80);
    const r = await dialog.showSaveDialog(this.bw, { defaultPath: path.join(this.ctx.app.getPath('downloads'), name + '.html'), filters: [{ name: 'Web page', extensions: ['html'] }, { name: 'PDF', extensions: ['pdf'] }] });
    if (r.canceled) return;
    try { if (r.filePath.endsWith('.pdf')) await fs.promises.writeFile(r.filePath, await wc.printToPDF({ printBackground: true })); else await wc.savePage(r.filePath, 'HTMLComplete'); }
    catch (e) { this.bar({ tab: this.active, text: `Could not save the page: ${e.message}`, buttons: [] }); }
  }

  tabMenu(id) {
    const t = this.tab(id); if (!t) return;
    const wss = this.ctx.settings.workspaces;
    Menu.buildFromTemplate([
      { label: 'New tab to the right', click: () => this.open(NEWTAB, { after: t }) },
      { label: 'Reload', click: () => this.reload(false, t) },
      { label: 'Duplicate', click: () => this.open(t.url, { after: t }) },
      { label: t.pinned ? 'Unpin' : 'Pin', click: () => { t.pinned = !t.pinned; this.tabs.sort((a, b) => b.pinned - a.pinned); this.push(); this.ctx.saveSession(); } },
      { label: t.muted ? 'Unmute' : 'Mute', click: () => this.mute(id) },
      this.shared && this.onScreen(id) ? { label: 'Take out of split view', click: () => this.dropSplit(id) } : { label: 'Add to split view', enabled: id !== this.active && (!this.shared || this.shared.ids.length < tiles.MAX), click: () => this.addSplit(id) },
      { label: 'Leave split view', visible: !!this.shared, click: () => this.toggleSplit() },
      { label: 'Put to sleep', enabled: id !== this.active && !!t.view, click: () => this.sleep(t) },
      { label: 'Move to workspace', submenu: wss.map((w) => ({ label: w.name, enabled: w.id !== t.ws, click: () => { this.dropSplit(id); t.ws = w.id; if (id === this.active) { this.active = null; const n = this.inWs()[0]; if (n) this.select(n.id); else this.open(); } this.push(); this.ctx.saveSession(); } })) },
      { type: 'separator' },
      { label: 'Close other tabs', click: () => this.inWs().filter((x) => x.id !== id && !x.pinned).forEach((x) => this.close(x.id)) },
      { label: 'Reopen closed tab', enabled: this.closed.length > 0, click: () => this.reopen() },
      { label: 'Close tab', click: () => this.close(id) },
    ]).popup({ window: this.bw });
  }

  keys(wc) {
    wc.on('before-input-event', (e, i) => {
      if (this.asking) { if (wc !== this.overlay.webContents) e.preventDefault(); return; }
      if (i.type !== 'keyDown') return;
      if (this.shortcut(i)) e.preventDefault();
    });
  }
  shortcut(i) {
    const k = i.key.toLowerCase(), c = i.control, s = i.shift, a = i.alt;
    const run = (fn) => { fn(); return true; };
    if (c && a) return false; // AltGr types characters
    if (c && !s) {
      if (/^[1-8]$/.test(k)) return run(() => { const t = this.inWs()[k - 1]; if (t) this.select(t.id); });
      switch (k) {
        case '9': return run(() => { const t = this.inWs().pop(); if (t) this.select(t.id); });
        case 't': return run(() => this.open());
        case 'n': return run(() => this.ctx.newWindow().open());
        case 'w': case 'f4': return run(() => this.close());
        case 'tab': return run(() => this.cycle(1));
        case 'r': return run(() => this.reload());
        case 'l': return run(() => this.address());
        case 'f': return run(() => { this.bw.webContents.focus(); this.send('find'); });
        case 'h': return run(() => this.show('history'));
        case 'j': return run(() => this.show('downloads'));
        case 'd': return run(() => this.ctx.toggleBookmark(this));
        case 'p': return run(() => this.wc?.print());
        case '+': case '=': return run(() => this.zoom(1));
        case '-': return run(() => this.zoom(-1));
        case '0': return run(() => this.zoom(0));
      }
    }
    if (c && s) switch (k) {
      case 't': return run(() => this.reopen());
      case 'n': return run(() => this.ctx.newWindow({ priv: true }).open());
      case 'tab': return run(() => this.cycle(-1));
      case 'r': return run(() => this.reload(true));
      case 's': return run(() => this.snapshot());
      case 'e': return run(() => this.toggleSplit());
      case 'i': return run(() => this.wc?.toggleDevTools());
      case 'b': return run(() => this.ctx.set({ showBookmarks: !this.ctx.settings.showBookmarks }));
      case 'delete': return run(() => this.ctx.burn(this));
    }
    if (a && k === 'arrowleft') return run(() => this.back());
    if (a && k === 'arrowright') return run(() => this.forward());
    if (a && k === 'p') return run(() => this.pip());
    if (k === 'f5') return run(() => this.reload(c));
    if (k === 'f6') return run(() => this.address());
    if (k === 'f11') return run(() => { this.bw.setFullScreen(!this.bw.isFullScreen()); });
    if (k === 'f12') return run(() => this.wc?.toggleDevTools());
    return false;
  }
  address() { this.bw.webContents.focus(); this.send('focus-address'); }
  show(page) { const url = `vortax://${page}/`; const t = this.tabs.find((x) => x.url.startsWith(url)); if (t) this.select(t.id); else this.open(url, { after: this.current }); }
}

module.exports = { Win, NEWTAB, PANELS };
