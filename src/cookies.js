// Brings sign-ins (cookies) over from another browser, so the user stays logged
// in. Only ever reads the other browser's files; values stay on this machine.
//  - Chromium (Opera, Chrome, Edge, Brave, Vivaldi): the cookie store is
//    AES-256-GCM, with a key the user's Windows account unlocks (DPAPI). Cookies
//    that Chrome 127+ ties to the app itself ("v20") cannot be read by anyone
//    else and are counted as skipped.
//  - Firefox keeps cookies in plain SQLite.
// The file is locked while the other browser runs, so it must be closed first.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const { DatabaseSync } = require('node:sqlite');

// Unwrap one DPAPI (CurrentUser) blob. PowerShell ships with Windows, so this
// needs no native module. Used once per import, for the key only.
function dpapi(buf) {
  const b64 = buf.toString('base64');
  const ps = `Add-Type -AssemblyName System.Security;try{[Convert]::ToBase64String([System.Security.Cryptography.ProtectedData]::Unprotect([Convert]::FromBase64String('${b64}'),$null,'CurrentUser'))}catch{'ERR'}`;
  const out = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { encoding: 'utf8', maxBuffer: 1 << 20, windowsHide: true, timeout: 20000 }).trim();
  if (out === 'ERR' || !out) throw new Error('This computer could not unlock the other browser (different Windows account?).');
  return Buffer.from(out, 'base64');
}

function copyLocked(src, name, dir) {
  const copied = [];
  for (const s of ['', '-wal']) if (fs.existsSync(src + s)) { fs.copyFileSync(src + s, path.join(dir, name + s)); copied.push(s); }
  return copied.length > 0;
}

const SAMESITE = { '-1': 'unspecified', 0: 'no_restriction', 1: 'lax', 2: 'strict' };
// Newer versions put a hash of the site in front of the value; left in, every imported sign-in is garbage.
const stripHost = (host, plain) => (plain.length >= 32 && plain.subarray(0, 32).equals(crypto.createHash('sha256').update(host).digest()) ? plain.subarray(32) : plain);
const rowToCookie = (host, name, value, path_, secure, httpOnly, expires, samesite) => {
  if (value == null) return null;
  const h = host.replace(/^\./, '');
  return { url: `${secure ? 'https' : 'http'}://${h}${path_ || '/'}`, name, value, ...(host.startsWith('.') && { domain: host }), path: path_ || '/', secure: !!secure, httpOnly: !!httpOnly, sameSite: samesite === 0 && !secure ? 'unspecified' : SAMESITE[samesite] ?? 'unspecified', ...(expires ? { expirationDate: expires } : {}) };
};

// Expiry is divided in the query: in microseconds it is too big for a JavaScript number and the read throws.
function decode(db, key) {
  const out = []; let total = 0, appBound = 0, legacy = 0;
  for (const r of db.prepare('SELECT host_key, name, encrypted_value, path, is_secure, is_httponly, expires_utc/1000000 AS expires, samesite FROM cookies').all()) {
    total++;
    const v = Buffer.from(r.encrypted_value), tag3 = v.length >= 3 && v.toString('latin1', 0, 3);
    let plain;
    try {
      if (tag3 === 'v20') { appBound++; continue; } // tied to the other browser; unreadable here
      if (tag3 === 'v10' || tag3 === 'v11') {
        const d = crypto.createDecipheriv('aes-256-gcm', key, v.subarray(3, 15)); d.setAuthTag(v.subarray(v.length - 16));
        plain = stripHost(r.host_key, Buffer.concat([d.update(v.subarray(15, v.length - 16)), d.final()])).toString('utf8');
      } else { if (legacy++ > 80) continue; plain = dpapi(v).toString('utf8'); } // very old, per-value DPAPI; capped so one profile can't spawn a process storm
    } catch { continue; }
    const exp = r.expires ? r.expires - 11644473600 : 0;
    if (exp && exp <= Date.now() / 1000) continue; // expired
    const c = rowToCookie(r.host_key, r.name, plain, r.path, r.is_secure, r.is_httponly, exp, r.samesite);
    if (c) out.push(c);
  }
  return { cookies: out, total, appBound };
}

// profile = the dir with Cookies/Network; root = the User Data dir with Local State.
function chromiumCookies(profile, root) {
  const lsPath = [path.join(root, 'Local State'), path.join(profile, 'Local State')].find(fs.existsSync);
  if (!lsPath) throw new Error('No encryption key file found.');
  const enc = Buffer.from(JSON.parse(fs.readFileSync(lsPath, 'utf8')).os_crypt?.encrypted_key || '', 'base64');
  if (enc.toString('latin1', 0, 5) !== 'DPAPI') throw new Error('Unknown key format.');
  const key = dpapi(enc.subarray(5));
  const file = [path.join(profile, 'Network', 'Cookies'), path.join(profile, 'Cookies')].find(fs.existsSync);
  if (!file) return { cookies: [], total: 0, appBound: 0 };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vtx-ck-'));
  try {
    try { if (!copyLocked(file, 'Cookies', dir)) return { cookies: [], total: 0, appBound: 0 }; }
    catch (e) { if (e.code === 'EBUSY' || e.code === 'EPERM') throw new Error('locked'); throw e; }
    const db = new DatabaseSync(path.join(dir, 'Cookies'));
    try {
      return decode(db, key);
    } finally { db.close(); }
  } finally { try { fs.rmSync(dir, { recursive: true, force: true }); } catch { setTimeout(() => { try { fs.rmSync(dir, { recursive: true, force: true }); } catch {} }, 500); } }
}

function firefoxCookies(profile) {
  const file = path.join(profile, 'cookies.sqlite');
  if (!fs.existsSync(file)) return { cookies: [], total: 0, appBound: 0 };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vtx-ck-'));
  try {
    try { copyLocked(file, 'c', dir); } catch (e) { if (e.code === 'EBUSY' || e.code === 'EPERM') throw new Error('locked'); throw e; }
    const db = new DatabaseSync(path.join(dir, 'c'));
    try {
      const rows = db.prepare('SELECT host, name, value, path, isSecure, isHttpOnly, expiry, sameSite FROM moz_cookies').all().map((r) => (r.expiry > 1e11 ? { ...r, expiry: Math.floor(r.expiry / 1000) } : r)); // newer versions count in milliseconds
      const now = Date.now() / 1000;
      const cookies = rows.filter((r) => !(r.expiry && r.expiry <= now)).map((r) => rowToCookie(r.host, r.name, r.value, r.path, r.isSecure, r.isHttpOnly, r.expiry || 0, r.sameSite)).filter(Boolean);
      return { cookies, total: rows.length, appBound: 0 };
    } finally { db.close(); }
  } finally { try { fs.rmSync(dir, { recursive: true, force: true }); } catch {} }
}

function readCookies(src) {
  try { return src.kind === 'firefox' ? firefoxCookies(src.dir) : chromiumCookies(src.dir, path.dirname(src.dir)); }
  catch (e) { return { cookies: [], total: 0, appBound: 0, error: e.message }; }
}

module.exports = { readCookies, _dpapi: dpapi, _rowToCookie: rowToCookie, _stripHost: stripHost, _decode: decode };
