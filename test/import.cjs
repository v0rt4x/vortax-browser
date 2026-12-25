// Importer self-check with made-up profiles: node test/import.cjs
const assert = require('node:assert'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { findSources, readProfile, readPasswords } = require('../src/importer.js');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'vortax-import-')), roam = path.join(root, 'r'), local = path.join(root, 'l');
try {
  for (const rel of ['Google/Chrome', 'Microsoft/Edge', 'BraveSoftware/Brave-Browser']) for (const p of ['Default', 'Profile 1']) {
    const d = path.join(local, rel, 'User Data', p); fs.mkdirSync(d, { recursive: true });
    fs.writeFileSync(path.join(d, 'Preferences'), JSON.stringify({ profile: { name: p === 'Default' ? 'Me' : 'Work' }, download: { default_directory: 'D:\\Downloads' }, default_search_provider_data: { template_url_data: { url: 'https://www.bing.com/search?q={searchTerms}' } }, partition: { per_host_zoom_levels: { x: { 'zoom.test': 0.5108256 } } } }));
    fs.writeFileSync(path.join(d, 'Bookmarks'), JSON.stringify({ roots: { bookmark_bar: { type: 'folder', name: 'Bar', children: [{ type: 'url', name: 'A', url: 'https://a.test/' }, { type: 'folder', name: 'F', children: [{ type: 'url', name: 'B', url: 'https://b.test/' }] }] }, other: { type: 'folder', name: 'Other', children: [{ type: 'url', name: 'C', url: 'https://c.test/' }] } } }));
    const db = new DatabaseSync(path.join(d, 'History')); db.exec(`CREATE TABLE urls(url,title,visit_count,last_visit_time,hidden); INSERT INTO urls VALUES('https://a.test/','A',3,13380000000000000,0),('chrome://x','x',1,13380000000000000,0)`); db.close();
    fs.mkdirSync(path.join(d, 'Network'), { recursive: true });
    const fdb = new DatabaseSync(path.join(d, 'Network', 'Favicons') .replace('Network\\Favicons', 'Favicons')); // Favicons sits in the profile root
    fdb.exec(`CREATE TABLE icon_mapping(page_url,icon_id); CREATE TABLE favicon_bitmaps(icon_id,image_data,width);
      INSERT INTO icon_mapping VALUES('https://a.test/',1); INSERT INTO favicon_bitmaps VALUES(1,x'89504E47',32),(1,x'89504E47AA',16)`); fdb.close();
  }
  const f = path.join(roam, 'Mozilla/Firefox/Profiles/abc.default-release'); fs.mkdirSync(path.join(f, 'sessionstore-backups'), { recursive: true });
  const db = new DatabaseSync(path.join(f, 'places.sqlite'));
  db.exec(`CREATE TABLE moz_places(id,url,title,visit_count,last_visit_date,hidden); CREATE TABLE moz_bookmarks(id,type,parent,title,guid,fk,position);
    INSERT INTO moz_places VALUES(1,'https://ff.test/','FF',4,1735000000000000,0),(2,'place:x','',0,NULL,0);
    INSERT INTO moz_bookmarks VALUES(1,2,0,'','root________',NULL,0),(2,2,1,'toolbar','toolbar_____',NULL,0),(3,2,1,'tags','tags________',NULL,1),(4,2,2,'News','n',NULL,0),(5,1,4,'Site','s',1,0),(6,1,2,'On bar','b',1,1),(7,2,3,'tagged','t',NULL,0),(8,1,7,'','u',1,0)`); db.close();
  // One literal run, then a match that overlaps itself: "aaaa..." must repeat.
  const text = JSON.stringify({ windows: [{ tabs: [{ index: 2, pinned: true, entries: [{ url: 'https://old.test/' }, { url: 'https://now.test/', title: 'Now' }] }] }], pad: 'a'.repeat(300) });
  const tail = '"}', cut = text.length - tail.length - 299, head = Buffer.from(text.slice(0, cut));
  const run = (n) => { const o = []; for (n -= 15; n >= 255; n -= 255) o.push(255); o.push(n); return Buffer.from(o); };
  const size = Buffer.alloc(4); size.writeUInt32LE(text.length);
  fs.writeFileSync(path.join(f, 'sessionstore-backups/recovery.jsonlz4'), Buffer.concat([Buffer.from('mozLz40\0'), size, Buffer.from([0xff]), run(head.length), head, Buffer.from([1, 0]), run(299 - 4), Buffer.from([tail.length << 4]), Buffer.from(tail)]));

  const all = findSources(roam, local);
  assert.deepEqual(all.map((s) => s.name), ['Chrome (Me)', 'Chrome (Work)', 'Edge (Me)', 'Edge (Work)', 'Brave (Me)', 'Brave (Work)', 'Firefox']);
  for (const s of all.slice(0, 6)) { const r = readProfile(s);
    assert.deepEqual(r.bookmarks.map((b) => [b.title, b.folder, !!b.bar]), [['A', 'bar', false], ['B', 'F', true], ['C', 'Other', false]]);
    assert.equal(r.history.length, 1); assert.equal(new Date(r.history[0].last).getFullYear(), 2024);
    assert.equal(r.icons.length, 1); assert.equal(r.icons[0].host, 'a.test'); assert.equal(r.icons[0].type, 'image/png');
    assert.equal(r.extras.search.includes('bing.com'), true); assert.equal(r.extras.downloads, 'D:\\Downloads'); assert(Math.abs(r.extras.zooms['zoom.test'] - 1.1) < 0.05, 'zoom '+JSON.stringify(r.extras.zooms));
    assert.equal(r.tabs.length, 0); }
  const r = readProfile(all[6]);
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.bookmarks.map((b) => [b.title, b.folder]), [['On bar', 'bar'], ['Site', 'News']]);
  assert.equal(r.history[0].last, 1735000000000); assert.deepEqual(r.tabs, [{ url: 'https://now.test/', title: 'Now', pinned: true }]);
  assert.equal(readPasswords('"url","username","password","httpRealm"\r\n"https://a.test","me","p,""w"\r\n')[0].pass, 'p,"w');
  console.log('import: all passed');
} finally { fs.rmSync(root, { recursive: true, force: true }); }
