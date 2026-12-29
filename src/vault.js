// The password vault. The file is always encrypted by Windows for this account. With a master
// password it is also encrypted with a random key, and that key opens only with the master
// password or the recovery code. Nothing that is locked stays in memory.
const fs = require('node:fs');
const crypto = require('node:crypto');
const { promisify } = require('node:util');
const scrypt = promisify(crypto.scrypt);

const KDF = { N: 2 ** 17, r: 8, p: 1, maxmem: 2 ** 28 }; // about a third of a second and 128 MB for each guess
const kek = (secret, salt) => scrypt(String(secret).normalize('NFKC'), Buffer.from(salt, 'base64'), 32, KDF);
function seal(key, data) { const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', key, iv), out = Buffer.concat([c.update(data), c.final()]); return { iv: iv.toString('base64'), tag: c.getAuthTag().toString('base64'), data: out.toString('base64') }; }
function open(key, { iv, tag, data }) { const d = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64'), { authTagLength: 16 }); d.setAuthTag(Buffer.from(tag, 'base64')); return Buffer.concat([d.update(Buffer.from(data, 'base64')), d.final()]); }
async function wrap(secret, key) { const salt = crypto.randomBytes(16).toString('base64'); return { salt, ...seal(await kek(secret, salt), key) }; }
async function unwrap(secret, w) { try { return open(await kek(secret, w.salt), w); } catch { return null; } }
const newCode = () => Array.from({ length: 5 }, () => Array.from({ length: 5 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[crypto.randomInt(32)]).join('')).join('-');
const plainCode = (c) => String(c).toUpperCase().replace(/[^A-Z0-9]/g, '');

const TYPES = {
  login: ['origin', 'user', 'pass', 'totp'],
  card: ['holder', 'number', 'month', 'year', 'cvc'],
  identity: ['first', 'last', 'email', 'phone', 'company', 'street', 'city', 'zip', 'country'],
  note: [],
};
const originOf = (s) => { try { const u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`); return /^https?:$/.test(u.protocol) && (u.hostname.includes('.') || u.hostname === 'localhost') ? u.origin : ''; } catch { return ''; } };
// Only known fields, as short text. Throws a sentence for the person when something is missing.
function clean(x) {
  const fields = TYPES[x?.type]; if (!fields) throw new Error('This item has no known type.');
  const text = (v, n) => (v == null ? '' : String(v).slice(0, n)), out = { type: x.type, title: text(x.title, 120).trim(), note: text(x.note, 20000), fav: !!x.fav };
  for (const f of fields) out[f] = f === 'pass' ? text(x[f], 500) : text(x[f], 500).trim();
  if (x.type === 'login') { out.origin = originOf(out.origin); if (!out.origin) throw new Error('Write the website, like example.com'); if (out.totp && !secretOf(out.totp)) throw new Error('That authenticator key is not valid.'); }
  if (x.type === 'card') { out.number = out.number.replace(/\D/g, ''); if (!out.number) throw new Error('Write the card number'); }
  if (!out.title && x.type !== 'login' && x.type !== 'card') out.title = [out.first, out.last].filter(Boolean).join(' ') || out.note.split('\n')[0].slice(0, 60) || 'Untitled';
  return out;
}

class Vault {
  constructor(file, safeStorage) {
    this.file = file; this.safe = safeStorage;
    this.items = []; this.trash = []; this.made = []; // trash: kept 30 days. made: the last generated passwords, so none is lost on a sign-up that goes wrong
    this.foreign = false; this.wraps = null; this.box = null; this.key = null; this.since = 0; // since: when the master password was last set, changed or turned off
    if (!fs.existsSync(file)) return;
    try {
      const d = JSON.parse(safeStorage.decryptString(fs.readFileSync(file)));
      if (Array.isArray(d)) this.items = d.map((i) => ({ id: crypto.randomUUID(), type: 'login', title: '', note: '', fav: false, totp: '', at: 0, changed: 0, ...i })); // written by 1.1.0 and older
      else if (this.since = d.since || 0, d.wraps) { this.wraps = d.wraps; this.box = d.box; } else this.fill(d);
    } catch { this.foreign = true; } // another Windows account: never overwrite it
  }
  fill(d) { this.items = d.items; this.made = d.made || []; this.trash = (d.trash || []).filter((i) => Date.now() - i.gone < 30 * 864e5); }
  get locked() { return !!this.wraps && !this.key; }
  flush() {
    if (this.foreign) throw new Error('The password file belongs to another Windows account.');
    if (this.locked) throw new Error('The passwords are locked.');
    if (!this.safe.isEncryptionAvailable()) throw new Error('Windows encryption is not available.');
    const body = { items: this.items, made: this.made, trash: this.trash }; if (this.wraps) this.box = seal(this.key, JSON.stringify(body));
    fs.writeFileSync(this.file + '.tmp', this.safe.encryptString(JSON.stringify(this.wraps ? { v: 2, since: this.since, wraps: this.wraps, box: this.box } : { v: 2, since: this.since, ...body })));
    fs.renameSync(this.file + '.tmp', this.file); this.saved?.();
  }

  // ---- master password
  async unlock(secret) {
    if (!this.locked) return true;
    const key = await unwrap(secret, this.wraps.master) || await unwrap(plainCode(secret), this.wraps.recovery); if (!key) return false;
    this.fill(JSON.parse(open(key, this.box))); this.key = key; return true;
  }
  lock() { if (!this.wraps || !this.key) return false; this.key.fill(0); this.key = null; this.items = []; this.made = []; this.trash = []; return true; }
  async check(secret) { return !this.wraps || !!await unwrap(secret, this.wraps.master) || !!await unwrap(plainCode(secret), this.wraps.recovery); }
  // Sets or changes the master password. Returns the new recovery code, which is shown once and kept nowhere.
  async protect(master) {
    if (this.locked || this.foreign) throw new Error('The passwords are locked.');
    if (typeof master !== 'string' || master.length < 8) throw new Error('Use at least 8 characters.');
    const code = newCode(), key = this.key ? Buffer.from(this.key) : crypto.randomBytes(32), old = [this.wraps, this.key, this.since]; // the same key after a change, so other PCs of the account can follow
    const wraps = { master: await wrap(master, key), recovery: await wrap(plainCode(code), key) };
    if (this.locked) throw new Error('The passwords are locked.'); // the timer ran out meanwhile
    try { this.wraps = wraps; this.key = key; this.since = Date.now(); this.flush(); } catch (e) { [this.wraps, this.key, this.since] = old; throw e; }
    return code;
  }
  unprotect(since = Date.now()) { this.adopt(null, null, since); }
  adopt(wraps, key, since) { if (this.locked) throw new Error('The passwords are locked.'); const old = [this.wraps, this.key, this.since]; try { this.wraps = wraps; this.key = key; this.since = since; this.flush(); } catch (e) { [this.wraps, this.key, this.since] = old; throw e; } }
  erase() { this.wraps = this.key = this.box = null; this.since = 0; this.items = []; this.made = []; this.trash = []; this.flush(); } // forgot both: start again

  // ---- items
  get logins() { return this.items.filter((i) => i.type === 'login'); }
  find(id) { return this.items.find((i) => i.id === id); }
  setPass(i, pass) { if (i.pass === pass) return; if (i.pass) i.was = [{ pass: i.pass, at: Date.now() }, ...(i.was || [])].slice(0, 5); i.pass = pass; i.changed = Date.now(); }
  put({ origin, user, pass, ...more }) {
    const old = this.logins.find((i) => i.origin === origin && i.user === user);
    if (old) { this.setPass(old, pass); for (const k of ['title', 'note', 'totp']) if (more[k] && !old[k]) old[k] = more[k]; return old; }
    const i = { title: '', note: '', fav: false, totp: '', ...more, id: crypto.randomUUID(), type: 'login', origin, user, pass, at: Date.now(), changed: more.changed ?? Date.now() }; this.items.push(i); return i;
  }
  save(x) {
    const c = clean(x), old = x.id && this.find(x.id);
    if (old) { if (old.type !== c.type) throw new Error('This item has another type.'); if (c.type === 'login') this.setPass(old, c.pass); Object.assign(old, c); this.flush(); return old.id; }
    const i = { ...c, id: crypto.randomUUID(), at: Date.now(), changed: Date.now() }; this.items.push(i); this.flush(); return i.id;
  }
  has(origin, user, pass) { return this.logins.some((i) => i.origin === origin && i.user === user && i.pass === pass); }
  for(origin) { return this.logins.filter((i) => i.origin === origin); }
  remove(id) { const i = this.find(id); if (!i) return; this.items = this.items.filter((x) => x !== i); this.trash.unshift({ ...i, gone: Date.now() }); this.flush(); }
  restore(id) { const i = this.trash.find((x) => x.id === id); if (!i) return; this.trash = this.trash.filter((x) => x !== i); const { gone, ...kept } = i; this.items.push(kept); this.flush(); }
  empty() { this.trash = []; this.flush(); }
  remember(pass, site) { this.made = [{ pass, site, at: Date.now() }, ...this.made].slice(0, 20); this.flush(); }

  // ---- health: which passwords are weak, used twice, or a year old
  health(now = Date.now()) {
    const l = this.logins.filter((i) => i.pass), uses = new Map(); for (const i of l) uses.set(i.pass, (uses.get(i.pass) || 0) + 1);
    return new Map(l.map((i) => [i.id, { weak: strength(i.pass, [i.user, i.origin]) < 2, reused: uses.get(i.pass) > 1, old: i.changed > 0 && now - i.changed > 365 * 864e5 }]));
  }
  // Asks a public list of leaked passwords. Only the first 5 of 40 characters of a fingerprint leave this PC.
  async leaks(get) {
    const by = new Map(); for (const i of this.logins) if (i.pass) { const h = crypto.createHash('sha1').update(i.pass).digest('hex').toUpperCase(); by.set(h, [...(by.get(h) || []), i.id]); }
    const heads = [...new Set([...by.keys()].map((h) => h.slice(0, 5)))], hit = {}; let failed = 0;
    await Promise.all(Array.from({ length: 6 }, async () => { for (let p; (p = heads.pop());) try { for (const row of (await get(`https://api.pwnedpasswords.com/range/${p}`)).split('\n')) { const [tail, n] = row.trim().split(':'); for (const id of by.get(p + tail) || []) if (+n) hit[id] = +n; } } catch { failed++; } }));
    return { hit, failed };
  }
}

// 0 (awful) to 4 (excellent), from the number of guesses it would take.
const COMMON = /^(pass(word|wort)?|motdepasse|contrasena|qwerty|azerty|admin|welcome|letmein|iloveyou|monkey|dragon|football|sunshine|princess|bonjour|soleil|doudou|marseille|maroc|abc|test|user|login|master|secret|hello|love)/i;
function strength(pass, hints = []) {
  let p = String(pass), lost = 0; const cut = (re) => { p = p.replace(re, (m) => { lost += 1; return m[0]; }); };
  cut(COMMON); for (const h of hints.flatMap((x) => String(x || '').toLowerCase().split(/[^\p{L}\p{N}]+/u)).filter((x) => x.length > 3 && x !== 'https')) { const at = p.toLowerCase().indexOf(h); if (at >= 0) { p = p.slice(0, at + 1) + p.slice(at + h.length); lost++; } }
  cut(/(.)\1{2,}/g); cut(/(19|20)\d\d/g);
  let kept = ''; for (let i = 0; i < p.length; i++) { const a = p.charCodeAt(i) - p.charCodeAt(i - 1), b = p.charCodeAt(i - 1) - p.charCodeAt(i - 2); if (!(i > 1 && a === b && Math.abs(a) <= 1)) kept += p[i]; } // 1234, abcd
  const pool = (/[a-z]/.test(p) ? 26 : 0) + (/[A-Z]/.test(p) ? 26 : 0) + (/\d/.test(p) ? 10 : 0) + (/[^a-zA-Z\d]/.test(p) ? 33 : 0), bits = kept.length * Math.log2(pool || 1) + lost * 4;
  return bits < 28 ? 0 : bits < 45 ? 1 : bits < 60 ? 2 : bits < 80 ? 3 : 4;
}
function generate({ length = 20, upper = true, digits = true, symbols = true } = {}) {
  const sets = ['abcdefghijkmnopqrstuvwxyz', upper && 'ABCDEFGHJKLMNPQRSTUVWXYZ', digits && '23456789', symbols && '!@#$%&*?-_+='].filter(Boolean), all = sets.join(''), n = Math.min(64, Math.max(8, Math.round(length) || 20));
  const one = (s) => s[crypto.randomInt(s.length)], out = [...sets.map(one), ...Array.from({ length: n - sets.length }, () => one(all))];
  for (let i = out.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [out[i], out[j]] = [out[j], out[i]]; }
  return out.join('');
}

// The six digits of an authenticator app (RFC 6238), from its key or its otpauth:// link.
function secretOf(t) {
  let s = String(t), digits = 6, period = 30, algo = 'sha1';
  if (/^otpauth:/i.test(s)) try { const q = new URL(s).searchParams; s = q.get('secret') || ''; digits = +q.get('digits') || 6; period = +q.get('period') || 30; algo = (q.get('algorithm') || 'SHA1').toLowerCase().replace('-', ''); } catch { return null; }
  s = s.toUpperCase().replace(/[\s=-]/g, ''); if (!/^[A-Z2-7]{8,}$/.test(s) || !/^sha(1|256|512)$/.test(algo) || digits < 6 || digits > 8 || period < 10 || period > 120) return null;
  let bits = ''; for (const c of s) bits += 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(c).toString(2).padStart(5, '0');
  return { key: Buffer.from(bits.match(/.{8}/g).map((b) => parseInt(b, 2))), digits, period, algo };
}
function totp(t, now = Date.now()) {
  const s = secretOf(t); if (!s) return null;
  const n = Buffer.alloc(8); n.writeBigUInt64BE(BigInt(Math.floor(now / 1000 / s.period)));
  const h = crypto.createHmac(s.algo, s.key).update(n).digest(), at = h.at(-1) & 15;
  return { code: String((h.readUInt32BE(at) & 0x7fffffff) % 10 ** s.digits).padStart(s.digits, '0'), left: s.period - Math.floor(now / 1000) % s.period, period: s.period };
}

// A backup file with a password of its own, so it opens on another computer too.
async function pack(items, secret) { if (typeof secret !== 'string' || secret.length < 8) throw new Error('Use at least 8 characters.'); return JSON.stringify({ vortax: 'vault', v: 1, box: await wrap(secret, Buffer.from(JSON.stringify(items))) }); }
async function unpack(text, secret) {
  let d; try { d = JSON.parse(text); } catch {} if (d?.vortax !== 'vault' || !d.box) throw new Error('That file is not a VORTAX backup.');
  const raw = await unwrap(secret, d.box); if (!raw) throw new Error('That password does not open this backup.');
  return JSON.parse(raw).flatMap((x) => { try { return [{ ...clean(x), changed: +x.changed || 0 }]; } catch { return []; } });
}
const toCsv = (items) => ['name,url,username,password,note,totp', ...items.map((i) => [i.title, i.origin, i.user, i.pass, i.note, i.totp].map((v) => `"${String(v || '').replace(/"/g, '""')}"`).join(','))].join('\r\n');

// What goes into a web form, by the name browsers agreed on for each field.
const FORM = {
  card: (c) => { const mm = c.month.padStart(2, '0'), yy = c.year.slice(-2); return { 'cc-name': c.holder, 'cc-number': c.number, 'cc-exp': c.month && c.year ? `${mm}/${yy}` : '', 'cc-exp-month': c.month && mm, 'cc-exp-year': c.year && `20${yy}`, 'cc-csc': c.cvc }; },
  identity: (p) => ({ name: `${p.first} ${p.last}`.trim(), 'given-name': p.first, 'family-name': p.last, email: p.email, tel: p.phone, organization: p.company, 'street-address': p.street, 'address-line1': p.street, 'address-level2': p.city, 'postal-code': p.zip, 'country-name': p.country }),
};
const keyOf = async (secret, wraps) => await unwrap(secret, wraps.master) || await unwrap(plainCode(secret), wraps.recovery);
module.exports = { seal, open, newCode, plainCode, keyOf, Vault, strength, generate, totp, pack, unpack, toCsv, FORM, originOf };
