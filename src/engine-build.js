// Turns filter list texts into one compiled engine. Runs in a worker thread so
// the browser never stutters while the lists refresh.
const { FiltersEngine } = require('@ghostery/adblocker');
const { workerData, parentPort } = require('node:worker_threads');

const G = 'https://raw.githubusercontent.com/ghostery/adblocker/master/packages/adblocker/assets';
const U = 'https://ublockorigin.github.io/uAssets/filters';
const LISTS = {
  core: [
    'https://easylist.to/easylist/easylist.txt',
    'https://easylist.to/easylist/easyprivacy.txt',
    'https://filters.adtidy.org/extension/ublock/filters/2.txt',
    ...['filters', 'filters-general', 'filters-2020', 'filters-2021', 'filters-2022', 'filters-2023', 'filters-2024', 'filters-2025', 'filters-2026',
      'quick-fixes', 'privacy', 'badware', 'resource-abuse', 'unbreak', 'annoyances-others'].map((n) => `${U}/${n}.txt`),
    `${G}/peter-lowe/serverlist.txt`,
    'https://easylist-downloads.adblockplus.org/liste_fr.txt',
    'https://easylist-downloads.adblockplus.org/Liste_AR.txt',
  ],
  cookies: [`${G}/easylist/easylist-cookie.txt`, `${U}/annoyances-cookies.txt`],
  resources: `${G}/ublock-origin/resources.json`,
};

const env = () => new Map([['ext_ublock', true], ['ext_abp', false], ['adguard', false], ['env_chromium', true], ['env_mv3', false], ['env_firefox', false], ['env_mobile', false], ['cap_html_filtering', false], ['cap_user_stylesheet', true], ['false', false]]);

// These options need response data this engine never sees. It would misread the
// rules as far broader ones and break ordinary sites, so they are left out.
const UNSUPPORTED = /[$,](?:header|ipaddress|responseheader)=/;

function build({ lists, resources }) {
  const text = lists.join('\n').split('\n').filter((l) => l.includes('##') || !UNSUPPORTED.test(l)).join('\n');
  const engine = FiltersEngine.parse(text, { loadExtendedSelectors: true, loadPreprocessors: true, enableCompression: false, integrityCheck: true });
  engine.updateEnv(env());
  engine.updateResources(resources, String(resources.length));
  return engine.serialize();
}

if (parentPort && workerData?.vortax) {
  const out = build(workerData);
  parentPort.postMessage(out);
}

module.exports = { LISTS, build, env };
