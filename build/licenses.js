// Collects the notices of everything that ships inside VORTAX.
const fs = require('node:fs'), path = require('node:path');
const root = path.join(__dirname, '..'), out = path.join(__dirname, 'licenses'); fs.mkdirSync(out, { recursive: true });
const lock = JSON.parse(fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8')).packages;
const parts = [];
for (const [p, x] of Object.entries(lock)) {
  if (!p || (x.dev && !/simple-icons$|adblocker-extended-selectors$|pdfjs-dist$|pdf-lib|fflate$|mammoth$|tesseract|mediabunny|gifenc$|qrcode-generator$/.test(p)) || !fs.existsSync(path.join(root, p))) continue;
  const f = fs.readdirSync(path.join(root, p)).find((n) => /^(licen[sc]e|copying|disclaimer)/i.test(n));
  parts.push(`${p.replace(/^.*node_modules\//, '')} ${x.version} (${x.license || 'see package'})\n${f ? fs.readFileSync(path.join(root, p, f), 'utf8').trim() : ''}`);
}
parts.push('Filter lists: EasyList, EasyPrivacy and their language lists (GPL-3.0 or CC BY-SA 3.0, https://easylist.to), AdGuard filters (GPL-3.0, https://github.com/AdguardTeam/AdguardFilters), uBlock Origin filters and scriptlets (GPL-3.0, https://github.com/uBlockOrigin/uAssets).');
parts.push('IP location data comes with the network files, see the network folder. Sponsor data: SponsorBlock (CC BY-NC-SA 4.0, https://sponsor.ajay.app).');
fs.writeFileSync(path.join(out, 'third-party.txt'), parts.join('\n\n' + '-'.repeat(70) + '\n\n'));
console.log(parts.length, 'notices');
