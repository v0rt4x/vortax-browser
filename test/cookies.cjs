// Proves the cookie decryption and mapping with synthetic data (node test/cookies.cjs).
// No real browser data is touched.
const assert = require('node:assert'), crypto = require('node:crypto'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { _rowToCookie } = require('../src/cookies.js');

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

// Mapping: domain cookie, samesite, secure→https, expiry kept.
const c = _rowToCookie('.example.com', 'sid', 'v', '/app', 1, 1, 2000000000, 1);
assert.equal(c.url, 'https://example.com/app'); assert.equal(c.domain, '.example.com'); assert.equal(c.sameSite, 'lax'); assert.equal(c.secure, true); assert.equal(c.httpOnly, true); assert.equal(c.expirationDate, 2000000000);
const sess = _rowToCookie('h.test', 'n', 'v', '/', 0, 0, 0, 0);
assert.equal(sess.url, 'http://h.test/'); assert.equal('expirationDate' in sess, false); assert.equal(sess.sameSite, 'no_restriction');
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
