// VORTAX: start-up, networking, privacy and everything the windows share.
const { app, session, protocol, net, ipcMain, dialog, shell, safeStorage, nativeTheme, nativeImage, clipboard, webContents, desktopCapturer, Menu, MenuItem, BrowserWindow, screen } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const { pathToFileURL } = require('node:url');
const { getDomain } = require('tldts-experimental');
const { ElectronChromeExtensions } = require('electron-chrome-extensions');
const webStore = require('electron-chrome-web-store');
const { autoUpdater } = require('electron-updater');
const { Tor } = require('./tor.js');
const { Blocker, hostOf } = require('./blocker.js');
const { JsonFile, History, Vault, DEFAULTS, siteOf } = require('./store.js');
const { findSources, readProfile, readPasswords } = require('./importer.js');
const yt = require('./youtube.js');
const zones = require('./zone.js');
const crx = require('./crx.js');
const homeFeeds = require('./home.js');
const recorder = require('./recorder.js');
const { readCookies } = require('./cookies.js');
const { Win, NEWTAB, PANELS } = require('./window.js');

const VENDOR = app.isPackaged ? path.join(process.resourcesPath, 'vendor') : path.join(__dirname, '..', 'vendor');
const UI = path.join(__dirname, 'ui');
const dataArg = process.argv.find((a) => a.startsWith('--vortax-data='));
if (dataArg) app.setPath('userData', path.resolve(dataArg.slice(14)));
else app.setPath('userData', path.join(app.getPath('appData'), 'VORTAX Browser'));
const DATA = app.getPath('userData');
fs.mkdirSync(DATA, { recursive: true });
const EXT = path.join(DATA, 'Extensions');

if (!app.requestSingleInstanceLock()) app.exit();
for (const kind of ['uncaughtException', 'unhandledRejection']) process.on(kind, (e) => { console.error(kind, e); try { fs.appendFileSync(path.join(DATA, 'errors.log'), `${new Date().toISOString()} ${kind} ${e?.stack || e}\n`); } catch {} });

const settingsFile = new JsonFile(path.join(DATA, 'settings.json'), DEFAULTS);
const settings = settingsFile.data;
for (const k of ['yt', 'home']) settings[k] = { ...DEFAULTS[k], ...settings[k] };
if (settings.yt.eq === 'voice') Object.assign(settings.yt, { eq: 'off', voice: true }); // became its own switch

