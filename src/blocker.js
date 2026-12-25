// Decides what gets blocked, and supplies page-side rules to the tab preload.
const fs = require('node:fs');
const path = require('node:path');
const { Worker } = require('node:worker_threads');
const { FiltersEngine, Request } = require('@ghostery/adblocker');
const { parse } = require('tldts-experimental');
const { LISTS, env } = require('./engine-build.js');

const EMPTY_JS = 'data:application/javascript,';
const EMPTY_GIF = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
// Files a site hosts itself only to see whether they load. The ad networks a
// real one would call are blocked separately, so letting them through is safe.
const BAIT = /\/(?:show[-_]?|prebid[-_]?|detect[-_]?|pop[-_]?)?(?:ads?|advert|advertisements?|advertising|adsense|banner[-_]?ads?|dfp|fuckadblock|blockadblock)(?:[-_]?(?:prebid|loader|banner|test|min))?(?:\.min)?\.js(?:\?|$)/i;
const MAX_AGE = 24 * 3600e3;

class Blocker {
  constructor({ bundled, cacheDir, settings }) {
    this.bundled = bundled;
    this.cache = path.join(cacheDir, 'filters');
    this.settings = settings;
    this.engine = null;
    this.updated = 0;
  }

  get name() { return this.settings().cookieBanners ? 'full.bin' : 'nocookies.bin'; }

  load() {
    const saved = path.join(this.cache, this.name);
    for (const file of [saved, path.join(this.bundled, this.name)]) {
      try {
        const engine = FiltersEngine.deserialize(fs.readFileSync(file));
        engine.updateEnv(env());
        this.engine = engine;
        this.updated = file === saved ? fs.statSync(file).mtimeMs : 0;
        return;
      } catch { /* missing, damaged or from an older version: use the bundled one */ }
    }
  }

  // Lists download through the browser session, so they follow the hidden route.
  async refresh(fetchText, force = false) {
    if (this.busy || (!force && Date.now() - this.updated < MAX_AGE)) return false;
    this.busy = true;
    try {
      const urls = [...LISTS.core, ...LISTS.cookies, LISTS.resources];
      const texts = new Array(urls.length);
      let next = 0;
      await Promise.all(Array.from({ length: 4 }, async () => { while (next < urls.length) { const i = next++; texts[i] = await fetchText(urls[i]); } }));
      const resources = texts.pop();
      const core = texts.slice(0, LISTS.core.length);
      await fs.promises.mkdir(this.cache, { recursive: true });
      for (const [name, lists] of [['full.bin', texts], ['nocookies.bin', core]]) {
        const bytes = await new Promise((resolve, reject) => {
          const w = new Worker(path.join(__dirname, 'engine-build.js'), { workerData: { vortax: true, lists, resources } });
          w.once('message', resolve); w.once('error', reject);
        });
        const file = path.join(this.cache, name);
        await fs.promises.writeFile(file + '.tmp', bytes);
        await fs.promises.rename(file + '.tmp', file);
      }
      this.load();
      return true;
    } finally { this.busy = false; }
  }

  isOn(pageUrl) {
    const s = this.settings();
    if (!s.adblock || !this.engine) return false;
    const host = hostOf(pageUrl);
    return !s.adblockOff.some((h) => host === h || host.endsWith('.' + h));
  }

  // null = let it through; otherwise the webRequest answer.
  check(url, type, pageUrl, id) {
    if (type === 'mainFrame' || !this.isOn(pageUrl) || !/^(https?|wss?):/.test(url)) return null;
    const { match, redirect } = this.engine.match(Request.fromRawDetails({ url, type: type || 'other', sourceUrl: pageUrl, requestId: String(id) }));
    if (redirect) return { redirectURL: redirect.dataUrl };
    if (!match) return null;
    // Answer with an empty file rather than an error: pages that look for a
    // failed ad request to detect a blocker see a successful one.
    if ((type === 'script' || type === 'xhr') && BAIT.test(url) && parse(url).domain === parse(pageUrl).domain) return null;
    if (type === 'script') return { redirectURL: EMPTY_JS };
    if (type === 'image') return { redirectURL: EMPTY_GIF };
    return { cancel: true };
  }

  isAdPopup(url, pageUrl) { return hostOf(url) !== hostOf(pageUrl) && !!this.check(url, 'script', pageUrl, 0); }

  csp(url, type, pageUrl) {
    if (!this.isOn(pageUrl)) return undefined;
    return this.engine.getCSPDirectives(Request.fromRawDetails({ url, type, sourceUrl: pageUrl }));
  }

  cosmetics(url, pageUrl, dom) {
    if (!/^https?:/.test(url) || !this.isOn(pageUrl)) return null;
    const { hostname, domain } = parse(url);
    const first = !dom;
    const r = this.engine.getCosmeticsFilters({
      url, hostname: hostname || '', domain: domain || '', classes: dom?.classes, hrefs: dom?.hrefs, ids: dom?.ids,
      getBaseRules: first, getInjectionRules: first, getExtendedRules: first, getRulesFromHostname: first, getRulesFromDOM: !first,
    });
    if (!r.active) return null;
    return { styles: r.styles, scripts: r.scripts, extended: r.extended.map(({ ast, remove, attribute }) => ({ ast, remove, attribute })) };
  }
}

function hostOf(url) { try { return new URL(url).hostname; } catch { return ''; } }

module.exports = { Blocker, hostOf };
