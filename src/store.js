// Settings and bookmarks (JSON), history (SQLite), passwords (encrypted by Windows).
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const siteOf = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };

class JsonFile {
  constructor(file, fallback) {
    this.file = file;
    this.data = fallback;
    try {
      const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
      this.data = Array.isArray(fallback) ? saved : { ...fallback, ...saved };
    } catch (e) {
      // Keep a damaged file instead of silently overwriting it.
      if (e.code !== 'ENOENT') try { fs.renameSync(file, `${file}.broken-${Date.now()}`); } catch {}
    }
  }
  save() {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.flush(), 300);
  }
  flush() {
    clearTimeout(this.timer);
    this.timer = null;
    fs.writeFileSync(this.file + '.tmp', JSON.stringify(this.data));
    fs.renameSync(this.file + '.tmp', this.file);
  }
}

class History {
  constructor(file) {
    const db = this.db = new DatabaseSync(file);
    db.exec(`PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL; PRAGMA secure_delete=ON;
      CREATE TABLE IF NOT EXISTS urls(url TEXT PRIMARY KEY, title TEXT NOT NULL DEFAULT '', visits INTEGER NOT NULL DEFAULT 1, last INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS icons(host TEXT PRIMARY KEY, type TEXT NOT NULL, data BLOB NOT NULL, at INTEGER NOT NULL);
      CREATE INDEX IF NOT EXISTS urls_last ON urls(last DESC);`);
    this.q = {
      add: db.prepare(`INSERT INTO urls(url,title,visits,last) VALUES(?,?,?,?) ON CONFLICT(url) DO UPDATE SET
        visits=visits+excluded.visits, last=max(last,excluded.last), title=CASE WHEN excluded.title<>'' THEN excluded.title ELSE title END`),
      merge: db.prepare(`INSERT INTO urls(url,title,visits,last) VALUES(?,?,?,?) ON CONFLICT(url) DO UPDATE SET
        visits=max(visits,excluded.visits), last=max(last,excluded.last), title=CASE WHEN title='' THEN excluded.title ELSE title END`),
      title: db.prepare('UPDATE urls SET title=? WHERE url=?'),
      list: db.prepare(`SELECT url,title,visits,last FROM urls WHERE url LIKE ? ESCAPE '\\' OR title LIKE ? ESCAPE '\\' ORDER BY last DESC LIMIT 200 OFFSET ?`),
      suggest: db.prepare(`SELECT url,title,visits,last FROM urls WHERE url LIKE ? ESCAPE '\\' OR title LIKE ? ESCAPE '\\' ORDER BY visits DESC, last DESC LIMIT 30`),
      top: db.prepare(`SELECT url,title,visits FROM urls WHERE url LIKE 'http%' ORDER BY visits DESC LIMIT 60`),
      del: db.prepare('DELETE FROM urls WHERE url=?'),
      since: db.prepare('DELETE FROM urls WHERE last>=?'),
      count: db.prepare('SELECT count(*) n FROM urls'),
      icon: db.prepare('SELECT type, data, at FROM icons WHERE host=?'), setIcon: db.prepare('INSERT OR REPLACE INTO icons VALUES(?,?,?,?)'),
    };
  }
  add(url, title) { this.q.add.run(url, title || '', 1, Date.now()); }
  setTitle(url, title) { this.q.title.run(title, url); }
  like(s) { return `%${s.replace(/[\\%_]/g, '\\$&')}%`; }
  list(query = '', offset = 0) { const l = this.like(query); return this.q.list.all(l, l, offset); }
  suggest(query) { const l = this.like(query); return this.q.suggest.all(l, l); }
  top() { return this.q.top.all(); }
  remove(url) { this.q.del.run(url); }
  clear(since = 0) { this.q.since.run(since); this.db.exec('PRAGMA wal_checkpoint(TRUNCATE)'); }
  count() { return this.q.count.get().n; }
  icon(host) { return this.q.icon.get(host); }
  setIcon(host, type, data) { this.q.setIcon.run(host, type, data, Date.now()); }
  importIcons(list) { this.db.exec('BEGIN'); let n = 0; try { for (const i of list) if (!this.icon(i.host)) { this.setIcon(i.host, i.type, i.data); n++; } this.db.exec('COMMIT'); } catch (e) { this.db.exec('ROLLBACK'); throw e; } return n; }
  // Site icons would show where you have been, so they leave with the history.
  pruneIcons(keep) {
    const hosts = new Set(keep); for (const r of this.db.prepare('SELECT url FROM urls').iterate()) hosts.add(siteOf(r.url));
    const del = this.db.prepare('DELETE FROM icons WHERE host=?'); for (const { host } of this.db.prepare('SELECT host FROM icons').all()) if (!hosts.has(host)) del.run(host);
  }
  // Safe to run twice: an import never inflates visit counts.
  import(rows) {
    this.db.exec('BEGIN');
    try { for (const r of rows) this.q.merge.run(r.url, r.title || '', r.visits || 1, r.last); this.db.exec('COMMIT'); }
    catch (e) { this.db.exec('ROLLBACK'); throw e; }
  }
}

