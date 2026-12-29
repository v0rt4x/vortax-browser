// The password vault: node test/vault.cjs
const assert = require('node:assert'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { Vault, strength, generate, totp, pack, unpack, toCsv, FORM } = require('../src/vault.js'), { readPasswords } = require('../src/importer.js');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vtx-vault-')), file = path.join(dir, 'p.bin');
const safe = { isEncryptionAvailable: () => true, encryptString: (s) => Buffer.from(s), decryptString: (b) => b.toString() }; // no Windows layer, so the test sees what lies under it
(async () => {
  // a file from an older version
  fs.writeFileSync(file, JSON.stringify([{ origin: 'https://a.test', user: 'me', pass: 'first-Pass-1' }])); let v = new Vault(file, safe);
  assert.equal(v.items[0].type, 'login'); assert.equal(v.health().get(v.items[0].id).old, false);
  v.put({ origin: 'https://a.test', user: 'me', pass: 'second-Pass-2' }); assert.equal(v.items.length, 1); assert.equal(v.items[0].was[0].pass, 'first-Pass-1');
  const card = v.save({ type: 'card', number: '4242 4242 4242 4242', holder: 'Test Person', month: '3', year: '2031', cvc: '123' }); assert.equal(v.find(card).number, '4242424242424242');
  assert.deepEqual([FORM.card(v.find(card))['cc-exp'], FORM.card(v.find(card))['cc-exp-year']], ['03/31', '2031']);
  assert.throws(() => v.save({ type: 'login', origin: 'not a site', user: 'x', pass: 'y' }), /website/); assert.throws(() => v.save({ type: 'odd' }), /type/);
  // master password
  await assert.rejects(v.protect('short'), /8/); const code = await v.protect('correct horse'); assert.match(code, /^([A-Z2-9]{5}-){4}[A-Z2-9]{5}$/);
  const disk = () => fs.readFileSync(file, 'utf8'); assert.ok(!/second-Pass|4242|a\.test/.test(disk()) && !disk().includes(code));
  v = new Vault(file, safe); assert.ok(v.locked && !v.items.length); const before = disk();
  assert.throws(() => v.flush(), /locked/); assert.throws(() => v.save({ type: 'note', note: 'x' }), /locked/); assert.equal(disk(), before);
  v = new Vault(file, safe); assert.equal(await v.unlock('wrong horse'), false); assert.ok(v.locked); assert.equal(await v.unlock('correct horse'), true); assert.equal(v.items.length, 2);
  const key = v.key; v.lock(); assert.ok(v.locked && !v.items.length && key.every((b) => b === 0)); assert.equal(await v.unlock(code.toLowerCase().replace(/-/g, ' ')), true);
  const next = await v.protect('another horse'); v = new Vault(file, safe); assert.equal(await v.unlock('correct horse'), false); assert.equal(await v.unlock(code), false); assert.equal(await v.unlock(next), true);
  const bent = JSON.parse(disk()); bent.box.data = 'AAAA' + bent.box.data.slice(4); fs.writeFileSync(file + '2', JSON.stringify(bent)); await assert.rejects(new Vault(file + '2', safe).unlock('another horse')); // a changed file never opens
  const one = v.items[0].id; v.remove(one); assert.ok(!v.find(one)); v.restore(one); assert.ok(v.find(one) && !v.trash.length && !('gone' in v.find(one)));
  v.unprotect(); assert.ok(!new Vault(file, safe).locked);
  // another Windows account
  const alien = new Vault(file, { ...safe, decryptString: () => { throw new Error('no'); } }); assert.ok(alien.foreign); assert.throws(() => alien.flush(), /another Windows/);
  // health and leaks
  v.items = []; for (const [o, p, c] of [['a', 'password123', 1], ['b', 'Xk9#mQ2$vLp7!wRz', Date.now()], ['c', 'Xk9#mQ2$vLp7!wRz', Date.now()]]) v.put({ origin: `https://${o}.test`, user: 'u', pass: p, changed: c });
  const h = [...v.health().values()]; assert.deepEqual(h[0], { weak: true, reused: false, old: true }); assert.deepEqual(h[1], { weak: false, reused: true, old: false });
  const asked = []; const r = await v.leaks(async (u) => { asked.push(u); if (u.endsWith('CBFDA')) return 'C6008F9CAB4083784CBD1874F76618D2A97:2254650\r\n0000:0'; throw new Error('down'); });
  assert.deepEqual(Object.values(r.hit), [2254650]); assert.equal(r.failed, 1); assert.ok(asked.length === 2 && asked.every((u) => /range\/[0-9A-F]{5}$/.test(u)));
  for (const p of ['12345678', 'azerty2024', 'aaaaaaaaaaaa', 'samuel99']) assert.ok(strength(p, ['samuel@a.test']) < 2, p); assert.ok(strength('correct horse battery') >= 3);
  // generator
  for (let i = 0; i < 300; i++) { const p = generate({ length: 12 }); assert.ok(p.length === 12 && /[a-z]/.test(p) && /[A-Z]/.test(p) && /\d/.test(p) && /[^\w]|_/.test(p), p); } assert.match(generate({ length: 30, upper: false, digits: false, symbols: false }), /^[a-z]{30}$/); assert.ok(strength(generate()) === 4);
  // authenticator, with the published test values
  const S = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'; assert.equal(totp(`otpauth://totp/x?secret=${S}&digits=8`, 59000).code, '94287082'); assert.equal(totp(S, 1111111109000).code, '081804'); assert.equal(totp('no!'), null);
  // backup and CSV
  const file2 = await pack(v.items, 'backup pass'); assert.ok(!file2.includes('password123')); await assert.rejects(unpack(file2, 'wrong pass'), /does not open/); assert.equal((await unpack(file2, 'backup pass')).length, 3); await assert.rejects(unpack('{}', 'x'), /not a VORTAX/);
  const back = readPasswords(toCsv([{ title: 'T', origin: 'https://a.test', user: 'u', pass: 'a"b,c', note: 'line\ntwo', totp: S }]))[0]; assert.deepEqual([back.title, back.pass, back.note, back.totp], ['T', 'a"b,c', 'line\ntwo', S]);
  fs.rmSync(dir, { recursive: true }); console.log('vault: all passed');
})().catch((e) => { console.error(e); process.exit(1); });
