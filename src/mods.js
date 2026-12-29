// Mods: a look (colours, background, sounds) saved under one name, and page tweaks for websites.
const { siteOf } = require('./store.js');

// Plain CSS, added by the browser. Nothing runs in the page, so a page is as fast with them as without.
const TWEAKS = {
  scroll: ['Slim scrollbars', 'Thin and quiet on every website.', '::-webkit-scrollbar{width:8px!important;height:8px!important}::-webkit-scrollbar-track{background:transparent!important}::-webkit-scrollbar-thumb{background:#8a86a8aa!important;border-radius:8px!important}*{scrollbar-width:auto!important;scrollbar-color:auto!important}'],
  warm: ['Warm evening light', 'Takes the cold blue out of pages.', 'html::after{content:""!important;position:fixed!important;inset:0!important;background:#ff8a1f24!important;pointer-events:none!important;z-index:2147483647!important}'],
  calm: ['Calm pages', 'Stops moving effects on websites. Videos still play.', '*,*::before,*::after{animation-duration:.001s!important;animation-iteration-count:1!important;transition-duration:.001s!important;scroll-behavior:auto!important}'],
  grey: ['Black and white', 'Every website without colour.', 'html{filter:grayscale(1)!important}'],
  links: ['Underline every link', 'Links are easier to see.', 'a[href]{text-decoration:underline!important;text-underline-offset:.15em!important}'],
};
function cssFor(url, s) {
  if (!/^https?:/.test(url)) return '';
  const host = siteOf(url), own = s.siteCss.filter((x) => x.on && (x.site === '*' || host === x.site || host.endsWith('.' + x.site)));
  return [...s.tweaks.map((k) => TWEAKS[k]?.[2]), ...own.map((x) => x.css)].filter(Boolean).join('\n');
}

// A mod file comes from anywhere, so only known fields with plain values are taken. It cannot carry page CSS.
const HEX = /^#[0-9a-f]{6}$/i, WORD = /^[a-z]{2,14}$/;
function cleanMod(m) {
  if (!m || typeof m !== 'object' || typeof m.name !== 'string' || !m.name.trim()) return null;
  const out = { name: m.name.trim().slice(0, 40) };
  for (const k of ['accent', 'wallpaper', 'soundPack', 'keyStyle']) if (typeof m[k] === 'string' && WORD.test(m[k])) out[k] = m[k];
  if (out.wallpaper === 'custom') delete out.wallpaper; // the picture itself is not in the file
  for (const k of ['accentColor', 'accentB', 'inkColor', 'color']) if (HEX.test(m[k])) out[k] = m[k]; else if (m[k] === '') out[k] = '';
  if (['dark', 'light', 'auto'].includes(m.scheme)) out.scheme = m.scheme;
  if (Array.isArray(m.tweaks)) out.tweaks = Object.keys(TWEAKS).filter((k) => m.tweaks.includes(k));
  return Object.keys(out).length > 1 ? out : null;
}
module.exports = { TWEAKS, cssFor, cleanMod };
