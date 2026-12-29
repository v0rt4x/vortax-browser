// Copies bookmarks, speed dials, history and open tabs out of the other browsers
// on this PC. It only ever reads their files; nothing there is changed.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const { siteOf } = require('./store.js');

const isWeb = (u) => /^https?:/i.test(u);

const has = (dir, ...files) => files.some((f) => fs.existsSync(path.join(dir, f)));
const CHROMIUM = [['Opera GX', 'roam', 'Opera Software/Opera GX Stable'], ['Opera', 'roam', 'Opera Software/Opera Stable'], ['Chrome', 'local', 'Google/Chrome/User Data'], ['Edge', 'local', 'Microsoft/Edge/User Data'], ['Brave', 'local', 'BraveSoftware/Brave-Browser/User Data'], ['Vivaldi', 'local', 'Vivaldi/User Data'], ['Chromium', 'local', 'Chromium/User Data']];

// Every browser profile on this PC that has something to bring over.
function findSources(roam, local) {
  const out = [];
  for (const [name, root, rel] of CHROMIUM) {
    const base = path.join(root === 'roam' ? roam : local, rel);
    let dirs = []; try { dirs = fs.readdirSync(base).filter((d) => d === 'Default' || /^Profile \d+$/.test(d)); } catch { continue; }
    const found = ['', ...dirs].map((d) => path.join(base, d)).filter((d) => has(d, 'Bookmarks', 'History'));
    for (const dir of found) {
      let who = ''; if (found.length > 1) try { who = JSON.parse(fs.readFileSync(path.join(dir, 'Preferences'), 'utf8')).profile?.name || ''; } catch {}
      out.push({ id: dir, name: who ? `${name} (${who})` : name, dir, kind: 'chromium' });
    }
  }
  const fx = path.join(roam, 'Mozilla', 'Firefox', 'Profiles');
  let dirs = []; try { dirs = fs.readdirSync(fx).map((d) => path.join(fx, d)).filter((d) => has(d, 'places.sqlite')); } catch {}
  for (const dir of dirs) out.push({ id: dir, name: dirs.length > 1 ? `Firefox (${path.basename(dir).replace(/^[^.]*\./, '')})` : 'Firefox', dir, kind: 'firefox' });
  return out;
}

function readBookmarks(profile) {
  const { roots } = JSON.parse(fs.readFileSync(path.join(profile, 'Bookmarks'), 'utf8'));
  const out = [];
  const walk = (node, folder, bar = folder === 'bar') => {
    if (!node || typeof node !== 'object') return;
    if (node.type === 'url') { if (isWeb(node.url)) out.push({ url: node.url, title: node.name || node.url, folder, ...(bar && folder !== 'bar' && { bar: true }) }); return; }
    for (const c of node.children || []) walk(c, c.type === 'folder' && folder !== 'dial' && c.name ? (folder === 'bar' ? c.name : `${folder} / ${c.name}`) : folder, bar);
  };
  walk(roots.bookmark_bar, 'bar');
  walk(roots.other, 'Other');
  walk(roots.synced, 'Mobile');
  const c = roots.custom_root || {};
  walk(c.speedDial, 'dial');
  walk(c.unsorted, 'Unsorted');
  walk(c.userRoot, 'Saved');
  for (const k of ['pinboard', 'unsyncedPinboard']) walk(c[k], 'Pinboard');
  return out;
}

