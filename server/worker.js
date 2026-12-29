// VORTAX account server, for Cloudflare Workers with a D1 database. It keeps one locked parcel per account and
// cannot open it: the key is made from the password on the person's own PC and never comes here.
const MAX = 4_000_000, PART = 1_500_000; // a D1 row holds 2 MB at most, so a parcel is cut into parts
class Stop extends Error { constructor(why, status = 400) { super(why); this.status = status; } }
const reply = (body, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'x-robots-tag': 'noindex' } });
const now = () => Math.floor(Date.now() / 1000), hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
const sha = async (s) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))), random = (n) => hex(crypto.getRandomValues(new Uint8Array(n)));

export default {
  async fetch(req, env) {
    if (req.method !== 'POST') return reply({ vortax: 'account server' });
    try {
      if (Number(req.headers.get('content-length') || 0) > MAX + 20000) throw new Stop('big', 413);
      let x; try { x = await req.json(); } catch { throw new Stop('bad'); }
      if (!x || typeof x !== 'object' || !Object.hasOwn(DO, x.do)) throw new Stop('bad');
      return reply(await DO[x.do](new Call(env.DB, x, await sha(`vortax${new Date().toISOString().slice(0, 10)}${req.headers.get('cf-connecting-ip') || ''}`))));
    } catch (e) {
      if (e instanceof Stop) return reply({ error: e.message }, e.status);
      console.error(e.message); return reply({ error: 'server' }, 500);
    }
  },
};

class Call {
  constructor(db, x, ip) { this.db = db; this.x = x; this.ip = ip; this.name = typeof x.name === 'string' ? x.name.trim().toLowerCase() : ''; }
  q(sql, ...a) { return this.db.prepare(sql).bind(...a); }
  text(k, min, max) { const v = this.x[k]; if (typeof v !== 'string' || v.length < min || v.length > max) throw new Stop(v?.length > max && k === 'box' ? 'big' : 'bad'); return v; }
  secret(k) { const v = this.text(k, 43, 43); if (!/^[\w-]+$/.test(v)) throw new Stop('bad'); return v; }
  wraps() { const w = JSON.stringify(this.x.wraps ?? null); if (typeof this.x.wraps !== 'object' || !this.x.wraps || w.length > 2000) throw new Stop('bad'); return w; }
  // The address is kept only as a fingerprint that changes every day.
  async slow(...rules) { const r = await this.db.batch(rules.map(([who, , sec]) => this.q('SELECT count(*) n FROM tries WHERE who=? AND at>?', who, now() - sec))); if (r.some((x, i) => x.results[0].n >= rules[i][1])) throw new Stop('slow', 429); }
  async tried(...who) { await this.db.batch([...who.map((w) => this.q('INSERT INTO tries VALUES(?,?)', w, now())), this.q('DELETE FROM tries WHERE rowid IN (SELECT rowid FROM tries WHERE at<? LIMIT 50)', now() - 86400)]); }
  // The secret is a 32-byte key that already took the PC a slow calculation, so one salted hash is enough here.
  async enter(field, given) {
    const n = await sha('n' + this.name), p = `p${this.ip}${n}`, i = `i${this.ip}`; await this.slow([p, 8, 900], [n, 60, 3600], [i, 100, 3600]);
    const u = await this.q('SELECT * FROM users WHERE name=?', this.name).first(), h = await sha((u?.salt || 'none') + given);
    if (!u || h !== u[field]) { await this.tried(p, n, i); throw new Stop('wrong', 403); } // the same answer for a name that does not exist
    return u;
  }
  async open(user) { const t = random(32), pc = String(this.x.pc ?? '').replace(/\p{C}/gu, '').slice(0, 60); return { t, add: this.q('INSERT INTO tokens VALUES(?,?,?,?)', await sha(t), user, pc, now()) }; }
  async me() {
    this.hash = await sha(this.text('token', 64, 64)); const u = await this.q('SELECT u.id, u.rev, t.seen FROM tokens t JOIN users u ON u.id=t.user WHERE t.hash=?', this.hash).first(); if (!u) throw new Stop('signedout', 401);
    if (now() - u.seen > 3600) await this.q('UPDATE tokens SET seen=? WHERE hash=?', now(), this.hash).run(); return u; // at most once an hour, to stay far below the free limits
  }
}