// ---- engine switches (must be set before start-up) ------------------------
const chromeUA = `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${process.versions.chrome.split('.')[0]}.0.0.0 Safari/537.36`;
// Calls may only go around the hidden route when the user is not hidden and allows it.
const rtcPolicy = () => (settings.mode === 'direct' && settings.directCalls ? 'default_public_interface_only' : 'disable_non_proxied_udp');
app.userAgentFallback = chromeUA;
app.commandLine.appendSwitch('enable-gpu-rasterization');
app.commandLine.appendSwitch('enable-zero-copy');
app.commandLine.appendSwitch('disk-cache-size', String(400 * 1024 * 1024));
app.commandLine.appendSwitch('force-webrtc-ip-handling-policy', rtcPolicy());
app.commandLine.appendSwitch('lang', 'en-US');
if (settings.forceDark) app.commandLine.appendSwitch('blink-settings', 'forceDarkModeEnabled=true');
const bootDark = settings.forceDark;
nativeTheme.themeSource = 'dark';
app.setAppUserModelId('app.vortax.browser');
protocol.registerSchemesAsPrivileged([{ scheme: 'vortax', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);

// ---- shared state ---------------------------------------------------------
const bookmarksFile = new JsonFile(path.join(DATA, 'bookmarks.json'), []);
const sessionFile = new JsonFile(path.join(DATA, 'session.json'), { windows: [], bounds: null });
const downloadsFile = new JsonFile(path.join(DATA, 'downloads.json'), []);
const statsFile = new JsonFile(path.join(DATA, 'stats.json'), { blocked: 0 });
const tor = new Tor(VENDOR, path.join(DATA, 'tor'));
const wins = new Set();
const live = new Map(); // running downloads
const sessions = new Set();
const upgraded = new Set(), plainOk = new Set();
const askNext = new Set();
let vault, exit = null, privCount = 0, quitting = false, lastRates = null;

const ctx = {
  app, settings, wins, last: null, extensions: null, history: null,
  blocker: new Blocker({ bundled: path.join(VENDOR, 'engine'), cacheDir: DATA, settings: () => settings }),
  popupsAllowed: new Set(),
  get bookmarks() { return bookmarksFile.data; },
  barFolders: () => [...new Set(bookmarksFile.data.filter((b) => b.bar).map((b) => b.folder.split(' / ')[0]))],
  get session() { return session.defaultSession; },
  privateSession() { const s = session.fromPartition(`private-${++privCount}`); setupSession(s, true); return s; },
  windowBounds() { const b = sessionFile.data.bounds; return b ? { ...b } : { width: 1360, height: 860 }; },
  newWindow(o) { const w = new Win(ctx, o); wins.add(w); ctx.last = w; return w; },
  closed(w) { wins.delete(w); if (ctx.last === w) ctx.last = [...wins].pop() || null; if (w.priv) { const s = w.ses; sessions.delete(s); s.clearStorageData().catch(() => {}); s.clearCache().catch(() => {}); } },
  beforeClose(w) {
    if (!w.bw.isMinimized() && !w.bw.isFullScreen()) sessionFile.data.bounds = { ...w.bw.getNormalBounds(), maximized: w.bw.isMaximized() };
    if (!w.priv && [...wins].filter((x) => !x.priv).length === 1) saveSessionNow(); // last window: remember it
  },
  saveSession() { clearTimeout(ctx.st); ctx.st = setTimeout(saveSessionNow, 1000); },
  applyZone(wc) { zones.attach(wc, zone()); },
  applyWebRTC(wc) { wc.setWebRTCIPHandlingPolicy(rtcPolicy()); },
  askNext: (url) => askNext.add(url),
  saveSettings: () => settingsFile.save(),
  async keepIcon(wc, url) {
    const page = wc.getURL(), host = siteOf(page); if (!/^https?:/.test(page) || !host || !/^https?:/.test(url)) return;
    if (Date.now() - (ctx.history.icon(host)?.at || 0) < 7 * 864e5) return;
    try { const r = await wc.session.fetch(url, { credentials: 'omit' }), type = r.headers.get('content-type') || '', data = Buffer.from(await r.arrayBuffer()); if (r.ok && /^image\//.test(type) && data.length && data.length < 200e3) ctx.history.setIcon(host, type, data); } catch {}
  },
  countBlocked() { statsFile.data.blocked++; statsFile.save(); },
  searchUrl, resolve, netState, downloadState, loadFailed, panelFailed, youtubeVideo, toggleBookmark, burn, set: setSettings,
};

function saveSessionNow() {
  if (quitting === 'saved') return;
  if (!settings.forgetOnExit && ![...wins].some((w) => !w.priv && w.tabs.length)) return; // windows already closed and saved
  sessionFile.data.windows = settings.forgetOnExit ? [] : [...wins].filter((w) => !w.priv && w.tabs.length).map((w) => ({
    ws: w.ws, active: w.tabs.indexOf(w.current),
    tabs: w.tabs.map((t) => ({ url: t.url, title: t.title, favicon: t.favicon.length < 500 ? t.favicon : '', ws: t.ws, pinned: t.pinned })),
  }));
  sessionFile.save();
}
const pushAll = () => { for (const w of wins) { w.push(); if (w.overlayKind === 'shield') w.overlay.webContents.send('ui-event', 'net', netState()); } };
const shortcutBar = (bar) => ctx.last?.bar(bar);

// ---- address bar ----------------------------------------------------------
const ENGINES = {
  duckduckgo: ['DuckDuckGo', 'https://duckduckgo.com/?q='], google: ['Google', 'https://www.google.com/search?q='],
  bing: ['Bing', 'https://www.bing.com/search?q='], startpage: ['Startpage', 'https://www.startpage.com/sp/search?query='],
};
function searchUrl(q) { return (ENGINES[settings.engine] || ENGINES.duckduckgo)[1] + encodeURIComponent(q); }
function resolve(input) {
  const s = String(input || '').trim();
  if (!s) return null;
  if (/^(https?|vortax|chrome-extension):\/\//i.test(s) || s === 'about:blank' || /^view-source:https?:/i.test(s)) return s;
  if (!/\s/.test(s) && !/^[a-z][a-z0-9+.-]*:(?!\d)/i.test(s)) {
    const host = s.split(/[/?#]/)[0].replace(/:\d+$/, '');
    if (host === 'localhost' || /^\d{1,3}(\.\d{1,3}){3}$/.test(host)) return `http://${s}`;
    if (/^[^.\s]+(\.[^.\s]+)+$/.test(host) && (getDomain(host, { validHostname: false }) && /\.(\p{L}{2,}|xn--[a-z0-9-]+)$/u.test(host))) return `https://${s}`;
  }
  return searchUrl(s);
}

// ---- hidden connection ----------------------------------------------------
const YT_HOSTS = '*.youtube.com,youtube.com,youtu.be,*.googlevideo.com,*.ytimg.com,*.ggpht.com,*.youtube-nocookie.com,youtubei.googleapis.com';
const LOCAL = 'localhost,127.0.0.1,[::1],192.168.0.0/16,10.0.0.0/8,172.16.0.0/12';
const isLocal = (h) => /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|\[::1\])/.test(h) || h.endsWith('.localhost');

function parseProxy(text) {
  const m = String(text || '').trim().match(/^(?:(https?|socks4|socks5):\/\/)?(?:([^:@/\s]+):([^@/\s]+)@)?([a-z0-9.-]+|\[[0-9a-f:]+\]):(\d{1,5})\/?$/i);
  return m && +m[5] < 65536 ? { rule: `${(m[1] || 'http').toLowerCase()}://${m[4]}:${m[5]}`, user: m[2] && decodeURIComponent(m[2]), pass: m[3] && decodeURIComponent(m[3]) } : null;
}
function proxyConfig() {
  if (settings.mode === 'direct') return { mode: 'direct' };
  // A dead address on purpose when nothing is set: traffic stops, it never leaks.
  const rule = settings.mode === 'tor' ? `socks5://127.0.0.1:${tor.port}` : parseProxy(settings.proxy)?.rule || 'socks5://127.0.0.1:9';
  return { mode: 'fixed_servers', proxyRules: rule, proxyBypassRules: LOCAL + (settings.youtube === 'direct' ? ',' + YT_HOSTS : '') };
}
function eachPage(fn) { for (const w of wins) { for (const t of w.tabs) if (t.view) fn(t.view.webContents); for (const v of w.panels.values()) fn(v.webContents); } }
async function applyNetwork({ restart = false } = {}) {
  await tor.prepare();
  await Promise.all([...sessions].map((s) => s.setProxy(proxyConfig())));
  await app.setProxy(proxyConfig());
  await Promise.all([...sessions].map((s) => s.closeAllConnections()));
  eachPage(ctx.applyWebRTC);
  exit = null; applyZone();
  const opts = { country: settings.country, bridges: settings.bridges };
  if (settings.mode !== 'tor') tor.stop(); else if (restart) await tor.restart(opts); else await tor.start(opts);
  pushAll();
  if (settings.mode !== 'tor') { retryFailed(); checkExit(); }
}
function zone() { if (!settings.hideTimezone) return ''; if (settings.mode === 'direct') return exit?.zone || ''; return exit?.zone || zones.ZONES[settings.mode === 'tor' ? settings.country : ''] || 'UTC'; }
function applyZone() { const z = zone(); for (const w of wins) for (const v of [...w.tabs.map((t) => t.view), ...w.panels.values()]) if (v) zones.attach(v.webContents, z); }
function netState() {
  const base = { mode: settings.mode, youtube: settings.youtube, country: settings.country, exit, zone: zone() };
  if (settings.mode === 'direct') return { ...base, state: 'exposed' };
  if (settings.mode === 'proxy') return { ...base, state: parseProxy(settings.proxy) ? 'ready' : 'error', detail: parseProxy(settings.proxy) ? '' : 'No proxy address set' };
  return { ...base, state: tor.state, progress: tor.progress, detail: tor.detail };
}
async function checkExit() {
  const mode = settings.mode;
  try {
    const r = JSON.parse(await fetchText(mode === 'direct' ? 'https://api.ipify.org?format=json' : 'https://check.torproject.org/api/ip'));
    if (mode !== settings.mode) return exit;
    exit = { ip: r.IP || r.ip, tor: !!r.IsTor };
    {
      const g = JSON.parse(await fetchText(`https://ipwho.is/${encodeURIComponent(exit.ip)}`).catch(() => '{}'));
      if (g.success && mode === settings.mode) Object.assign(exit, { country: g.country, city: g.city, cc: g.country_code, lat: g.latitude, lon: g.longitude, zone: zones.valid(g.timezone?.id) ? g.timezone.id : undefined });
    }
  } catch { exit = null; }
  const at = exit?.city && `${exit.lat},${exit.lon}`; if (at && at !== checkExit.at) { checkExit.at = at; pageEvent('place'); }
  applyZone();
  pushAll();
  return exit;
}
function retryFailed() {
  for (const w of wins) {
    for (const t of w.tabs) if (t.failed && t.view) t.view.webContents.reload();
    for (const v of w.panels.values()) if (v.webContents.vxFailed) { v.webContents.vxFailed = false; v.webContents.reload(); }
  }
}
let wasReady = false;
tor.on('change', () => {
  if (tor.state === 'ready' && !wasReady) { retryFailed(); checkExit(); setTimeout(refreshFilters, 15000); }
  wasReady = tor.state === 'ready';
  pushAll();
  for (const w of wins) for (const t of w.tabs) if (t.failed && t.view) t.view.webContents.executeJavaScript(`window.__vxTor?.(${tor.progress})`).catch(() => {});
});
async function fetchText(url, ses = session.defaultSession) {
  const r = await ses.fetch(url, { credentials: 'omit', signal: AbortSignal.timeout(90000) });
  if (!r.ok) throw new Error(`${r.status} from ${hostOf(url)}`);
  return r.text();
}
function refreshFilters(force) { return ctx.blocker.refresh(fetchText, force === true).catch((e) => { console.error('filter update:', e.message); if (force === true) throw e; }); }

// ---- sessions -------------------------------------------------------------
const TRACK = /^(utm_\w+|fbclid|gclid|dclid|gbraid|wbraid|msclkid|yclid|igshid|mc_eid|_hsenc|_hsmi|vero_id|oly_enc_id|ttclid|twclid)$/;
function cleanUrl(url) {
  try { const u = new URL(url); const bad = [...u.searchParams.keys()].filter((k) => TRACK.test(k)); if (!bad.length) return url; bad.forEach((k) => u.searchParams.delete(k)); return u.href; } catch { return url; }
}
function pageOf(d) {
  const wc = d.webContents;
  if (!wc || wc.isDestroyed()) return d.referrer || '';
  if (d.resourceType === 'mainFrame') return d.url;
  return wc.getURL() || d.referrer || '';
}
function setupSession(ses, priv = false) {
  sessions.add(ses);
  ses.setProxy(proxyConfig()).catch(() => {});
  ses.setUserAgent(chromeUA, 'en-US,en');
  if (priv) ses.protocol.handle('vortax', serveUi);
  applyThrottle(ses);

  ses.webRequest.onBeforeRequest((d, cb) => {
    try {
      if (d.url.startsWith('vortax:') && d.resourceType !== 'mainFrame' && !/^vortax:/.test(pageOf(d)) && ![...wins].some((w) => [w.bw.webContents, w.overlay.webContents].includes(d.webContents))) { cb({ cancel: true }); return; } // sites may not probe VORTAX's own files
      if (d.resourceType === 'mainFrame') {
        let url = d.url;
        if (settings.stripTracking && d.method === 'GET') url = cleanUrl(url);
        const host = hostOf(url);
        if (settings.httpsFirst && url.startsWith('http://') && !isLocal(host) && !host.endsWith('.onion') && !plainOk.has(host)) { url = 'https' + url.slice(4); upgraded.add(host); }
        cb(url !== d.url ? { redirectURL: url } : {});
        return;
      }
      const hit = ctx.blocker.check(d.url, d.resourceType === 'webSocket' ? 'websocket' : d.resourceType, pageOf(d), d.id);
      if (!hit) { cb({}); return; }
      ctx.countBlocked();
      const wc = d.webContents;
      if (wc && !wc.isDestroyed() && wc.vxTab) { wc.vxTab.blocked++; wc.vxWin.push(); }
      cb(hit);
    } catch (e) { console.error('request filter:', e.message); cb({}); }
  });
  ses.webRequest.onBeforeSendHeaders((d, cb) => { d.requestHeaders['Sec-GPC'] = '1'; cb({ requestHeaders: d.requestHeaders }); });
  ses.webRequest.onHeadersReceived((d, cb) => {
    if (d.resourceType !== 'mainFrame' && d.resourceType !== 'subFrame') { cb({}); return; }
    let rule; try { rule = ctx.blocker.csp(d.url, d.resourceType, pageOf(d)); } catch {}
    if (!rule) { cb({}); return; }
    const h = { ...d.responseHeaders };
    const key = Object.keys(h).find((k) => k.toLowerCase() === 'content-security-policy') || 'content-security-policy';
    h[key] = [...(h[key] || []), rule]; // an extra policy only ever tightens the page's own
    cb({ responseHeaders: h });
  });

  const ALWAYS = new Set(['fullscreen', 'automatic-fullscreen', 'pointerLock', 'keyboardLock', 'clipboard-sanitized-write', 'screen-wake-lock', 'mediaKeySystem', 'speaker-selection', 'storage-access', 'top-level-storage-access', 'background-sync', 'background-fetch']);
  const ASK = { media: 'use your camera or microphone', notifications: 'send you notifications', geolocation: 'know your location', 'geolocation-approximate': 'know your approximate location', midi: 'use MIDI devices', midiSysex: 'control MIDI devices', 'clipboard-read': 'read your clipboard', 'display-capture': 'share your screen', 'idle-detection': 'know when you are away', 'window-management': 'manage windows on your screens', 'local-network-access': 'reach devices on your network', 'local-network': 'reach devices on your network', fileSystem: 'edit files on this computer', openExternal: 'open another app' };
  const originOf = (u) => { try { return new URL(u).origin; } catch { return ''; } };
  const known = (origin, p) => (priv ? undefined : settings.permissions[origin]?.[p]);
  ses.setPermissionCheckHandler((wc, p, origin) => {
    if (origin?.startsWith('chrome-extension://') || origin?.startsWith('vortax://')) return true;
    return ALWAYS.has(p) || known(originOf(origin), p) === true;
  });
  ses.setPermissionRequestHandler((wc, p, cb, d) => {
    const origin = originOf(d.requestingUrl || wc?.getURL());
    if (origin.startsWith('chrome-extension://')) { cb(true); return; }
    if (ALWAYS.has(p)) { cb(true); return; }
    if (p === 'display-capture' || p === 'media') { const rec = recorder.streamFor(wc, wins); if (rec) { cb(true); return; } }
    if (!ASK[p]) { cb(false); return; }
    if (p.startsWith('geolocation') && settings.mode !== 'direct') { cb(false); return; } // would undo the hidden IP
    const saved = known(origin, p);
    if (saved !== undefined && p !== 'openExternal' && p !== 'fileSystem') { cb(saved); return; }
    const win = wc?.vxWin; if (!win) { cb(false); return; }
    let what = ASK[p];
    if (p === 'media') { const t = d.mediaTypes || []; what = t.length === 2 ? 'use your camera and microphone' : t[0] === 'video' ? 'use your camera' : 'use your microphone'; }
    if (p === 'openExternal') what = `open an app (${String(d.externalURL).split(':')[0]}:)`;
    win.bar({ tab: wc.vxTab?.id, key: 'perm-' + p, text: `${hostOf(origin) || 'This page'} wants to ${what}`, buttons: [['Allow', 1], ['Block', 0]], done: (v) => {
      if (v !== null && !priv && p !== 'openExternal' && p !== 'fileSystem') { (settings.permissions[origin] ||= {})[p] = !!v; settingsFile.save(); }
      cb(!!v);
    } });
  });
  ses.setDisplayMediaRequestHandler(async (req, cb) => {
    const rec = req.frame && recorder.streamFor(webContents.fromFrame(req.frame), wins); if (rec) { cb(rec); return; }
    const sources = await desktopCapturer.getSources({ types: ['screen', 'window'] });
    let picked = false;
    Menu.buildFromTemplate([{ label: 'What do you want to share?', enabled: false }, { type: 'separator' }, ...sources.map((s) => ({ label: s.name.slice(0, 60), click: () => { picked = true; cb({ video: s }); } }))])
      .popup({ window: ctx.last?.bw, callback: () => setTimeout(() => { if (!picked) try { cb(null); } catch {} }, 100) });
  });
  ses.on('will-download', (_e, item, wc) => download(item, wc, priv));
}

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml' };
const CSP = "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' vortax: https: http: data: blob: crx:; media-src 'self' blob: data:; font-src 'self'; connect-src 'self' crx:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";
async function serveUi(req) {
  const u = new URL(req.url);
  if (u.hostname === 'icons') { const i = ctx.history.icon(decodeURIComponent(u.pathname.slice(1))); return i ? new Response(Buffer.from(i.data), { headers: { 'content-type': i.type, 'cache-control': 'max-age=600', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'" } }) : new Response('', { status: 404, headers: { 'cache-control': 'no-store' } }); }
  if (u.pathname === '/wallpaper') { try { return new Response(await fs.promises.readFile(path.join(DATA, 'wallpaper')), { headers: { 'cache-control': 'no-store' } }); } catch { return new Response('', { status: 404 }); } }
  const name = u.pathname === '/' ? (['shell', 'overlay', 'intro'].includes(u.hostname) ? `${u.hostname}.html` : 'page.html') : path.basename(u.pathname);
  try { return new Response(await fs.promises.readFile(path.join(UI, name)), { headers: { 'content-type': MIME[path.extname(name)] || 'application/octet-stream', 'content-security-policy': CSP } }); }
  catch { return new Response('Not found', { status: 404 }); }
}

// ---- load errors ----------------------------------------------------------
function errorScript(title, text, showTor) {
  return `(${(t, x, tor, pct) => {
    document.documentElement.innerHTML = '';
    document.title = t;
    const css = document.createElement('style');
    css.textContent = 'body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0b0a14;color:#eceaf6;font:16px/1.6 Bahnschrift,"Segoe UI",sans-serif}main{max-width:440px;padding:32px}h1{font-size:26px;font-weight:600;margin:0 0 8px}p{color:#a9a5c4;margin:0 0 22px}button{font:600 15px Bahnschrift,sans-serif;color:#0b0a14;background:#8b7bff;border:0;border-radius:9px;padding:11px 20px;cursor:pointer}i{display:block;height:4px;border-radius:4px;background:#211e36;overflow:hidden;margin-bottom:22px}b{display:block;height:100%;background:linear-gradient(90deg,#8b7bff,#5fd6ea);transition:width .4s}';
    const m = document.createElement('main'), h = document.createElement('h1'), p = document.createElement('p'), b = document.createElement('button');
    h.textContent = t; p.textContent = x; b.textContent = 'Try again'; b.onclick = () => location.reload();
    m.append(h, p);
    if (tor) { const i = document.createElement('i'), f = document.createElement('b'); f.style.width = pct + '%'; i.append(f); m.append(i); window.__vxTor = (n) => { f.style.width = n + '%'; }; }
    m.append(b); document.head.append(css); document.body.append(m);
  }})(${JSON.stringify(title)},${JSON.stringify(text)},${!!showTor},${tor.progress})`;
}
function explain(code, desc, host) {
  if (settings.mode === 'tor' && tor.state !== 'ready') return ['Hiding your connection', 'VORTAX is setting up your hidden route. This page opens by itself as soon as your IP is hidden.', true];
  if (settings.mode === 'proxy' && !parseProxy(settings.proxy)) return ['No proxy set', 'You chose to use your own proxy, but there is no address yet. Add it in Settings, or switch mode from the shield button. Nothing was sent.'];
  if (code <= -200 && code > -300) return ['This connection is not safe', `${host} did not prove who it is (${desc}). VORTAX stopped before sending anything.`];
  if (code === -105 || code === -137) return ['Site not found', `There is no site at ${host}. Check the address for typos.`];
  if (code === -106) return ['You are offline', 'Check your Wi-Fi or cable, then try again.'];
  if (code === -130 || code === -120 || code === -121) return ['The hidden route could not reach this site', settings.mode === 'tor' ? `${host} did not answer through the hidden route. Some sites refuse hidden visitors. Get a new IP from the shield button and try again.` : 'Your proxy did not answer. Check its address in Settings.'];
  if (code === -118 || code === -7) return ['This site took too long', `${host} did not answer in time.`];
  return ['This page did not load', `${host} could not be opened (${desc || code}).`];
}
function loadFailed(win, t, code, desc, url) {
  const host = hostOf(url);
  const [title, text, showTor] = explain(code, desc, host);
  t.title = title; t.url = url;
  t.view?.setBackgroundColor('#0b0a14');
  t.view?.webContents.executeJavaScript(errorScript(title, text, showTor)).catch(() => {});
  if (!showTor && url.startsWith('https:') && upgraded.has(host) && !plainOk.has(host)) {
    win.bar({ tab: t.id, key: 'plain', text: `${host} may not support encryption. Others on the route could read this page.`, buttons: [['Open it anyway', 1]], done: (v) => { if (v) { plainOk.add(host); t.view?.webContents.loadURL('http' + url.slice(5)).catch(() => {}); } } });
  }
  win.push();
}
function panelFailed(wc, code) { wc.vxFailed = true; const [a, b, c] = explain(code, '', hostOf(wc.getURL())); wc.executeJavaScript(errorScript(a, b, c)).catch(() => {}); }

// ---- YouTube --------------------------------------------------------------
async function youtubeVideo(t, id) {
  const win = [...wins].find((w) => w.tabs.includes(t));
  if (settings.mode !== 'direct' && settings.youtube === 'ask' && win) {
    win.bar({ tab: t.id, key: 'yt', sticky: true, text: 'YouTube is slow and often blocked when hidden. How should it connect?', buttons: [['Fast (YouTube sees my IP)', 'direct'], ['Stay hidden', 'hidden']], done: (v) => { if (v) { setSettings({ youtube: v }); t.view?.webContents.reload(); } } });
  }
  if (t.segFor === id && t.segs) { sendSegments(t, id); return; }
  if (t.segFor === id) return;
  t.segFor = id; t.segs = null;
  if (settings.yt.sponsor) try { t.segs = await yt.sponsorSegments((u) => fetchText(u), id); sendSegments(t, id); } catch (e) { if (/^404/.test(e.message)) t.segs = []; else t.segFor = null; }
  if (settings.yt.dislikes) try { const r = JSON.parse(await fetchText(`https://returnyoutubedislikeapi.com/votes?videoId=${encodeURIComponent(id)}`)); setTimeout(() => t.view?.webContents.executeJavaScript(`window.__vtx?.dislikes(${Number(r.dislikes) || 0})`).catch(() => {}), 2500); } catch {}
}
function sendSegments(t, id) { t.view?.webContents.executeJavaScript(`window.__vtx?.segments(${JSON.stringify(id)},${JSON.stringify(t.segs)})`).catch(() => {}); }

// ---- downloads ------------------------------------------------------------
function download(item, wc, priv) {
  const url = item.getURL();
  const name = path.basename(item.getFilename().replace(/[\\/:*?"<>|]/g, '_')) || 'download';
  const dir = settings.downloadDir && fs.existsSync(settings.downloadDir) ? settings.downloadDir : app.getPath('downloads');
  if (settings.askDownload || askNext.delete(url)) item.setSaveDialogOptions({ defaultPath: path.join(dir, name) });
  else {
    const { name: stem, ext } = path.parse(name);
    let file = path.join(dir, name);
    for (let i = 1; fs.existsSync(file) || [...live.values()].some((d) => d.rec.file === file); i++) file = path.join(dir, `${stem} (${i})${ext}`);
    item.setSavePath(file);
  }
  const rec = { id: Date.now() + Math.random(), url, name, file: item.getSavePath(), size: item.getTotalBytes(), got: 0, state: 'running', at: Date.now(), priv };
  live.set(rec.id, { rec, item });
  downloadsFile.data.unshift(rec); if (downloadsFile.data.length > 300) downloadsFile.data.length = 300;
  let tick = 0;
  item.on('updated', (_e, state) => {
    rec.got = item.getReceivedBytes(); rec.size = item.getTotalBytes(); rec.file = item.getSavePath(); rec.name = path.basename(rec.file) || name;
    rec.state = state === 'interrupted' ? 'interrupted' : item.isPaused() ? 'paused' : 'running'; rec.speed = item.getCurrentBytesPerSecond();
    if (Date.now() - tick > 300) { tick = Date.now(); pushAll(); pageEvent('downloads'); }
  });
  item.once('done', (_e, state) => { rec.got = item.getReceivedBytes(); rec.file = item.getSavePath(); rec.name = path.basename(rec.file) || name; rec.state = state === 'completed' ? 'done' : state; live.delete(rec.id); saveDownloads(); pushAll(); pageEvent('downloads');
    if (state === 'completed') (wc?.vxWin || ctx.last)?.send('sound', 'done');
    if (state === 'completed' && !priv && /\.crx$/i.test(rec.name)) (wc?.vxWin || ctx.last)?.bar({ tab: wc?.vxTab?.id, text: `Install the extension ${rec.name}?`, buttons: [['Install', 1], ['No', 0]], done: (v) => { if (v) installFile(ctx.last, rec.file).then((x) => x?.error && ctx.last.bar({ text: x.error, buttons: [] })); } }); });
  pushAll();
}
function saveDownloads() { const all = downloadsFile.data; const keep = all.filter((d) => !d.priv); downloadsFile.data = keep; downloadsFile.flush(); downloadsFile.data = all; }
function downloadState() { const l = [...live.values()].filter((d) => d.rec.state === 'running'); const size = l.reduce((a, d) => a + d.rec.size, 0); return { active: live.size, progress: size ? l.reduce((a, d) => a + d.rec.got, 0) / size : 0 }; }

// ---- actions --------------------------------------------------------------
function setSettings(patch) {
  const before = { ...settings };
  for (const k of Object.keys(patch)) if (k in DEFAULTS && k !== 'permissions') settings[k] = k === 'yt' || k === 'home' ? { ...settings[k], ...patch[k] } : patch[k];
  settingsFile.save();
  const changed = (...ks) => ks.some((k) => k in patch && before[k] !== settings[k]);
  if (changed('mode', 'proxy', 'youtube', 'country', 'bridges')) applyNetwork({ restart: settings.mode === 'tor' && changed('country', 'bridges') }).catch((e) => console.error('network:', e));
  if (changed('cookieBanners')) ctx.blocker.load();
  if (changed('hideTimezone')) applyZone();
  if (changed('directCalls')) eachPage(ctx.applyWebRTC);
  const flip = Object.values(patch.yt || patch).find((v) => typeof v === 'boolean'); if (flip != null) ctx.last?.send('sound', flip ? 'on' : 'off');
  if (patch.yt) for (const w of wins) for (const t of w.tabs) if (t.view && yt.isYouTube(t.url)) { t.view.webContents.executeJavaScript(yt.script(settings.yt)).catch(() => {}); if (patch.yt.sponsor && t.video) { t.segFor = null; youtubeVideo(t, t.video); } if (patch.yt.sponsor === false) t.view.webContents.executeJavaScript(`window.__vtx?.segments(${JSON.stringify(t.video)},[])`).catch(() => {}); }
  if (changed('netLimit')) sessions.forEach(applyThrottle);
  if (changed('ramLimit', 'gameMode', 'sleepMinutes')) governor();
  pushAll(); pageEvent('settings', publicSettings());
}
function applyThrottle(ses) { if (settings.netLimit > 0) ses.enableNetworkEmulation({ downloadThroughput: settings.netLimit * 125000, uploadThroughput: settings.netLimit * 125000 }); else if (ses.vxThrottled) ses.disableNetworkEmulation(); ses.vxThrottled = settings.netLimit > 0; }
function toggleBookmark(win) {
  const c = win.current; if (!c || !/^(https?|chrome-extension):/.test(c.url)) return;
  const l = bookmarksFile.data, i = l.findIndex((b) => b.url === c.url);
  if (i >= 0) l.splice(i, 1); else l.push({ url: c.url, title: c.title, favicon: /^https?:/.test(c.favicon) ? c.favicon : '', folder: 'bar' });
  bookmarksFile.save(); pushAll(); pageEvent('bookmarks');
}
const pruneIcons = () => ctx.history.pruneIcons(bookmarksFile.data.map((b) => siteOf(b.url)));
async function clearData({ history = false, cookies = false, cache = false, downloads = false }, since = 0) {
  const s = session.defaultSession;
  if (history) { ctx.history.clear(since); settings.players = {}; settingsFile.save(); pruneIcons(); for (const w of wins) w.closed = []; }
  if (cookies) { await s.clearStorageData(); await s.clearAuthCache(); }
  if (cache) { await s.clearCache(); await s.clearCodeCaches({}); await s.clearHostResolverCache(); }
  if (downloads) { downloadsFile.data = downloadsFile.data.filter((d) => live.has(d.id)); saveDownloads(); }
}
async function burn(win) {
  if (!await win.ask({ icon: 'fire', danger: true, title: 'Burn this session?', text: 'This closes every tab, signs you out everywhere, erases history, cookies and cache, and gets a new hidden IP. Bookmarks, passwords and extensions stay. It cannot be undone.', yes: 'Burn it' })) return;
  for (const w of [...wins]) {
    const keep = w.open(NEWTAB);
    for (const t of [...w.tabs]) if (t !== keep) { const v = t.view; w.tabs.splice(w.tabs.indexOf(t), 1); t.wc = null; if (v) { w.bw.contentView.removeChildView(v); v.webContents.close(); } }
    for (const p of [...w.panels.keys()]) w.closePanel(p);
    w.closed = []; w.split = null; w.push(); w.layout();
  }
  await clearData({ history: true, cookies: true, cache: true, downloads: true });
  if (settings.mode === 'tor' && tor.state === 'ready') await newIdentity().catch(() => {});
  saveSessionNow();
  win.send('burned');
}
async function newIdentity() { await tor.newIdentity(); await Promise.all([...sessions].map((s) => s.closeAllConnections())); exit = null; pushAll(); await new Promise((r) => setTimeout(r, 1500)); return checkExit(); }

const sources = () => findSources(app.getPath('appData'), process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'));
const sourceOf = (id) => sources().find((s) => s.id === id); // pages can only name a profile that was detected
async function importFrom(win, { id, cookies = true } = {}) {
  const src = sourceOf(id); if (!src) return { error: 'That browser is no longer on this computer.' };
  const data = readProfile(src);
  const have = new Set(bookmarksFile.data.map((b) => b.url + '\n' + b.folder));
  const fresh = data.bookmarks.filter((b) => { const k = b.url + '\n' + b.folder; if (have.has(k)) return false; have.add(k); return true; });
  bookmarksFile.data.push(...fresh); bookmarksFile.flush();
  const before = ctx.history.count();
  ctx.history.import(data.history);
  const out = { bookmarks: fresh.length, bookmarksFound: data.bookmarks.length, history: ctx.history.count() - before, historyFound: data.history.length, tabs: 0, tabsFound: data.tabs.length, icons: ctx.history.importIcons(data.icons), extras: [], where: '', stale: data.stale, errors: data.errors };
  const x = data.extras, had = new Set(Object.keys(settings.zooms));
  const engine = Object.entries(ENGINES).find(([, [, url]]) => siteOf(url) === siteOf(x.search || ''))?.[0];
  if (engine && settings.engine === DEFAULTS.engine && engine !== settings.engine) { settings.engine = engine; out.extras.push(`${ENGINES[engine][0]} as your search engine`); }
  if (x.downloads && !settings.downloadDir && fs.existsSync(x.downloads) && path.resolve(x.downloads) !== app.getPath('downloads')) { settings.downloadDir = x.downloads; out.extras.push('your download folder'); }
  for (const [h, f] of Object.entries(x.zooms || {})) settings.zooms[h] ??= f;
  const zoomed = Object.keys(settings.zooms).length - had.size; if (zoomed) out.extras.push(`the zoom level of ${zoomed} sites`);
  if (data.tabs.length) {
    // An untouched window takes the tabs itself; otherwise they get their own workspace.
    const fresh = win.inWs().every((t) => /^vortax:/.test(t.url)) && !win.inWs('imported').length, ws = fresh ? win.ws : 'imported';
    if (!fresh && !settings.workspaces.some((w) => w.id === 'imported')) settings.workspaces.push({ id: 'imported', name: 'Imported', icon: 'inbox' });
    const open = new Set(win.tabs.map((t) => t.url));
    for (const t of data.tabs) if (!open.has(t.url)) { open.add(t.url); win.open(t.url, { ws, title: t.title, pinned: !!t.pinned, asleep: true, background: true }); out.tabs++; }
    out.where = fresh ? 'here' : 'workspace'; ctx.saveSession();
  }
  settingsFile.save();
  if (cookies && !win.priv) out.signins = await importCookies(src);
  pushAll(); pageEvent('bookmarks');
  return out;
}
// Sign-ins (cookies) go straight into VORTAX's session, so sites stay logged in.
async function importCookies(src) {
  const r = readCookies(src);
  if (r.error === 'locked') return { locked: true };
  if (r.error) return { error: r.error };
  const ses = session.defaultSession;
  let ok = 0;
  // Clear what an earlier import left under the same names first, or a site is sent both.
  for (let i = 0; i < r.cookies.length; i += 200) await Promise.allSettled(r.cookies.slice(i, i + 200).map((c) => ses.cookies.remove(c.url, c.name)));
  for (let i = 0; i < r.cookies.length; i += 200) {
    const batch = await Promise.allSettled(r.cookies.slice(i, i + 200).map((c) => ses.cookies.set(c)));
    ok += batch.filter((b) => b.status === 'fulfilled').length;
  }
  return { ok, total: r.total, appBound: r.appBound };
}
async function importPasswords(win) {
  if (vault.locked) return { error: 'The password file belongs to another Windows account.' };
  const r = await dialog.showOpenDialog(win.bw, { title: 'Choose the exported passwords file', filters: [{ name: 'Passwords (CSV)', extensions: ['csv'] }], properties: ['openFile'] });
  if (r.canceled) return null;
  let list; try { list = readPasswords(await fs.promises.readFile(r.filePaths[0], 'utf8')); list.forEach((p) => vault.put(p)); vault.flush(); } catch (e) { return { error: e.message }; }
  const yes = await win.ask({ icon: 'trash', danger: true, title: 'Delete the exported file?', text: `${list.length} passwords imported. Anyone who opens this file can read them all:\n${r.filePaths[0]}\n\nVORTAX has its own encrypted copy. Deleting is permanent.`, yes: 'Delete file', no: 'Keep it' });
  let deleted = false; if (yes) try { await fs.promises.unlink(r.filePaths[0]); deleted = true; } catch {}
  return { count: list.length, deleted };
}

// ---- resource control -----------------------------------------------------
function metrics() {
  const all = app.getAppMetrics();
  const mem = (m) => (m.memory.privateBytes || m.memory.workingSetSize) / 1024;
  const byPid = new Map(all.map((m) => [m.pid, m]));
  const tabs = [];
  for (const w of wins) for (const t of w.tabs) if (t.view) { const m = byPid.get(t.view.webContents.getOSProcessId()); if (m) tabs.push({ id: t.id, title: t.title, favicon: t.favicon, ram: Math.round(mem(m)), cpu: +(m.cpu.percentCPUUsage).toFixed(1), active: t.id === w.active, win: w.bw.id }); }
  return { ram: Math.round(all.reduce((a, m) => a + mem(m), 0)), cpu: +all.reduce((a, m) => a + m.cpu.percentCPUUsage, 0).toFixed(1), total: Math.round(os.totalmem() / 1048576), free: Math.round(os.freemem() / 1048576), tabs: tabs.sort((a, b) => b.cpu * 40 + b.ram - a.cpu * 40 - a.ram).slice(0, 30), sleeping: [...wins].reduce((a, w) => a + w.tabs.filter((t) => !t.view).length, 0) };
}
function governor() {
  const idle = [...wins].flatMap((w) => w.tabs.filter((t) => t.view && !w.onScreen(t.id) && !t.audible).map((t) => ({ w, t }))).sort((a, b) => a.t.used - b.t.used);
  const old = settings.sleepMinutes * 60000;
  for (const { w, t } of idle) if (settings.gameMode || (old && Date.now() - t.used > old)) w.sleep(t);
  if (settings.ramLimit) {
    const m = app.getAppMetrics();
    let over = m.reduce((a, x) => a + (x.memory.privateBytes || x.memory.workingSetSize) / 1024, 0) - settings.ramLimit;
    for (const { w, t } of idle) { if (over <= 0) break; if (!t.view) continue; const x = m.find((p) => p.pid === t.view.webContents.getOSProcessId()); if (w.sleep(t) && x) over -= (x.memory.privateBytes || x.memory.workingSetSize) / 1024; }
  }
  const want = settings.gameMode ? os.constants.priority.PRIORITY_BELOW_NORMAL : os.constants.priority.PRIORITY_NORMAL;
  if (settings.gameMode || governor.lowered) for (const p of app.getAppMetrics()) if (p.type === 'Tab') try { os.setPriority(p.pid, want); } catch {}
  governor.lowered = settings.gameMode;
}

// ---- messages from the frame ----------------------------------------------
function suggest(q) {
  const out = [], seen = new Set();
  const push = (x) => { if (out.length < 8 && !seen.has(x.url)) { seen.add(x.url); out.push(x); } };
  const s = q.trim(); if (!s) return out;
  const direct = resolve(s), isUrl = !direct.startsWith(searchUrl(''));
  if (isUrl) push({ kind: 'go', url: direct, title: s });
  const l = s.toLowerCase();
  for (const w of wins) for (const t of w.tabs) if (out.length < 3 && w === ctx.last && t.id !== w.active && (t.title + t.url).toLowerCase().includes(l)) push({ kind: 'tab', id: t.id, url: t.url, title: t.title, favicon: t.favicon });
  const score = (u, t) => { const h = hostOf(u).replace(/^www\./, ''); return h.startsWith(l) ? 3 : h.includes(l) ? 2 : t.toLowerCase().startsWith(l) ? 1 : 0; };
  const pool = [...bookmarksFile.data.filter((b) => (b.title + b.url).toLowerCase().includes(l)).map((b) => ({ kind: 'star', url: b.url, title: b.title, n: 5 })), ...(ctx.last?.priv ? [] : ctx.history.suggest(s)).map((h) => ({ kind: 'past', url: h.url, title: h.title, n: Math.min(20, h.visits) }))];
  pool.sort((a, b) => score(b.url, b.title) * 30 + b.n - score(a.url, a.title) * 30 - a.n).slice(0, isUrl ? 5 : 6).forEach(push);
  const search = { kind: 'search', url: searchUrl(s), title: s, engine: (ENGINES[settings.engine] || ENGINES.duckduckgo)[0] };
  if (isUrl) push(search); else out.unshift(search);
  return out.slice(0, 8);
}
const siteLogins = (url) => { const d = getDomain(url) || hostOf(url); return vault.items.filter((i) => (getDomain(i.origin) || hostOf(i.origin)) === d && (i.origin.startsWith('https:') ? url.startsWith('https:') : true)); };

const ui = {
  ready: (w) => { w.push(); if (!w.intro && w.current?.url === NEWTAB) w.address(); },
  height: (w, h) => { if (Number.isFinite(h)) { w.top = Math.max(40, Math.min(260, Math.round(h))); w.layout(); } },
  select: (w, id) => w.select(id), close: (w, id) => w.close(id), new: (w) => { w.open(); }, move: (w, { id, before }) => w.move(id, before), tabMenu: (w, id) => w.tabMenu(id),
  back: (w) => w.back(), forward: (w) => w.forward(), reload: (w) => w.reload(), stop: (w) => w.wc?.stop(), home: (w) => w.go(NEWTAB),
  go: (w, { text, newTab }) => { w.hideOverlay(); w.go(text, { newTab }); },
  pick: (w, x) => { w.hideOverlay(); if (x.kind === 'tab') w.select(x.id); else w.go(x.url, { newTab: x.newTab }); },
  suggest: (w, { q, rect }) => { const items = suggest(q); if (items.length) w.showOverlay('suggest', rect, { items, sel: 0 }); else w.hideOverlay(); return items; },
  suggestSel: (w, sel) => { w.overlay.webContents.send('ui-event', 'sel', sel); },
  overlay: (w, { kind, rect }) => { // a click on its button has just closed it by taking the focus: that click meant close
    if (w.overlayKind === kind || (w.blurred?.kind === kind && Date.now() - w.blurred.at < 500)) { w.blurred = null; w.hideOverlay(); return; }
    w.showOverlay(kind, rect, { metrics: kind === 'control' ? metrics() : undefined, split: kind === 'split' ? w.splitInfo() : undefined, tab: kind === 'record' ? { title: w.current.title, url: w.current.url } : undefined, net: netState(), settings: publicSettings(), host: hostOf(w.current?.url || ''), adblock: ctx.blocker.isOn(w.current?.url || ''), blocked: w.current?.blocked || 0, total: statsFile.data.blocked, priv: w.priv, extensions: kind === 'extensions' && !w.priv ? extensionList() : undefined });
  },
  // What a workspace holds, shown while the mouse rests on its button. It never takes the keyboard.
  peek: (w, { id, rect }) => { if (w.overlayKind && w.overlayKind !== 'tabs') return; clearTimeout(w.peekTimer); const ws = settings.workspaces.find((x) => x.id === id); if (ws) w.showOverlay('tabs', rect, { ws, settings: publicSettings() }); },
  peekKeep: (w) => clearTimeout(w.peekTimer), peekEnd: (w) => { clearTimeout(w.peekTimer); w.peekTimer = setTimeout(() => { if (w.overlayKind === 'tabs') w.hideOverlay(); }, 240); },
  wsTabs: (w, id) => w.wsTabs(id),
  wsMenu: (w, id) => { w.hideOverlay(); const ws = settings.workspaces.find((x) => x.id === id), n = w.inWs(id).length; if (!ws) return; Menu.buildFromTemplate([{ label: ws.name, enabled: false }, { label: 'New tab here', click: () => w.open(NEWTAB, { ws: id }) }, { type: 'separator' }, { label: n === 1 ? 'Close its tab' : `Close all ${n} tabs`, enabled: n > 0, click: () => w.closeAll(id) }]).popup({ window: w.bw }); },
  splitInfo: (w) => w.splitInfo(), splitAdd: (w, id) => { w.addSplit(id ?? w.open(NEWTAB, { background: true }).id); return w.splitInfo(); }, splitDrop: (w, id) => { w.dropSplit(id); return w.splitInfo(); }, arrange: (w, how) => { w.arrange(how); return w.splitInfo(); },
  recSources: (w) => recorder.sources(w), recStart: (w, o) => recorder.start(w, o), recOpen: (w, ext) => recorder.open(w, ext), recChunk: (w, data) => recorder.chunk(w, data), recEnd: (w) => recorder.end(w),
  overlaySize: (w, h) => w.overlaySize(h), hideOverlay: (w) => w.hideOverlay(), asked: (w, yes) => { w.asking?.(yes === true); },
  star: (w) => toggleBookmark(w), openUrl: (w, { url, newTab }) => w.go(url, { newTab }), show: (w, p) => { w.hideOverlay(); w.show(p); },
  extOpen: (w, id) => { w.hideOverlay(); if (!w.priv && extensionList().some((x) => x.id === id)) w.send('ext-open', id); },
  extPin: (w, id) => { const h = settings.extHidden; setSettings({ extHidden: h.includes(id) ? h.filter((x) => x !== id) : [...h, id] }); return extensionList(); },
  extRemove: (w, id) => { w.hideOverlay(); return removeExtension(w, id); },
  extMenu: (w, { id, x, y }) => extensionMenu(w, id)?.popup({ window: w.bw, x: Math.round(x), y: Math.round(y) }),
  panelWidth: (w, { name, width }) => w.panelWidth(name, width),
  moreMarks: (w, { marks, folders, x, y }) => Menu.buildFromTemplate(moreMarks(w, marks, folders)).popup({ window: w.bw, x: Math.round(x), y: Math.round(y) }),
  folderMenu: (w, { name, x, y }) => folderMenu(w, name).popup({ window: w.bw, x: Math.round(x), y: Math.round(y) }),
  bookmarkMenu: (w, url) => { Menu.buildFromTemplate([{ label: 'Open in new tab', click: () => w.open(url) }, { label: 'Remove from bar', click: () => { bookmarksFile.data = bookmarksFile.data.filter((b) => !(b.url === url && b.folder === 'bar')); bookmarksFile.save(); pushAll(); pageEvent('bookmarks'); } }]).popup({ window: w.bw }); },
  answer: (w, { id, value }) => w.answer(id, value),
  find: (w, { text, forward = true, next = false }) => { if (text) w.wc?.findInPage(text, { forward, findNext: !next }); else w.wc?.stopFindInPage('clearSelection'); },
  findStop: (w) => { w.wc?.stopFindInPage('keepSelection'); w.wc?.focus(); },
  workspace: (w, id) => w.workspace(id), panel: (w, name) => w.togglePanel(name), panelMenu: (w, name) => { Menu.buildFromTemplate([{ label: 'Reload', enabled: w.panels.has(name), click: () => w.panels.get(name).webContents.reload() }, { label: 'Close the other panels', visible: w.shownPanels.length > 1 && w.shownPanels.includes(name), click: () => { w.shownPanels = [name]; w.layout(); w.push(); } }, { label: 'Normal width', enabled: !!settings.panelWidths[name], click: () => { delete settings.panelWidths[name]; settingsFile.save(); w.layout(); } }, { label: 'Open as tab', click: () => w.open(PANELS[name]) }, { label: 'Close', enabled: w.panels.has(name), click: () => w.closePanel(name) }, { label: 'Remove from sidebar', click: () => { w.closePanel(name); setSettings({ panels: settings.panels.filter((p) => p !== name) }); } }]).popup({ window: w.bw }); },
  split: (w) => w.toggleSplit(), snapshot: (w) => w.snapshot(), pip: (w) => w.pip(), burn: (w) => { w.hideOverlay(); burn(w); },
  set: (_w, patch) => { setSettings(patch); return publicSettings(); },
  zoomReset: (w) => w.zoom(0),
  site: (w) => { const h = hostOf(w.current?.url || ''); if (!h) return; const d = h.replace(/^www\./, ''); const off = settings.adblockOff.filter((x) => !(h === x || h.endsWith('.' + x))); if (off.length === settings.adblockOff.length) off.push(d); setSettings({ adblockOff: off }); w.wc?.reload(); },
  newIp: async () => { if (tor.state !== 'ready') return null; return newIdentity(); }, checkIp: () => checkExit(),
  metrics: () => metrics(), kill: (w, id) => { for (const x of wins) { const t = x.tab(id); if (t) { if (!x.sleep(t)) x.close(id); } } return metrics(); },
  yt: (w, { name, value }) => w.youtube(name, value), player: (w, { name, value }) => w.player(name, value), playerSet: (w, p) => w.playerSet(p),
  login: (w) => { const l = siteLogins(w.current?.url || ''); if (!l.length) return; const fill = (i) => { const wc = w.wc; if (wc && siteLogins(wc.getURL()).includes(i)) wc.send('pw-fill', { user: i.user, pass: i.pass }); }; if (l.length === 1) fill(l[0]); else Menu.buildFromTemplate(l.map((i) => ({ label: `${i.user || '(no name)'}  ${hostOf(i.origin)}`, click: () => fill(i) }))).popup({ window: w.bw }); },
  menu: (w, { x, y }) => Menu.buildFromTemplate([
    { label: 'New tab', accelerator: 'Ctrl+T', click: () => w.open() }, { label: 'New window', accelerator: 'Ctrl+N', click: () => ctx.newWindow().open() }, { label: 'New private window', accelerator: 'Ctrl+Shift+N', click: () => ctx.newWindow({ priv: true }).open() }, { type: 'separator' },
    { label: 'History', accelerator: 'Ctrl+H', click: () => w.show('history') }, { label: 'Bookmarks', click: () => w.show('bookmarks') }, { label: 'Downloads', accelerator: 'Ctrl+J', click: () => w.show('downloads') }, { label: 'Extensions', click: () => w.show('extensions') }, { label: 'Passwords', click: () => w.show('passwords') }, { type: 'separator' },
    { label: 'Find in page', accelerator: 'Ctrl+F', click: () => { w.bw.webContents.focus(); w.send('find'); } }, { label: 'Split view', accelerator: 'Ctrl+Shift+E', click: () => w.toggleSplit() }, { label: 'Arrange split view...', click: () => w.send('tool', 'splitter') }, { label: 'Record the screen...', click: () => w.send('tool', 'record') }, { label: 'Snapshot', accelerator: 'Ctrl+Shift+S', click: () => w.snapshot() }, { label: 'Pop out video', accelerator: 'Alt+P', click: () => w.pip() }, { label: 'Zoom in', accelerator: 'Ctrl+=', click: () => w.zoom(1) }, { label: 'Zoom out', accelerator: 'Ctrl+-', click: () => w.zoom(-1) }, { label: 'Print...', accelerator: 'Ctrl+P', click: () => w.wc?.print() }, { type: 'separator' },
    { label: 'Burn this session...', accelerator: 'Ctrl+Shift+Delete', click: () => burn(w) }, { label: 'Settings', click: () => w.show('settings') }, { label: 'Exit', click: () => app.quit() },
  ].map((i) => ({ registerAccelerator: false, ...i }))).popup({ window: w.bw, x: Math.round(x), y: Math.round(y) }),
};
const menuText = (s) => s.slice(0, 60).replace(/&/g, '&&');
function markItem(w, b) {
  const i = ctx.history.icon(siteOf(b.url)), n = i && /png|jpe?g/.test(i.type) ? nativeImage.createFromBuffer(Buffer.from(i.data)) : null;
  return { label: menuText(b.title || b.url), icon: !n || n.isEmpty() ? undefined : n.resize({ width: 16, height: 16 }), click: (_i, _w, e) => w.go(b.url, { newTab: e.ctrlKey }) };
}
// What did not fit on the bookmarks bar: the bar shows the first `marks` bookmarks and `folders` folders.
function moreMarks(w, marks, folders) {
  return [...bookmarksFile.data.filter((b) => b.folder === 'bar').slice(marks).map((b) => markItem(w, b)), ...ctx.barFolders().slice(folders).map((f) => ({ label: menuText(f), submenu: folderMenu(w, f) })), { type: 'separator' }, { label: 'All bookmarks', click: () => w.show('bookmarks') }];
}
function folderMenu(w, name) {
  const build = (at) => {
    const all = bookmarksFile.data.filter((b) => b.bar), subs = [...new Set(all.filter((b) => b.folder.startsWith(at + ' / ')).map((b) => b.folder.slice(at.length + 3).split(' / ')[0]))];
    const mine = all.filter((b) => b.folder === at);
    return [...subs.map((s) => ({ label: s.replace(/&/g, '&&'), submenu: build(`${at} / ${s}`) })), ...mine.map((b) => markItem(w, b)), ...(mine.length > 1 ? [{ type: 'separator' }, { label: `Open all ${mine.length} in new tabs`, click: () => mine.forEach((b) => w.open(b.url, { background: true, asleep: mine.length > 8 })) }] : [])];
  };
  return Menu.buildFromTemplate(build(name));
}
ipcMain.handle('ui', (e, cmd, arg) => {
  const w = [...wins].find((x) => !x.gone && (e.sender === x.bw.webContents || e.sender === x.overlay.webContents));
  if (!w || !Object.hasOwn(ui, cmd) || !e.senderFrame?.url.startsWith('vortax://')) throw new Error('Refused');
  return ui[cmd](w, arg);
});

// ---- messages from VORTAX's own pages ---------------------------------------
function publicSettings() { const { permissions, ...s } = settings; return s; }
function pageEvent(name, data) { for (const w of wins) for (const t of w.tabs) if (t.view && /^vortax:/.test(t.url)) t.view.webContents.send('page-event', name, data); }
// An address the user typed for a shortcut; words that would become a search do not count.
const siteUrl = (s) => { const u = resolve(s); return u && /^https?:/.test(u) && (/^https?:/i.test(String(s).trim()) || !u.startsWith(searchUrl(''))) ? u : null; };
const isDial = (url) => bookmarksFile.data.find((b) => b.folder === 'dial' && b.url === url);
// Weather and news are kept for 15 minutes, so opening tabs does not ask again each time.
const feeds = new Map();
async function feed(key, get) {
  const old = feeds.get(key); if (old && Date.now() - old.at < 15 * 60e3) return old.data;
  const data = get(); feeds.set(key, { at: Date.now(), data }); if (feeds.size > 20) feeds.delete(feeds.keys().next().value);
  return data.catch(() => { feeds.delete(key); return null; });
}
async function homeLive() {
  const h = settings.home, n = netState();
  const place = h.place || (exit?.city && Number.isFinite(exit.lat) ? { name: exit.city, area: exit.country, cc: exit.cc, lat: exit.lat, lon: exit.lon, zone: exit.zone } : null);
  if (n.state === 'connecting' || n.state === 'off') return { place, waiting: true };
  const country = homeFeeds.EDITIONS[h.newsCountry] ? h.newsCountry : homeFeeds.EDITIONS[place?.cc] ? place.cc : 'US';
  const [weather, news] = await Promise.all([
    h.weather && place && feed(`w ${place.lat} ${place.lon}`, () => homeFeeds.weather(fetchText, place)),
    h.news && feed(`n ${country} ${h.newsTopic}`, () => homeFeeds.news(fetchText, { country, topic: h.newsTopic })),
  ]);
  return { place, weather, news, country };
}
const pages = {
  settings: () => ({ settings: publicSettings(), engines: Object.entries(ENGINES).map(([id, [name]]) => ({ id, name })), panels: Object.keys(PANELS), version: app.getVersion(), chrome: process.versions.chrome, filters: ctx.blocker.updated, net: netState(), restart: bootDark !== settings.forceDark, permissions: Object.entries(settings.permissions).flatMap(([o, p]) => Object.entries(p).map(([k, v]) => ({ origin: o, name: k, allow: v }))) }),
  set: (_w, patch) => { setSettings(patch); },
  update: (_w, act) => { if (act === 'check') ctx.checkUpdate?.(); if (act === 'restart' && updateState.state === 'ready') restartToUpdate(); return canUpdate() ? updateState : null; },
  validProxy: (_w, t) => !!parseProxy(t),
  forgetPermission: (_w, { origin, name }) => { delete settings.permissions[origin]?.[name]; settingsFile.save(); },
  updateFilters: async () => { try { await refreshFilters(true); return { at: ctx.blocker.updated }; } catch (e) { return { error: e.message }; } },
  wallpaper: async (w) => { const r = await dialog.showOpenDialog(w.bw, { filters: [{ name: 'Pictures', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'avif'] }], properties: ['openFile'] }); if (r.canceled) return false; await fs.promises.copyFile(r.filePaths[0], path.join(DATA, 'wallpaper')); setSettings({ wallpaper: 'custom' }); return true; },
  restart: () => { app.relaunch(); app.quit(); },
  defaultBrowser: () => shell.openExternal('ms-settings:defaultapps'),
  clear: async (_w, what) => { const { since, ...rest } = what; await clearData(rest, since || 0); },
  home: (w) => {
    const dials = bookmarksFile.data.filter((b) => b.folder === 'dial');
    const seen = new Set([...dials.map((d) => hostOf(d.url)), ...settings.home.hidden.flatMap((h) => [h, `www.${h}`])]);
    const top = w.priv ? [] : ctx.history.top().filter((h) => { const x = hostOf(h.url); if (!x || seen.has(x)) return false; seen.add(x); return true; }).slice(0, 8).map((h) => ({ url: new URL(h.url).origin + '/', title: hostOf(h.url).replace(/^www\./, '') }));
    return { dials, top, blocked: statsFile.data.blocked, net: netState(), priv: w.priv, welcomed: settings.welcomed, settings: publicSettings(), pcZone: Intl.DateTimeFormat().resolvedOptions().timeZone, editions: Object.keys(homeFeeds.EDITIONS), marks: w.priv ? [] : bookmarksFile.data.filter((b) => b.folder !== 'dial').map(({ url, title }) => ({ url, title })) };
  },
  search: (w, q) => { w.go(q); }, open: (w, { url, newTab }) => { w.go(url, { newTab }); },
  addDial: (_w, { url, title }) => { const u = siteUrl(url); if (!u || isDial(u)) return false; bookmarksFile.data.push({ url: u, title: title || hostOf(u), folder: 'dial' }); bookmarksFile.save(); return true; },
  dialEdit: (_w, { url, to }) => { const u = siteUrl(to.url), b = isDial(url); if (!b || !u || (u !== url && isDial(u))) return false; b.url = u; b.title = String(to.title || hostOf(u)); if (u !== url) delete b.favicon; bookmarksFile.save(); return true; },
  dialMove: (_w, { url, before }) => { const l = bookmarksFile.data, b = isDial(url), t = isDial(before); if (!b || !t || b === t) return; const down = l.indexOf(b) < l.indexOf(t); l.splice(l.indexOf(b), 1); l.splice(l.indexOf(t) + (down ? 1 : 0), 0, b); bookmarksFile.save(); },
  hideTop: (_w, host) => { setSettings({ home: { hidden: [...new Set([...settings.home.hidden, String(host).replace(/^www\./, '')])] } }); },
  homeLive: (w) => (w.priv ? {} : homeLive()),
  placeSearch: async (_w, q) => { try { return await homeFeeds.places(fetchText, String(q).slice(0, 80)); } catch { return { error: 'The place list could not be reached. Try again.' }; } },
  history: (_w, { q, offset }) => ctx.history.list(q || '', offset || 0), historyRemove: (_w, url) => { ctx.history.remove(url); pruneIcons(); },
  bookmarks: () => bookmarksFile.data,
  bookmarkRemove: (_w, { url, folder }) => { bookmarksFile.data = bookmarksFile.data.filter((b) => !(b.url === url && b.folder === folder)); bookmarksFile.save(); pushAll(); },
  bookmarkEdit: (_w, { url, folder, to }) => { const b = bookmarksFile.data.find((x) => x.url === url && x.folder === folder); if (b && to) { b.title = String(to.title || b.title); b.folder = String(to.folder || b.folder); } bookmarksFile.save(); pushAll(); },
  downloads: () => downloadsFile.data.map((d) => ({ ...d, live: live.has(d.id), exists: d.state === 'done' ? fs.existsSync(d.file) : undefined })),
  downloadDo: (_w, { id, act }) => {
    const l = live.get(id), d = downloadsFile.data.find((x) => x.id === id);
    if (l) { if (act === 'pause') l.item.pause(); if (act === 'resume') l.item.resume(); if (act === 'cancel') l.item.cancel(); }
    else if (d) { if (act === 'open') return shell.openPath(d.file); if (act === 'show') shell.showItemInFolder(d.file); if (act === 'forget') { downloadsFile.data = downloadsFile.data.filter((x) => x !== d); saveDownloads(); } }
    return '';
  },
  extensions: () => extensionList(), extPin: (w, id) => ui.extPin(w, id),
  extensionRemove: (w, id) => removeExtension(w, id),
  extensionFile: async (w) => { const r = await dialog.showOpenDialog(w.bw, { title: 'Choose an extension file', filters: [{ name: 'Extensions', extensions: ['crx', 'zip'] }], properties: ['openFile'] }); return r.canceled ? null : installFile(w, r.filePaths[0]); },
  importSources: () => sources().map(({ id, name, kind }) => ({ id, name, kind })),
  importExtensionList: (_w, id) => { const p = sourceOf(id); return p?.kind === 'chromium' ? crx.listExtensions(p.dir).map(({ dir, ...x }) => ({ ...x, have: !!session.defaultSession.extensions.getExtension(x.id) })) : []; },
  importExtensions: async (_w, { source, ids }) => {
    const p = sourceOf(source); const out = { ok: [], bad: [] };
    for (const x of p?.kind === 'chromium' ? crx.listExtensions(p.dir) : []) if (ids.includes(x.id)) try { await loadExtension(crx.copyExtension(x, EXT), x.id); out.ok.push(x.name); } catch (e) { out.bad.push(`${x.name}: ${e.message}`); }
    return out;
  },
  passwords: () => ({ locked: vault.locked, items: vault.items.map(({ origin, user }) => ({ origin, user })) }),
  passwordCopy: (_w, { origin, user }) => { const i = vault.items.find((x) => x.origin === origin && x.user === user); if (!i) return; clipboard.writeText(i.pass); setTimeout(() => { if (clipboard.readText() === i.pass) clipboard.clear(); }, 30000); },
  passwordRemove: (_w, { origin, user }) => vault.remove(origin, user), importPasswords: (w) => importPasswords(w),
  importFrom: (w, arg) => importFrom(w, typeof arg === 'string' ? { id: arg } : arg), welcomed: () => { settings.welcomed = true; settingsFile.save(); },
};
ipcMain.handle('page', (e, cmd, arg) => {
  const w = e.sender.vxWin;
  if (!w || e.senderFrame !== e.sender.mainFrame || !e.senderFrame.url.startsWith('vortax://') || !Object.hasOwn(pages, cmd)) throw new Error('Refused');
  return pages[cmd](w, arg);
});

// ---- messages from web pages (untrusted) ------------------------------------
ipcMain.on('cosmetics', (e, url) => {
  let rules = null;
  try { rules = ctx.blocker.cosmetics(String(url), e.senderFrame === e.sender.mainFrame ? String(url) : e.sender.getURL()); } catch (x) { console.error('cosmetics:', x.message); }
  e.returnValue = rules; // the first assignment is the reply, so assign once
});
ipcMain.handle('cosmetics-dom', (e, url, dom) => ctx.blocker.cosmetics(String(url), e.sender.getURL(), dom)?.styles || '');
ipcMain.on('typed', (e, k) => { if (settings.sounds && settings.keySounds === 'all' && ['key', 'space', 'enter', 'back'].includes(k)) (e.sender.vxWin || ctx.last)?.send('sound', k); });
ipcMain.on('gesture', (e, g) => { const w = e.sender.vxWin; if (!w || !settings.gestures || e.sender !== w.wc) return; ({ left: () => w.back(), right: () => w.forward(), down: () => w.open(), up: () => w.reload() })[g]?.(); });
const fromPage = (e) => (e.sender.vxTab && e.senderFrame === e.sender.mainFrame ? new URL(e.senderFrame.url).origin : null);
ipcMain.on('pw-form', (e) => { const o = fromPage(e); if (o && siteLogins(o).length) { e.sender.vxTab.hasLogin = true; e.sender.vxWin.push(); } });
ipcMain.on('pw-submit', (e, { user, pass }) => {
  const origin = fromPage(e), w = e.sender.vxWin;
  if (!origin || w.priv || vault.locked || typeof user !== 'string' || typeof pass !== 'string' || !pass || pass.length > 500 || vault.has(origin, user, pass)) return;
  const known = vault.for(origin).some((i) => i.user === user);
  w.bar({ tab: e.sender.vxTab.id, key: 'pw', sticky: true, text: `${known ? 'Update' : 'Save'} the password${user ? ` for ${user.slice(0, 60)}` : ''} on ${hostOf(origin)}?`, buttons: [[known ? 'Update' : 'Save', 1], ['Not now', 0]], done: (v) => { if (v) try { vault.put({ origin, user, pass }); vault.flush(); } catch (x) { shortcutBar({ text: x.message, buttons: [] }); } } });
});

// ---- extensions -------------------------------------------------------------
const extensionList = () => session.defaultSession.extensions.getAllExtensions().filter((x) => x.manifest?.name).map((x) => {
  const m = x.manifest, options = m.options_ui?.page || m.options_page;
  return { id: x.id, name: x.name, version: x.version, description: m.description?.startsWith('__MSG') ? '' : m.description, options: options ? new URL(options, x.url).href : null, button: !!(m.action || m.browser_action || m.page_action), pinned: !settings.extHidden.includes(x.id) };
}).sort((a, b) => a.name.localeCompare(b.name));
async function removeExtension(w, id) {
  const x = session.defaultSession.extensions.getExtension(id); if (!x) return;
  if (!await w.ask({ icon: 'trash', image: `crx://extension-icon/${id}/64/2`, danger: true, title: `Remove ${x.name}?`, text: 'You can add it again later.', yes: 'Remove' })) return;
  await webStore.uninstallExtension(id, { session: session.defaultSession, extensionsPath: EXT });
  if (settings.extHidden.includes(id)) setSettings({ extHidden: settings.extHidden.filter((h) => h !== id) });
  pageEvent('extensions');
}
function extensionMenu(w, id) {
  const x = extensionList().find((e) => e.id === id); if (!x) return null;
  const own = ctx.extensions.ctx?.store?.buildMenuItems?.(id, 'browser_action') || []; // entries the extension adds to its own button
  const m = Menu.buildFromTemplate([{ label: menuText(x.name), enabled: false }, { type: 'separator' }]);
  own.forEach((i) => m.append(i));
  for (const i of [...(own.length ? [{ type: 'separator' }] : []), { label: 'Options', enabled: !!x.options, click: () => w.open(x.options) }, { label: x.pinned ? 'Unpin from toolbar' : 'Pin to toolbar', click: () => ui.extPin(w, id) }, { label: 'Manage extensions', click: () => w.show('extensions') }, { type: 'separator' }, { label: 'Remove...', click: () => removeExtension(w, id) }]) m.append(new MenuItem(i));
  return m;
}
// Keeps an extension's pop-up inside the screen; a tall one scrolls instead of being cut off.
function fitPopup(p) {
  p.on('moved', () => {
    const b = p.browserWindow; if (!b || b.isDestroyed() || !p.parent) return;
    const r = b.getBounds(), a = screen.getDisplayMatching(p.parent.getBounds()).workArea, right = Math.min(a.x + a.width, p.parent.getBounds().x + p.parent.getBounds().width) - 8;
    const y = Math.max(a.y, Math.min(r.y, a.y + a.height - 200));
    b.setBounds({ x: Math.max(a.x, Math.min(r.x, right - r.width)), y, width: r.width, height: Math.min(r.height, a.y + a.height - y - 8) });
  });
  // A page that never changes after loading reports no size, and would stay invisible: measure it the same way.
  p.whenReady().then(async () => {
    await new Promise((r) => setTimeout(r, 150));
    const js = (code) => p.browserWindow?.webContents.executeJavaScript(code), ok = () => p.hidden && !p.isDestroyed();
    if (!ok()) return;
    const width = await js("(()=>{const e=document.documentElement,w=e.style.width;e.style.width='min-content';const n=Math.max(e.scrollWidth,document.body.scrollWidth);e.style.width=w;return n})()"); if (!ok()) return;
    // Measured in a short window: in a tall one the page counts the empty space as its own height.
    p.setSize({ width, height: 25 }); await new Promise((r) => setTimeout(r, 60));
    const height = await js("(()=>{const e=document.documentElement,o=e.style.overflow;e.style.overflow='hidden';const n=Math.max(e.scrollHeight,document.body.scrollHeight);e.style.overflow=o;return n})()"); if (!ok()) return;
    p.setSize({ width, height }); p.updatePosition(); p.show();
  }).catch((e) => console.error('extension pop-up:', e.message));
}
async function setupExtensions() {
  const ses = session.defaultSession;
  ElectronChromeExtensions.handleCRXProtocol(ses);
  const main = () => (ctx.last && !ctx.last.priv ? ctx.last : [...wins].find((w) => !w.priv)) || ctx.newWindow();
  ctx.extensions = new ElectronChromeExtensions({
    session: ses,
    createTab: async (d) => { const w = main(); const t = w.open(d.url || NEWTAB, { background: d.active === false }); return [t.view.webContents, w.bw]; },
    selectTab: (wc) => { const t = wc.vxTab, w = wc.vxWin; if (t && !w.adding && t.id !== w.active) w.select(t.id); },
    removeTab: (wc) => { if (!wc.isDestroyed() && wc.vxTab?.wc === wc) wc.vxWin.close(wc.vxTab.id); }, // also called after a tab is already gone
    createWindow: async (d) => { const w = ctx.newWindow(); for (const u of [].concat(d.url || NEWTAB)) w.open(u); return w.bw; },
    removeWindow: (bw) => bw.close(),
  });
  ctx.extensions.on('browser-action-popup-created', fitPopup);
  await webStore.installChromeWebStore({
    session: ses, extensionsPath: EXT, minimumManifestVersion: 2, autoUpdate: true,
    beforeInstall: async (d) => ({ action: await askExtension(ctx.last, { name: d.localizedName, manifest: d.manifest, icon: d.icon }) ? 'allow' : 'deny' }),
  });
}

function askExtension(win, { name, manifest, icon, note = '' }) {
  const perms = [...(manifest.permissions || []), ...(manifest.host_permissions || [])].filter((p) => typeof p === 'string');
  const all = [...perms, ...(manifest.content_scripts || []).flatMap((c) => c.matches || [])].some((p) => /^(<all_urls>|(\*|https?):\/\/\*\/)/.test(p));
  return win ? win.ask({ icon: 'puzzle', image: icon?.isEmpty?.() === false ? icon.toDataURL() : null, title: `Add ${name}?`, text: note.trim(), warn: all ? 'It can read and change everything on the sites you visit, so it can also identify you.' : '', perms, yes: 'Add extension' }) : false;
}
async function loadExtension(dir, id) {
  const x = session.defaultSession.extensions;
  if (x.getExtension(id)) x.removeExtension(id);
  const e = await x.loadExtension(dir);
  if (e.manifest.background?.service_worker) await session.defaultSession.serviceWorkers.startWorkerForScope(e.url).catch(() => {});
  return e;
}
async function installFile(win, file) {
  try {
    const f = crx.inspect(file);
    if (!await askExtension(win, { name: f.name, manifest: f.manifest, note: f.signed ? 'The file signature is valid. That does not say who made it, so only add files from a source you trust.\n\n' : 'This file is not signed, so nobody can confirm who made it.\n\n' })) return null;
    const e = await loadExtension(crx.place(f, EXT), f.id);
    pageEvent('extensions'); return { name: e.name };
  } catch (e) { return { error: e.message }; }
}

// ---- updates ------------------------------------------------------------------
// The address comes from app-update.yml, written when the installer is built
// with a `publish` target. Checks and downloads follow the hidden route too.
let updateState = { state: 'none' };
const canUpdate = () => (app.isPackaged ? fs.existsSync(path.join(process.resourcesPath, 'app-update.yml')) : autoUpdater.forceDevUpdateConfig);
async function setupUpdates() {
  if (!canUpdate()) return;
  sessions.add(autoUpdater.netSession); await autoUpdater.netSession.setProxy(proxyConfig());
  autoUpdater.logger = null; autoUpdater.autoInstallOnAppQuit = true;
  const set = (s) => { updateState = s; pageEvent('update', s); };
  autoUpdater.on('checking-for-update', () => set({ state: 'checking' }));
  autoUpdater.on('update-not-available', () => set({ state: 'latest' }));
  autoUpdater.on('update-available', (i) => set({ state: 'loading', version: i.version, percent: 0 }));
  autoUpdater.on('download-progress', (p) => set({ ...updateState, percent: Math.round(p.percent) }));
  autoUpdater.on('error', (e) => set({ state: 'error', text: e.message.split('\n')[0].slice(0, 160) }));
  autoUpdater.on('update-downloaded', (i) => {
    const notes = String(i.releaseNotes || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 180);
    set({ state: 'ready', version: i.version });
    ctx.last?.bar({ key: 'update', sticky: true, text: `VORTAX ${i.version} is ready.${notes ? ` New: ${notes}` : ''}`, buttons: [['Restart now', 1], ['When I close VORTAX', 0]], done: (v) => { if (v) restartToUpdate(); } });
  });
  const check = () => { if (!['loading', 'ready'].includes(updateState.state) && !['connecting', 'error'].includes(netState().state)) autoUpdater.checkForUpdates().catch(() => {}); };
  ctx.checkUpdate = check; setTimeout(check, 30000); setInterval(check, 4 * 3600e3);
}
function restartToUpdate() { saveSessionNow(); autoUpdater.quitAndInstall(true, true); }

// ---- start and stop -----------------------------------------------------------
// A link or a saved page handed over by Windows.
function urlArg(argv) { for (const a of argv.slice(1)) { if (/^https?:\/\//i.test(a)) return a; if (/^[a-z]:\\.*\.html?$/i.test(a) && fs.existsSync(a)) return pathToFileURL(a).href; } return null; }
app.on('second-instance', (_e, argv) => { const w = ctx.last || ctx.newWindow(); const url = urlArg(argv); if (w.bw.isMinimized()) w.bw.restore(); w.bw.focus(); if (url) w.open(url); });
app.on('login', (e, wc, _d, info, cb) => {
  e.preventDefault();
  if (info.isProxy) { const p = settings.mode === 'proxy' && parseProxy(settings.proxy); if (p?.user && !app.vxProxyTried) { app.vxProxyTried = true; setTimeout(() => { app.vxProxyTried = false; }, 3000); cb(p.user, p.pass); } else cb(); return; }
  const w = wc?.vxWin; if (!w) { cb(); return; }
  w.bar({ tab: wc.vxTab?.id, key: 'auth', sticky: true, text: `${info.host} asks for a name and password`, fields: true, buttons: [['Sign in', 1], ['Cancel', 0]], done: (v) => (v && typeof v === 'object' ? cb(v.user, v.pass) : cb()) });
});
app.on('web-contents-created', (_e, wc) => { wc.on('will-attach-webview', (e) => e.preventDefault()); });
app.on('window-all-closed', () => app.quit());
app.on('before-quit', () => { if (!quitting) { saveSessionNow(); quitting = 'saved'; } });
app.on('will-quit', (e) => {
  if (quitting === 'done') return;
  e.preventDefault(); quitting = 'done';
  tor.stop();
  const end = () => { for (const f of [settingsFile, bookmarksFile, sessionFile, statsFile]) try { f.flush(); } catch (x) { console.error(x.message); } try { ctx.history.db.close(); } catch {} app.exit(); };
  (settings.forgetOnExit ? Promise.race([clearData({ history: true, cookies: true, cache: true, downloads: true }), new Promise((r) => setTimeout(r, 5000))]) : session.defaultSession.cookies.flushStore()).then(end, end);
});

app.whenReady().then(async () => {
  // Fast mode: encrypted DNS, so the provider cannot see or change lookups.
  // Hidden modes never use it; names are resolved at the far end.
  app.configureHostResolver({ secureDnsMode: 'automatic', secureDnsServers: ['https://cloudflare-dns.com/dns-query'] });
  Menu.setApplicationMenu(null);
  ctx.history = new History(path.join(DATA, 'history.db'));
  vault = new Vault(path.join(DATA, 'passwords.bin'), safeStorage);
  ctx.blocker.load();
  await tor.prepare();
  protocol.handle('vortax', serveUi);
  setupSession(session.defaultSession);
  await session.defaultSession.setProxy(proxyConfig()); // nothing loads before this is in place
  await app.setProxy(proxyConfig());
  if (settings.mode === 'tor') tor.start({ country: settings.country, bridges: settings.bridges }).catch((e) => tor.set('error', 0, e.message)); else { checkExit(); setTimeout(refreshFilters, 20000); }
  await setupExtensions().catch((e) => console.error('extensions:', e));

  const argUrl = urlArg(process.argv);
  const saved = settings.startup === 'restore' ? sessionFile.data.windows : [];
  for (const sw of saved) {
    const w = ctx.newWindow({ intro: !wins.size });
    const made = sw.tabs.map((t) => w.open(t.url, { ...t, asleep: true, background: true }));
    if (made.length) w.select((made[sw.active] || made[0]).id); else w.open();
  }
  if (!wins.size) ctx.newWindow({ intro: true }).open();
  if (argUrl) ctx.last.open(argUrl);
  setupUpdates().catch((e) => console.error('updates:', e));
  setInterval(governor, 20000);
  setInterval(refreshFilters, 6 * 3600e3);
  setInterval(() => { if (settings.mode !== 'direct') checkExit(); }, 10 * 60e3); // keep the clock in step when Tor changes exit
});
if (!app.isPackaged) global.vortax = { ctx, tor, settings, wins, autoUpdater, setupUpdates, get updateState() { return updateState; }, setSettings, sources, importFrom, resolve, metrics, get vault() { return vault; }, fetchText, governor };
