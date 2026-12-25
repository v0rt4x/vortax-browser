// New tab feeds: node test/home.cjs
const assert = require('node:assert'), { parseNews, news, EDITIONS } = require('../src/home.js');
const xml = `<rss><channel><title>x</title><item><title>Rock &amp; roll &#39;n&#39; &#x27;more&#x27; - The Paper</title><link>https://n.test/a?b=1&amp;c=2</link><pubDate>Fri, 25 Dec 2026 07:00:00 GMT</pubDate><source url="https://p.test">The Paper</source></item>
<item><title><![CDATA[Plain <b>tag</b>]]></title><link>https://n.test/2</link></item><item><title>bad</title><link>javascript:alert(1)</link></item><item><title></title><link>https://n.test/3</link></item></channel></rss>`;
const l = parseNews(xml);
assert.deepEqual(l.map((x) => x.title), ["Rock & roll 'n' 'more'", 'Plain <b>tag</b>']); assert.equal(l[0].url, 'https://n.test/a?b=1&c=2'); assert.equal(l[0].source, 'The Paper'); assert.equal(l[0].at, Date.UTC(2026, 11, 25, 7)); assert.equal(parseNews(xml, 1).length, 1);
for (const e of Object.values(EDITIONS)) assert.equal(e.split(' ').length, 3);
(async () => {
  const asked = []; const r = await news(async (u) => { asked.push(u); if (asked.length === 1) throw new Error('429'); return xml; }, { country: 'MA', topic: 'SPORTS' });
  assert.match(asked[0], /topic\/SPORTS\?hl=fr&gl=MA&ceid=MA:fr$/); assert.match(asked[1], /bbci/); assert.equal(r[1].source, 'BBC News');
  console.log('home: all passed');
})();