// The other browser may have its database open, so read a private copy and delete it after.
function withDb(profile, name, fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vortax-'));
  try {
    for (const s of ['', '-journal', '-wal']) {
      const f = path.join(profile, name + s);
      if (fs.existsSync(f)) fs.copyFileSync(f, path.join(dir, name + s));
    }
    const db = new DatabaseSync(path.join(dir, name));
    try { return fn(db); } finally { db.close(); }
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
const rows = (list) => list.filter((r) => isWeb(r.url)).map((r) => ({ ...r, last: Math.round(r.last) }));
const readHistory = (profile) => withDb(profile, 'History', (db) => rows(db.prepare(`SELECT url, title, visit_count visits, last_visit_time/1000 - 11644473600000 AS last FROM urls WHERE hidden=0 AND last_visit_time>0`).all()));

// One icon per site, the sharpest that is not oversized.
function pickIcons(list) {
  const best = new Map();
  for (const r of list) { const host = siteOf(r.url); if (host && r.data?.length && !best.has(host)) best.set(host, { host, type: r.data[0] === 0x3c ? 'image/svg+xml' : 'image/png', data: r.data }); }
  return [...best.values()];
}
const readIcons = (profile) => (has(profile, 'Favicons') ? withDb(profile, 'Favicons', (db) => pickIcons(db.prepare('SELECT m.page_url url, b.image_data data FROM icon_mapping m JOIN favicon_bitmaps b ON b.icon_id=m.icon_id WHERE b.width BETWEEN 16 AND 64 ORDER BY b.width DESC').iterate())) : []);
function readExtras(profile) {
  const p = JSON.parse(fs.readFileSync(path.join(profile, 'Preferences'), 'utf8'));
  let s = {}; try { s = JSON.parse(fs.readFileSync(path.join(profile, 'Secure Preferences'), 'utf8')); } catch {}
  const zooms = {};
  for (const group of Object.values(p.partition?.per_host_zoom_levels || {})) for (const [h, z] of Object.entries(group)) { const level = typeof z === 'number' ? z : z?.zoom_level; if (h.includes('.') && Number.isFinite(level) && level) zooms[h] = Math.min(5, Math.max(0.25, 1.2 ** level)); }
  return { zooms, search: (s.default_search_provider_data || p.default_search_provider_data)?.template_url_data?.url || '', downloads: p.download?.default_directory || '' };
}

// ---- Firefox
const firefoxIcons = (profile) => (has(profile, 'favicons.sqlite') ? withDb(profile, 'favicons.sqlite', (db) => pickIcons(db.prepare('SELECT p.page_url url, i.data FROM moz_pages_w_icons p JOIN moz_icons_to_pages m ON m.page_id=p.id JOIN moz_icons i ON i.id=m.icon_id WHERE i.width>=16 ORDER BY i.width<=64 DESC, i.width DESC').iterate())) : []);
const firefoxHistory = (db) => rows(db.prepare(`SELECT url, title, visit_count visits, last_visit_date/1000 AS last FROM moz_places WHERE hidden=0 AND last_visit_date>0`).all());
function firefoxBookmarks(db) {
  const all = db.prepare(`SELECT b.id, b.type, b.parent, b.title, b.guid, p.url FROM moz_bookmarks b LEFT JOIN moz_places p ON p.id=b.fk ORDER BY b.parent, b.position`).all();
  const by = new Map(all.map((x) => [x.id, x]));
  const ROOT = { toolbar_____: 'bar', menu________: 'Bookmarks menu', unfiled_____: 'Other', mobile______: 'Mobile' };
  const folder = (id, depth = 0) => {
    const f = by.get(id); if (!f || depth > 50) return null;
    if (f.guid in ROOT) return ROOT[f.guid];
    const up = folder(f.parent, depth + 1); // null for tags, which are not folders
    return up == null ? null : up === 'bar' ? f.title || 'bar' : `${up} / ${f.title}`;
  };
  const onBar = (id, depth = 0) => { const f = by.get(id); return !!f && depth < 50 && (by.get(f.parent)?.guid === 'toolbar_____' || onBar(f.parent, depth + 1)); };
  return all.filter((x) => x.type === 1 && isWeb(x.url || '')).map((x) => ({ url: x.url, title: x.title || x.url, folder: folder(x.parent), ...(onBar(x.parent) && { bar: true }) })).filter((x) => x.folder != null);
}
// "mozLz40\0", u32 size, then one raw LZ4 block.
function mozLz4(buf) {
  if (buf.toString('latin1', 0, 8) !== 'mozLz40\0') throw new Error('unknown session format');
  const size = buf.readUInt32LE(8); if (size > 512 * 1024 * 1024) throw new Error('session file too large');
  const out = Buffer.alloc(size); let i = 12, o = 0;
  const more = (n) => { if (n === 15) { let b; do { b = buf[i++]; n += b; } while (b === 255); } return n; };
  while (i < buf.length) {
    const token = buf[i++], lit = more(token >> 4);
    buf.copy(out, o, i, i + lit); i += lit; o += lit;
    if (i >= buf.length) break;
    const back = buf.readUInt16LE(i); i += 2; const len = more(token & 15) + 4;
    if (!back || back > o) throw new Error('damaged session file');
    for (let n = 0; n < len; n++, o++) out[o] = out[o - back];
  }
  return out.toString('utf8', 0, o);
}
function firefoxTabs(profile) {
  for (const f of ['sessionstore-backups/recovery.jsonlz4', 'sessionstore.jsonlz4', 'sessionstore-backups/previous.jsonlz4']) {
    if (!has(profile, f)) continue;
    const { windows = [] } = JSON.parse(mozLz4(fs.readFileSync(path.join(profile, f))));
    const tabs = windows.flatMap((w) => w.tabs.map((t) => { const e = t.entries?.[(t.index || t.entries.length) - 1]; return e && isWeb(e.url) && { url: e.url, title: e.title || e.url, pinned: !!t.pinned }; })).filter(Boolean);
    if (tabs.length) return { tabs, stale: false };
  }
  return { tabs: [], stale: false };
}

// Chromium session log: "SNSS", version, then [u16 size][u8 command][payload].
function parseSession(buf) {
  if (buf.toString('latin1', 0, 4) !== 'SNSS') return [];
  const tabs = new Map();
  const tab = (id) => { if (!tabs.has(id)) tabs.set(id, { navs: new Map(), sel: -1, win: 0, pos: 0 }); return tabs.get(id); };
  const closedWins = new Set();
  let i = 8;
  while (i + 3 <= buf.length) {
    const size = buf.readUInt16LE(i);
    if (!size || i + 2 + size > buf.length) break;
    const cmd = buf[i + 2];
    const p = buf.subarray(i + 3, i + 2 + size);
    i += 2 + size;
    try {
      if (cmd === 0) tab(p.readInt32LE(4)).win = p.readInt32LE(0);
      else if (cmd === 2) tab(p.readInt32LE(0)).pos = p.readInt32LE(4);
      else if (cmd === 12) tab(p.readInt32LE(0)).pinned = !!p[4];
      else if (cmd === 7) tab(p.readInt32LE(0)).sel = p.readInt32LE(4);
      else if (cmd === 16) tabs.delete(p.readInt32LE(0));
      else if (cmd === 17) closedWins.add(p.readInt32LE(0));
      else if (cmd === 6) {
        const id = p.readInt32LE(4), index = p.readInt32LE(8), n = p.readInt32LE(12);
        const url = p.toString('utf8', 16, 16 + n);
        const at = 16 + ((n + 3) & ~3);
        const chars = p.readInt32LE(at);
        tab(id).navs.set(index, { url, title: p.toString('utf16le', at + 4, at + 4 + chars * 2) });
      }
    } catch { /* one unreadable record must not lose the rest */ }
  }
  return [...tabs.values()].filter((t) => !closedWins.has(t.win)).sort((a, b) => a.win - b.win || a.pos - b.pos)
    .map((t) => { const n = t.navs.get(t.sel) || [...t.navs.values()].pop(); return n && { ...n, pinned: !!t.pinned }; }).filter((n) => n && isWeb(n.url));
}

function readTabs(profile) {
  const dir = path.join(profile, 'Sessions');
  const files = fs.readdirSync(dir).filter((f) => f.startsWith('Session_')).sort().reverse();
  let stale = false;
  for (const f of files) {
    try {
      const tabs = parseSession(fs.readFileSync(path.join(dir, f)));
      if (tabs.length) return { tabs, stale };
    } catch { stale = true; } // newest file is locked while that browser runs
  }
  return { tabs: [], stale };
}

function readProfile({ dir: profile, kind }) {
  const errors = [];
  const attempt = (name, fn, empty) => { try { return fn(); } catch (e) { errors.push(`${name}: ${e.message}`); return empty; } };
  if (kind === 'firefox') return {
    bookmarks: attempt('bookmarks', () => withDb(profile, 'places.sqlite', firefoxBookmarks), []),
    history: attempt('history', () => withDb(profile, 'places.sqlite', firefoxHistory), []),
    icons: attempt('site icons', () => firefoxIcons(profile), []), extras: {},
    ...attempt('open tabs', () => firefoxTabs(profile), { tabs: [], stale: false }),
    errors,
  };
  return {
    bookmarks: attempt('bookmarks', () => (has(profile, 'Bookmarks') ? readBookmarks(profile) : []), []),
    history: attempt('history', () => readHistory(profile), []),
    icons: attempt('site icons', () => readIcons(profile), []), extras: attempt('settings', () => readExtras(profile), {}),
    ...attempt('open tabs', () => readTabs(profile), { tabs: [], stale: false }),
    errors,
  };
}

// Password export file (CSV) from any browser or password manager.
function parseCsv(text) {
  const rows = [];
  let row = [], cell = '', quoted = false;
  text = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false; } else cell += c; }
    else if (c === '"') quoted = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell.replace(/\r$/, '')); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell.replace(/\r$/, '')); rows.push(row); }
  return rows;
}

function readPasswords(text) {
  const [head = [], ...rows] = parseCsv(text);
  const col = (...names) => head.findIndex((h) => names.includes(h.trim().toLowerCase()));
  const u = col('url', 'login_uri', 'website'), n = col('username', 'login', 'login_username', 'email'), p = col('password', 'login_password');
  if (u < 0 || n < 0 || p < 0) throw new Error('This file has no url, username and password columns.');
  const more = [['title', col('name', 'title')], ['note', col('note', 'notes')], ['totp', col('totp', 'otpauth', 'login_totp', 'otp')]].filter(([, i]) => i >= 0);
  const out = [];
  for (const r of rows) {
    try { const { origin } = new URL(r[u]); if (r[p] && origin !== 'null') out.push({ origin, user: r[n] || '', pass: r[p], ...Object.fromEntries(more.map(([k, i]) => [k, r[i] || ''])) }); } catch {}
  }
  return out;
}

module.exports = { findSources, readProfile, mozLz4, parseSession, readPasswords };
