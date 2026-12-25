// Makes page clocks and languages match the country the hidden IP appears to be in, so the
// time zone does not give away the real location.
const ZONES = { de: 'Europe/Berlin', nl: 'Europe/Amsterdam', fr: 'Europe/Paris', ch: 'Europe/Zurich', at: 'Europe/Vienna', se: 'Europe/Stockholm', no: 'Europe/Oslo', dk: 'Europe/Copenhagen', fi: 'Europe/Helsinki', pl: 'Europe/Warsaw', ro: 'Europe/Bucharest', cz: 'Europe/Prague', be: 'Europe/Brussels', lu: 'Europe/Luxembourg', gb: 'Europe/London', ie: 'Europe/Dublin', it: 'Europe/Rome', es: 'Europe/Madrid', ua: 'Europe/Kyiv', md: 'Europe/Chisinau', bg: 'Europe/Sofia', hu: 'Europe/Budapest', jp: 'Asia/Tokyo', sg: 'Asia/Singapore', us: 'America/New_York', ca: 'America/Toronto' };

// Windows' language list (for example French and Arabic) narrows down the real
// country, so hidden mode reports plain English like most visitors.
const major = process.versions.chrome?.split('.')[0];
const UA = {
  userAgent: `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${major}.0.0.0 Safari/537.36`, acceptLanguage: 'en-US,en', platform: 'Win32',
  userAgentMetadata: { brands: [{ brand: 'Chromium', version: major }, { brand: 'Google Chrome', version: major }, { brand: 'Not_A Brand', version: '24' }], fullVersionList: [{ brand: 'Chromium', version: `${major}.0.0.0` }, { brand: 'Google Chrome', version: `${major}.0.0.0` }, { brand: 'Not_A Brand', version: '24.0.0.0' }], fullVersion: `${major}.0.0.0`, platform: 'Windows', platformVersion: '15.0.0', architecture: 'x86', model: '', mobile: false, bitness: '64', wow64: false },
};
const valid = (z) => { try { new Intl.DateTimeFormat('en', { timeZone: z }); return true; } catch { return false; } };

function attach(wc, zone) {
  const d = wc.debugger;
  if (!zone && !d.isAttached()) return;
  const set = (sid) => Promise.all([
    d.sendCommand('Emulation.setTimezoneOverride', { timezoneId: wc.vxZone }, sid).catch(() => {}),
    d.sendCommand('Emulation.setUserAgentOverride', UA, sid).catch(() => {}),
  ]);
  wc.vxZone = zone || '';
  if (!d.isAttached()) {
    try { d.attach('1.3'); } catch { return; }
    wc.vxTargets = new Set();
    // Frames from other sites live in their own process and need it too. They
    // wait for the setting, then continue.
    const watch = (sid) => d.sendCommand('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: true, flatten: true, filter: [{ type: 'iframe' }, { type: 'worker' }] }, sid).catch(() => {});
    d.on('message', (_e, method, p) => {
      if (method === 'Target.attachedToTarget') {
        const sid = p.sessionId; wc.vxTargets.add(sid);
        Promise.all([set(sid), watch(sid)]).finally(() => d.sendCommand('Runtime.runIfWaitingForDebugger', {}, sid).catch(() => {}));
      } else if (method === 'Target.detachedFromTarget') wc.vxTargets.delete(p.sessionId);
    });
    watch();
  }
  set(); for (const s of wc.vxTargets || []) set(s);
}

module.exports = { ZONES, attach, valid };