const DO = {
  async join(c) {
    if (!/^[\p{L}\p{N}._@+-]{3,100}$/u.test(c.name)) throw new Stop('name');
    const auth = c.secret('auth'), code = c.secret('code'), wraps = c.wraps(), salt = random(16), j = `j${c.ip}`; await c.slow([j, 20, 86400]); await c.tried(j);
    const u = await c.q('INSERT INTO users(name,salt,pass,code,wraps,at) VALUES(?,?,?,?,?,?) ON CONFLICT(name) DO NOTHING RETURNING id', c.name, salt, await sha(salt + auth), await sha(salt + code), wraps, now()).first(); if (!u) throw new Stop('taken', 409);
    const k = await c.open(u.id); await k.add.run(); return { token: k.t };
  },
  async login(c) { const u = await c.enter('pass', c.secret('auth')), k = await c.open(u.id); await k.add.run(); return { token: k.t, wraps: JSON.parse(u.wraps) }; },
  // Recovery, step 1: the parcel's key, still locked with the code.
  async code(c) { const u = await c.enter('code', c.secret('code')); return { wraps: JSON.parse(u.wraps) }; },
  // Step 2, and also a normal change of password: signs every other PC out.
  async reset(c) {
    const u = 'old' in c.x ? await c.enter('pass', c.secret('old')) : await c.enter('code', c.secret('was')), auth = c.secret('auth'), code = c.secret('code'), wraps = c.wraps(), salt = random(16), k = await c.open(u.id);
    await c.db.batch([c.q('UPDATE users SET salt=?, pass=?, code=?, wraps=? WHERE id=?', salt, await sha(salt + auth), await sha(salt + code), wraps, u.id), c.q('DELETE FROM tokens WHERE user=?', u.id), k.add]); return { token: k.t };
  },
  async get(c) {
    const u = await c.me(), [r, p] = await c.db.batch([c.q('SELECT rev FROM users WHERE id=?', u.id), c.q('SELECT data FROM boxes WHERE user=?1 AND rev=(SELECT rev FROM users WHERE id=?1) ORDER BY part', u.id)]);
    if (!r.results.length) throw new Stop('signedout', 401); return { rev: r.results[0].rev, box: p.results.map((x) => x.data).join('') };
  },
  // Only on top of the version this PC has seen. One transaction: all parts and the new number, or nothing.
  async put(c) {
    const u = await c.me(), box = c.text('box', 1, MAX), rev = c.x.rev; if (!Number.isInteger(rev) || rev < 0) throw new Stop('bad');
    const parts = []; for (let i = 0; i < box.length; i += PART) parts.push(c.q('INSERT INTO boxes SELECT ?1,?2+1,?3,?4 WHERE (SELECT rev FROM users WHERE id=?1)=?2', u.id, rev, parts.length, box.slice(i, i + PART)));
    const done = await c.db.batch([...parts, c.q('UPDATE users SET rev=rev+1 WHERE id=? AND rev=?', u.id, rev), c.q('DELETE FROM boxes WHERE user=?1 AND rev<(SELECT rev FROM users WHERE id=?1)', u.id)]);
    if (!done[parts.length].meta.changes) throw new Stop('newer', 409); return { rev: rev + 1 };
  },
  async pcs(c) { const u = await c.me(), r = await c.q('SELECT * FROM tokens WHERE user=? ORDER BY seen DESC LIMIT 50', u.id).all(); return { pcs: r.results.map((t) => ({ id: t.hash.slice(0, 16), pc: t.pc, seen: t.seen, this: t.hash === c.hash })) }; },
  async drop(c) { const u = await c.me(); await c.q('DELETE FROM tokens WHERE user=? AND substr(hash,1,16)=?', u.id, c.text('id', 16, 16)).run(); return {}; },
  async leave(c) { await c.q('DELETE FROM tokens WHERE hash=?', await sha(c.text('token', 64, 64))).run(); return {}; },
  async delete(c) { const u = await c.enter('pass', c.secret('auth')); await c.db.batch(['boxes', 'tokens'].map((t) => c.q(`DELETE FROM ${t} WHERE user=?`, u.id)).concat(c.q('DELETE FROM users WHERE id=?', u.id))); return {}; },
};
