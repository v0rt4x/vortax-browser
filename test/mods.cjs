// Mods and page tweaks: node test/mods.cjs
const assert = require('node:assert'), { TWEAKS, cssFor, cleanMod } = require('../src/mods.js');
const s = { tweaks: ['calm', 'gone'], siteCss: [{ site: 'a.test', css: 'x{}', on: true }, { site: '*', css: 'y{}', on: true }, { site: 'a.test', css: 'off{}', on: false }] };
assert.equal(cssFor('https://www.a.test/p', s), `${TWEAKS.calm[2]}\nx{}\ny{}`); assert.equal(cssFor('https://sub.a.test/', s), `${TWEAKS.calm[2]}\nx{}\ny{}`);
assert.equal(cssFor('https://nota.test/', s), `${TWEAKS.calm[2]}\ny{}`); assert.equal(cssFor('vortax://settings/', s), ''); assert.equal(cssFor('https://a.test/', { tweaks: [], siteCss: [] }), '');
assert.deepEqual(cleanMod({ name: ' Mine ', accent: 'custom', accentColor: '#AABBCC', inkColor: 'url(x)', wallpaper: 'custom', scheme: 'dark', tweaks: ['grey', 'nope'], siteCss: [{ site: '*', css: 'x' }], mode: 'direct' }), { name: 'Mine', accent: 'custom', accentColor: '#AABBCC', scheme: 'dark', tweaks: ['grey'] });
for (const bad of [null, [], 'x', {}, { name: '' }, { name: 'only a name' }, { name: 'x', accent: '"><b>' }]) assert.equal(cleanMod(bad), null);
console.log('mods: all passed');