class Vault {
  constructor(file, safeStorage) {
    this.file = file;
    this.safe = safeStorage;
    this.items = [];
    this.locked = false;
    if (fs.existsSync(file)) {
      try { this.items = JSON.parse(safeStorage.decryptString(fs.readFileSync(file))); }
      catch { this.locked = true; } // another Windows account: never overwrite it
    }
  }
  flush() {
    if (this.locked) throw new Error('The password file belongs to another Windows account.');
    if (!this.safe.isEncryptionAvailable()) throw new Error('Windows encryption is not available.');
    fs.writeFileSync(this.file + '.tmp', this.safe.encryptString(JSON.stringify(this.items)));
    fs.renameSync(this.file + '.tmp', this.file);
  }
  put({ origin, user, pass }) {
    const old = this.items.find((i) => i.origin === origin && i.user === user);
    if (old) old.pass = pass; else this.items.push({ origin, user, pass });
  }
  has(origin, user, pass) { return this.items.some((i) => i.origin === origin && i.user === user && i.pass === pass); }
  for(origin) { return this.items.filter((i) => i.origin === origin); }
  remove(origin, user) { this.items = this.items.filter((i) => !(i.origin === origin && i.user === user)); this.flush(); }
}

const DEFAULTS = {
  mode: 'tor',            // tor | proxy | direct
  proxy: '',              // e.g. socks5://127.0.0.1:1080
  youtube: 'ask',         // ask | direct | hidden (only matters when mode is not direct)
  country: 'de', bridges: 'none',
  hideTimezone: true, directCalls: false, httpsFirst: true, forgetOnExit: false,
  adblock: true, adblockOff: [], popups: true, stripTracking: true, cookieBanners: true,
  engine: 'duckduckgo', suggest: false, startup: 'restore', askDownload: false, downloadDir: '', zooms: {},
  accent: 'vortex', accentColor: '', motion: true, intro: true, sounds: true, soundPack: 'aurora', keyStyle: 'creamy', soundVolume: 50, keySounds: 'all', forceDark: false, showBookmarks: true, wallpaper: 'vortex',
  ramLimit: 0, netLimit: 0, sleepMinutes: 30, gameMode: false,
  gestures: true,
  yt: { sponsor: true, shorts: false, dark: true, ambient: true, glowAuto: true, glowPower: 60, glowSize: 160, glowColour: 170, glowBlur: 80, glowSync: 'sync', glowPulse: false, glowShift: 0, dislikes: false, stable: false, voice: false, quality: 'auto', stillWatching: true, autoPip: false, theater: false, focus: false, endCards: false, eq: 'off' },
  panels: ['whatsapp', 'telegram', 'discord', 'instagram', 'claude', 'spotify'],
  workspaces: [{ id: 'main', name: 'Main', icon: 'home' }, { id: 'play', name: 'Gaming', icon: 'game' }, { id: 'work', name: 'Work', icon: 'work' }],
  home: { clock: true, clockFrom: 'place', weather: true, unit: 'c', place: null, dials: true, top: true, hidden: [], news: true, newsTopic: '', newsCountry: '', stats: true, color: '#1d2a4a' }, // new tab page; place null = from the IP
  players: {}, // sound and light choices per site, for players outside YouTube
  panelWidths: {}, extHidden: [],
  permissions: {}, welcomed: false,
};

module.exports = { JsonFile, History, Vault, DEFAULTS, siteOf, path };
