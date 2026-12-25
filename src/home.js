// Weather, news and place search for the new tab page. Plain functions: main.js
// passes the fetcher, so every request follows the hidden route.
const EDITIONS = { US: 'en-US US en', GB: 'en-GB GB en', IE: 'en-IE IE en', CA: 'en-CA CA en', AU: 'en-AU AU en', IN: 'en-IN IN en', SG: 'en-SG SG en', ZA: 'en ZA en', MA: 'fr MA fr', FR: 'fr FR fr', BE: 'fr BE fr', CH: 'fr CH fr', EG: 'ar EG ar', AE: 'ar AE ar', SA: 'ar SA ar', LB: 'ar LB ar', ES: 'es ES es', MX: 'es-419 MX es-419', AR: 'es-419 AR es-419', DE: 'de DE de', AT: 'de AT de', IT: 'it IT it', NL: 'nl NL nl', PT: 'pt-PT PT pt-150', BR: 'pt-BR BR pt-419', SE: 'sv SE sv', NO: 'no NO no', DK: 'da DK da', FI: 'fi FI fi', PL: 'pl PL pl', RO: 'ro RO ro', CZ: 'cs CZ cs', HU: 'hu HU hu', BG: 'bg BG bg', GR: 'el GR el', TR: 'tr TR tr', UA: 'uk UA uk', RU: 'ru RU ru', JP: 'ja JP ja', KR: 'ko KR ko', ID: 'id ID id' };
const TOPICS = ['WORLD', 'NATION', 'BUSINESS', 'TECHNOLOGY', 'ENTERTAINMENT', 'SPORTS', 'SCIENCE', 'HEALTH'];

const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const text = (s) => s.replace(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/, '$1').replace(/&(?:#(\d+)|#x([0-9a-f]+)|(\w+));/gi, (all, d, x, n) => { const c = d ? +d : x ? parseInt(x, 16) : 0; return c ? (c < 0x110000 ? String.fromCodePoint(c) : '') : NAMED[n] ?? all; }).trim();
function parseNews(xml, limit = 12) {
  const out = [];
  for (const [, item] of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    const get = (tag) => text(item.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`))?.[1] || '');
    const url = get('link'), source = get('source'), at = Date.parse(get('pubDate')); let title = get('title');
    if (source && title.endsWith(` - ${source}`)) title = title.slice(0, -source.length - 3);
    if (/^https?:\/\//.test(url) && title) out.push({ title, url, source, at: at || 0 });
    if (out.length === limit) break;
  }
  return out;
}

async function news(fetchText, { country, topic }) {
  const [hl, gl, ceid] = (EDITIONS[country] || EDITIONS.US).split(' '), path = TOPICS.includes(topic) ? `/headlines/section/topic/${topic}` : '';
  try { const l = parseNews(await fetchText(`https://news.google.com/rss${path}?hl=${hl}&gl=${gl}&ceid=${gl}:${ceid}`)); if (l.length) return l; } catch {}
  return parseNews(await fetchText('https://feeds.bbci.co.uk/news/world/rss.xml')).map((x) => ({ ...x, source: x.source || 'BBC News' })); // hidden visitors are sometimes refused by the first one
}

// Rounded to about 10 km: enough for weather, less exact than the IP lookup.
async function weather(fetchText, { lat, lon }) {
  const r = JSON.parse(await fetchText(`https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(1)}&longitude=${lon.toFixed(1)}&current=temperature_2m,apparent_temperature,weather_code,is_day,wind_speed_10m&daily=weather_code,temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=5`));
  return { now: r.current.temperature_2m, feels: r.current.apparent_temperature, wind: r.current.wind_speed_10m, code: r.current.weather_code, day: !!r.current.is_day, days: r.daily.time.map((date, i) => ({ date, code: r.daily.weather_code[i], max: r.daily.temperature_2m_max[i], min: r.daily.temperature_2m_min[i] })) };
}

async function places(fetchText, q) {
  const r = JSON.parse(await fetchText(`https://geocoding-api.open-meteo.com/v1/search?count=6&language=en&name=${encodeURIComponent(q)}`));
  return (r.results || []).map((p) => ({ name: p.name, area: [p.admin1, p.country].filter(Boolean).join(', '), cc: p.country_code, lat: p.latitude, lon: p.longitude, zone: p.timezone }));
}

module.exports = { EDITIONS, TOPICS, parseNews, news, weather, places };
