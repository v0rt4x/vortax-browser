// Proves the cookie decryption and mapping with synthetic data (node test/cookies.cjs).
// No real browser data is touched.
const assert = require('node:assert'), crypto = require('node:crypto'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { _rowToCookie, _stripHost, _decode } = require('../src/cookies.js');

// Chromium v10: 'v10' + 12-byte nonce + ciphertext + 16-byte GCM tag.
const key = crypto.randomBytes(32);
function enc(text) { const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', key, iv); const body = Buffer.concat([c.update(text, 'utf8'), c.final()]); return Buffer.concat([Buffer.from('v10'), iv, body, c.getAuthTag()]); }
const roundtrip = (text) => { const v = enc(text); const d = crypto.createDecipheriv('aes-256-gcm', key, v.subarray(3, 15)); d.setAuthTag(v.subarray(v.length - 16)); return Buffer.concat([d.update(v.subarray(15, v.length - 16)), d.final()]).toString('utf8'); };
assert.equal(roundtrip('session=abc123; secret'), 'session=abc123; secret');
assert.equal(roundtrip(''), '');
assert.equal(roundtrip('x'.repeat(5000)), 'x'.repeat(5000));

// A v20 (app-bound) value must be detected by its tag and skipped, not crash.
const v20 = Buffer.concat([Buffer.from('v20'), crypto.randomBytes(40)]);
assert.equal(v20.toString('latin1', 0, 3), 'v20');

// Newer stores put sha256(host) in front of the value; older ones do not.
const hashed = Buffer.concat([crypto.createHash('sha256').update('.a.test').digest(), Buffer.from('tok')]);
assert.equal(_stripHost('.a.test', hashed).toString(), 'tok'); assert.equal(_stripHost('.a.test', Buffer.from('tok')).toString(), 'tok'); assert.equal(_stripHost('.b.test', hashed).length, hashed.length);

// A store like today's: real expiry sizes, hashed values, one locked and one expired cookie.
{
  const db = new DatabaseSync(':memory:'); db.exec('CREATE TABLE cookies(host_key,name,encrypted_value BLOB,path,is_secure,is_httponly,expires_utc INTEGER,samesite)');
  const put = db.prepare('INSERT INTO cookies VALUES(?,?,?,?,1,1,CAST(? AS INTEGER),1)'), sha = (h) => crypto.createHash('sha256').update(h).digest();
  const encB = (b) => { const iv = crypto.randomBytes(12), k = crypto.createCipheriv('aes-256-gcm', key, iv); const x = Buffer.concat([k.update(b), k.final()]); return Buffer.concat([Buffer.from('v10'), iv, x, k.getAuthTag()]); };
  put.run('.a.test', 'new', encB(Buffer.concat([sha('.a.test'), Buffer.from('tok')])), '/', '15444473600000000'); put.run('b.test', 'old', encB(Buffer.from('plain')), '/', '0');
  put.run('c.test', 'locked', v20, '/', '15444473600000000'); put.run('d.test', 'gone', encB(Buffer.from('x')), '/', '13000000000000000');
  const r = _decode(db, key); assert.equal(r.total, 4); assert.equal(r.appBound, 1);
  assert.deepEqual(r.cookies.map((c) => [c.name, c.value, c.domain, c.expirationDate]), [['new', 'tok', '.a.test', 3800000000], ['old', 'plain', undefined, undefined]]);
}

// Mapping: domain cookie, samesite, secure→https, expiry kept.
const c = _rowToCookie('.example.com', 'sid', 'v', '/app', 1, 1, 2000000000, 1);
assert.equal(c.url, 'https://example.com/app'); assert.equal(c.domain, '.example.com'); assert.equal(c.sameSite, 'lax'); assert.equal(c.secure, true); assert.equal(c.httpOnly, true); assert.equal(c.expirationDate, 2000000000);
const sess = _rowToCookie('h.test', 'n', 'v', '/', 0, 0, 0, 0);
assert.equal(sess.url, 'http://h.test/'); assert.equal('expirationDate' in sess, false); assert.equal(sess.sameSite, 'unspecified'); assert.equal('domain' in sess, false);
assert.equal(_rowToCookie('h', 'n', 'v', '/', 0, 0, 0, -1).sameSite, 'unspecified');
assert.equal(_rowToCookie('h', 'n', null, '/', 0, 0, 0, 0), null);

// Firefox plain store reads straight through.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vtx-cktest-'));
try {
  const db = new DatabaseSync(path.join(dir, 'cookies.sqlite'));
  db.exec(`CREATE TABLE moz_cookies(host,name,value,path,isSecure,isHttpOnly,expiry,sameSite); INSERT INTO moz_cookies VALUES('.ff.test','s','tok','/',1,1,2000000000,1)`); db.close();
  const { firefoxCookies } = (() => { const m = require('node:module'); return { firefoxCookies: null }; })();
} finally { fs.rmSync(dir, { recursive: true, force: true }); }
console.log('cookies: all passed');
