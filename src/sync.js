// The VORTAX account. Everything is packed and locked on this PC; the server only keeps the locked parcel.
// One password makes two separate keys: one proves who you are, the other opens the parcel and never leaves this PC.
const fs = require('node:fs');
const zlib = require('node:zlib');
const crypto = require('node:crypto');
const { promisify } = require('node:util');
const { seal, open, newCode, plainCode } = require('./vault.js');
const scrypt = promisify(crypto.scrypt), gzip = promisify(zlib.gzip), gunzip = promisify(zlib.gunzip);

const cleanName = (n) => String(n || '').trim().toLowerCase();
async function keys(name, secret) {
  const k = await scrypt(String(secret).normalize('NFKC'), crypto.createHash('sha256').update('vortax account\n' + cleanName(name)).digest(), 64, { N: 2 ** 17, r: 8, p: 1, maxmem: 2 ** 28 });
  return { auth: k.subarray(0, 32).toString('base64url'), key: k.subarray(32) };
}
const stable = (v) => (Array.isArray(v) ? `[${v.map(stable)}]` : v && typeof v === 'object' ? `{${Object.keys(v).filter((k) => v[k] !== undefined).sort().map((k) => JSON.stringify(k) + ':' + stable(v[k]))}}` : JSON.stringify(v ?? null));

// Joins what changed here with what changed elsewhere, item by item. `base` remembers how each item looked after the last sync.
// When both sides changed the same item this PC wins, except the first time, when the account wins.
function merge(base, local, remote, hash, first) {
  const out = new Map();
  for (const k of new Set([...local.keys(), ...remote.keys()])) {
    const l = local.get(k), r = remote.get(k), hl = local.has(k) ? hash(l) : '', hr = remote.has(k) ? hash(r) : '', b = base[k] || '';
    const pick = hl === hr || hl === b ? 'r' : hr === b ? 'l' : !hl ? 'r' : !hr ? 'l' : first ? 'r' : 'l';
    if (pick === 'r' ? remote.has(k) : local.has(k)) out.set(k, pick === 'r' ? r : l);
  }
  return out;
}

const SAY = { wrong: 'The username or the password is not right.', taken: 'That username is already taken.', name: 'Use letters, digits, dots or an email address, at least 3 characters.', slow: 'Too many tries. Wait a while and try again.', big: 'There is too much to save.', signedout: 'This PC was signed out of your account.', server: 'The account server has a problem. Try again later.' };
class Account {
  // parts: { name: { read(): Map, apply(Map): void|Promise, plain?(value), keep?: true } }. keep: things removed elsewhere stay on this PC.
  constructor({ file, safe, send, parts, changed = () => {}, pc = '' }) { Object.assign(this, { file, safe, send, parts, changed, pc }); this.state = null; this.busy = null; this.error = ''; this.need = ''; if (fs.existsSync(file)) try { this.state = JSON.parse(safe.decryptString(fs.readFileSync(file))); } catch { this.error = 'Sign in again: the account file on this PC cannot be opened.'; } }
  get name() { return this.state?.name || ''; }
  info() { const s = this.state; return { name: this.name, last: s?.last || 0, busy: !!this.busy, error: this.error, need: this.need, what: s?.what || {} }; }
  save() { fs.writeFileSync(this.file + '.tmp', this.safe.encryptString(JSON.stringify(this.state))); fs.renameSync(this.file + '.tmp', this.file); }
  forget() { this.state = null; this.error = this.need = ''; fs.rmSync(this.file, { force: true }); this.changed(); }
  async ask(body) {
    let r; try { r = await this.send(body); } catch { throw Object.assign(new Error('The account server cannot be reached. Check your connection.'), { code: 'offline' }); }
    if (r.error) throw Object.assign(new Error(SAY[r.error] || 'That did not work. Try again later.'), { code: r.error }); return r;
  }
  begin(name, token, key) { this.state = { name: cleanName(name), token, key: key.toString('base64'), rev: 0, base: {}, last: 0, what: Object.fromEntries(Object.keys(this.parts).map((k) => [k, true])) }; this.error = ''; this.save(); this.changed(); }
  async locks(name, pass, key) { const code = newCode(), a = await keys(name, pass), c = await keys(name, plainCode(code)); return { code, body: { name, auth: a.auth, code: c.auth, wraps: { pass: seal(a.key, key), code: seal(c.key, key) } } }; }
  async join(name, pass) { const key = crypto.randomBytes(32), l = await this.locks(name, pass, key), r = await this.ask({ do: 'join', ...l.body, pc: this.pc }); this.begin(name, r.token, key); return l.code; }
  async login(name, pass) { const k = await keys(name, pass), r = await this.ask({ do: 'login', name, auth: k.auth, pc: this.pc }); this.begin(name, r.token, open(k.key, r.wraps.pass)); }
  async recover(name, code, pass) { const c = await keys(name, plainCode(code)), r = await this.ask({ do: 'code', name, code: c.auth }), key = open(c.key, r.wraps.code), l = await this.locks(name, pass, key), n = await this.ask({ do: 'reset', was: c.auth, ...l.body, pc: this.pc }); this.begin(name, n.token, key); return l.code; }
  async password(old, pass) { const s = this.state, o = await keys(s.name, old), l = await this.locks(s.name, pass, Buffer.from(s.key, 'base64')), r = await this.ask({ do: 'reset', old: o.auth, ...l.body, pc: this.pc }); s.token = r.token; this.save(); return l.code; }
  async leave() { const t = this.state?.token; this.forget(); if (t) await this.send({ do: 'leave', token: t }).catch(() => {}); }
  async remove(pass) { const k = await keys(this.name, pass); await this.ask({ do: 'delete', name: this.name, auth: k.auth }); this.forget(); }
  choose(what) { for (const k of Object.keys(this.parts)) if (k in what) this.state.what[k] = !!what[k]; this.save(); this.changed(); }

