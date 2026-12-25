// Installs extensions from local .crx and .zip files, and from Opera GX.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const AdmZip = require('adm-zip');

const idFrom = (bytes) => [...bytes.toString('hex')].map((c) => String.fromCharCode(97 + parseInt(c, 16))).join('');

// Just enough protobuf to read the CRX3 header: length-delimited fields only.
function* fields(buf) {
  let i = 0;
  const varint = () => { let n = 0, m = 1, b; do { if (i >= buf.length) throw new Error('Damaged CRX header'); b = buf[i++]; n += (b & 127) * m; m *= 128; } while (b & 128); return n; };
  while (i < buf.length) {
    const tag = varint();
    if ((tag & 7) !== 2) throw new Error('Damaged CRX header');
    const n = varint(); if (i + n > buf.length) throw new Error('Damaged CRX header');
    yield [Math.floor(tag / 8), buf.subarray(i, i + n)]; i += n;
  }
}

function openCrx(buf) {
  if (buf.toString('latin1', 0, 4) !== 'Cr24') throw new Error('This is not a CRX file.');
  if (buf.readUInt32LE(4) !== 3) throw new Error('This CRX uses an old, unsafe format. Look for a newer version.');
  const size = buf.readUInt32LE(8), zip = buf.subarray(12 + size);
  const proofs = []; let signed;
  for (const [f, v] of fields(buf.subarray(12, 12 + size))) {
    if (f === 2) { const p = Object.fromEntries(fields(v)); proofs.push({ key: p[1], sig: p[2] }); }
    if (f === 10000) signed = v;
  }
  if (!signed) throw new Error('This CRX file is not signed.');
  const id = idFrom(Object.fromEntries(fields(signed))[1]);
  const proof = proofs.find((p) => p.key && idFrom(crypto.createHash('sha256').update(p.key).digest().subarray(0, 16)) === id);
  const len = Buffer.alloc(4); len.writeUInt32LE(signed.length);
  const data = Buffer.concat([Buffer.from('CRX3 SignedData\0'), len, signed, zip]);
  const ok = proof && crypto.verify('sha256', data, crypto.createPublicKey({ key: proof.key, format: 'der', type: 'spki' }), proof.sig);
  if (!ok) throw new Error('The signature does not match. The file was changed or damaged, so it was not installed.');
  return { id, key: proof.key.toString('base64'), zip };
}

function inspect(file) {
  const buf = fs.readFileSync(file);
  const crx = buf.toString('latin1', 0, 4) === 'Cr24' ? openCrx(buf) : { zip: buf };
  let zip; try { zip = new AdmZip(crx.zip); } catch { throw new Error('This file is not an extension.'); }
  const entry = zip.getEntries().filter((e) => /(^|\/)manifest\.json$/.test(e.entryName)).sort((a, b) => a.entryName.length - b.entryName.length)[0];
  if (!entry) throw new Error('There is no extension inside this file.');
  const root = entry.entryName.slice(0, -'manifest.json'.length);
  const text = zip.readAsText(entry).replace(/^\uFEFF/, '');
  const manifest = JSON.parse(text);
  if (!/^\d+(\.\d+){0,3}$/.test(manifest.version || '')) throw new Error('The extension has no valid version.');
  if (crx.key) manifest.key = crx.key;
  if (!crx.id) {
    if (!manifest.key) manifest.key = crypto.generateKeyPairSync('rsa', { modulusLength: 2048, publicKeyEncoding: { type: 'spki', format: 'der' }, privateKeyEncoding: { type: 'pkcs8', format: 'der' } }).publicKey.toString('base64');
    crx.id = idFrom(crypto.createHash('sha256').update(Buffer.from(manifest.key, 'base64')).digest().subarray(0, 16));
  }
  const local = /^__MSG_(\w+)__$/.exec(manifest.name || '');
  let name = manifest.name;
  if (local) for (const l of ['en', 'en_US', manifest.default_locale]) { const t = zip.getEntry(`${root}_locales/${l}/messages.json`); if (!t) continue; const m = Object.entries(JSON.parse(zip.readAsText(t).replace(/^\uFEFF/, ''))).find(([k]) => k.toLowerCase() === local[1].toLowerCase()); if (m) { name = m[1].message; break; } }
  return { id: crx.id, name, manifest, zip, root, signed: !!crx.zip && !!crx.key };
}

function place(found, dir) {
  const target = path.join(dir, found.id, `${found.manifest.version}_0`);
  fs.rmSync(target, { recursive: true, force: true });
  fs.mkdirSync(target, { recursive: true });
  for (const e of found.zip.getEntries()) {
    if (e.isDirectory || !e.entryName.startsWith(found.root)) continue;
    const rel = e.entryName.slice(found.root.length);
    const out = path.resolve(target, rel);
    if (!out.startsWith(target + path.sep) || /^_metadata\//.test(rel)) continue; // never write outside the folder
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, e.getData());
  }
  fs.writeFileSync(path.join(target, 'manifest.json'), JSON.stringify(found.manifest, null, 2));
  return target;
}

// Extensions the user added to another browser (not the ones it ships itself).
function listExtensions(profile) {
  const out = [];
  let prefs = {};
  for (const f of ['Preferences', 'Secure Preferences']) try { const x = JSON.parse(fs.readFileSync(path.join(profile, f), 'utf8')).extensions; Object.assign(prefs, x?.settings, x?.opsettings); } catch {}
  for (const [id, p] of Object.entries(prefs)) {
    if (p.location !== 1 || p.was_installed_by_default || !/^[a-p]{32}$/.test(id)) continue;
    const base = path.join(profile, 'Extensions', id);
    let versions = []; try { versions = fs.readdirSync(base).filter((v) => /^\d/.test(v)).sort((a, b) => a.localeCompare(b, 'en', { numeric: true })); } catch { continue; }
    if (!versions.length) continue;
    const dir = path.join(base, versions.pop());
    try {
      const m = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8').replace(/^\uFEFF/, ''));
      let name = m.name; const k = /^__MSG_(\w+)__$/.exec(name);
      if (k) for (const l of ['en', 'en_US', m.default_locale]) try { const t = JSON.parse(fs.readFileSync(path.join(dir, '_locales', l, 'messages.json'), 'utf8').replace(/^\uFEFF/, '')); const h = Object.entries(t).find(([x]) => x.toLowerCase() === k[1].toLowerCase()); if (h) { name = h[1].message; break; } } catch {}
      if (!m.key) continue;
      const note = [[/ad\s?block|ublock|adguard/i, 'Built into VORTAX'], [/webcrx/i, 'Built into VORTAX'], [/webrtc/i, 'Built into VORTAX'], [/ambient light/i, 'Built into VORTAX'], [/vpn/i, 'Cannot control the connection here'], [/wallet/i, 'Needs your recovery phrase to open your wallet again']].find(([re]) => re.test(name))?.[1] || '';
      out.push({ id, name, dir, version: m.version, note, off: !!p.disable_reasons?.length });
    } catch {}
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}
function copyExtension(ext, dir) {
  const target = path.join(dir, ext.id, path.basename(ext.dir));
  fs.rmSync(target, { recursive: true, force: true });
  fs.cpSync(ext.dir, target, { recursive: true, filter: (s) => path.basename(s) !== '_metadata' });
  return target;
}

module.exports = { inspect, place, listExtensions, copyExtension };
