// Bakes the filter engine that ships inside the app: node build/make-engine.js
const fs = require('node:fs');
const { execFile } = require('node:child_process');
const { LISTS, build } = require('../src/engine-build.js');
(async () => {
  const get = (u) => new Promise((ok, no) => execFile('curl', ['-fsSL', '--retry', '3', u], { maxBuffer: 5e7, encoding: 'utf8' }, (e, out) => (e ? no(e) : ok(out))));
  const [lists, cookies, resources] = await Promise.all([Promise.all(LISTS.core.map(get)), Promise.all(LISTS.cookies.map(get)), get(LISTS.resources)]);
  LISTS.core.forEach((u, i) => console.log(lists[i].split('\n').length, u, (lists[i].match(/^!#include .*/gm) || []).join(' ')));
  fs.mkdirSync('vendor/engine', { recursive: true });
  for (const [name, l] of [['full', [...lists, ...cookies]], ['nocookies', lists]]) {
    console.time(name);
    const out = build({ lists: l, resources });
    console.timeEnd(name);
    fs.writeFileSync(`vendor/engine/${name}.bin`, out);
    console.log(name, (out.length / 1e6).toFixed(1), 'MB');
  }
})();