  sync() { return this.busy ||= this.run().then(() => { this.error = ''; }, (e) => { if (e.code === 'signedout') this.forget(); this.error = e.message; }).finally(() => { this.busy = null; this.changed(); }); }
  async run() {
    const s = this.state; if (!s) return; this.changed(); const key = Buffer.from(s.key, 'base64');
    const hashOf = (p) => (v) => crypto.createHmac('sha256', key).update(stable(p.plain ? p.plain(v) : v)).digest('base64').slice(0, 22);
    for (let turn = 0; turn < 4; turn++) {
      const got = await this.ask({ do: 'get', token: s.token }), remote = got.rev ? JSON.parse(await gunzip(open(key, JSON.parse(got.box)))) : {}, parcel = { ...remote }, base = {};
      if (this.state !== s) return; // signed out meanwhile
      for (const [name, p] of Object.entries(this.parts)) {
        if (!s.what[name]) { delete s.base[name]; continue; }
        if (p.wait?.(remote[name])) { base[name] = s.base[name]; continue; } // a locked vault takes no part
        const hash = hashOf(p), there = new Map(p.unpack ? p.unpack(remote[name]) : remote[name] || []), here = p.read(); let b = got.rev && remote[name] ? s.base[name] : null; // an empty server never deletes anything here
        if (b && !p.keep && !here.size && Object.keys(b).length > 3) b = null; // everything gone at once is a lost file, not a wish
        const all = merge(b || {}, here, there, hash, !b);
        if (all.size !== here.size || [...all].some(([k, v]) => !here.has(k) || hash(here.get(k)) !== hash(v))) await p.apply(all, here);
        const now = p.read(); base[name] = {}; for (const [k, v] of now) { if (all.has(k)) base[name][k] = hash(all.get(k)); else if (p.keep && b?.[k]) base[name][k] = b[k]; }
        parcel[name] = p.pack ? p.pack(all, remote[name]) : [...all];
        if (p.after) p.after();
      }
      const same = got.rev && stable(Object.fromEntries(Object.entries(parcel).map(([n, v]) => [n, this.parts[n]?.same ? this.parts[n].same(v, remote[n]) : v]))) === stable(remote);
      if (same) s.rev = got.rev;
      else {
        const box = JSON.stringify(seal(key, await gzip(JSON.stringify(parcel))));
        try { s.rev = (await this.ask({ do: 'put', token: s.token, rev: got.rev, box })).rev; } catch (e) { if (e.code === 'newer') continue; throw e; } // another PC was faster: join again
      }
      if (this.state !== s) return;
      s.base = base; s.last = Date.now(); this.save(); return;
    }
    throw new Error('Another PC is saving at the same time. Trying again soon.');
  }
}
module.exports = { Account, merge, stable, keys, cleanName };
