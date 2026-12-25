import { _electron } from 'playwright-core';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export async function start({ data = fs.mkdtempSync(path.join(os.tmpdir(), 'vortax-test-')), settings, args = [] } = {}) {
  if (settings) { fs.mkdirSync(data, { recursive: true }); fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify({ welcomed: true, sounds: false, intro: false, ...settings })); }
  const app = await _electron.launch({ colorScheme: 'no-override', args: ['.', `--vortax-data=${data}`, ...args], cwd: path.resolve(import.meta.dirname, '..') });
  const log = []; for (const s of [app.process().stdout, app.process().stderr]) s.on('data', (d) => log.push(String(d)));
  const ev = (fn, a) => app.evaluate(fn, a);
  const until = async (fn, a, ms = 30000) => { const t = Date.now(); for (;;) { const v = await ev(fn, a).catch(() => null); if (v) return v; if (Date.now() - t > ms) return null; await sleep(250); } };
  await until(() => global.vortax?.ctx.last?.wc?.getURL());
  const inTab = (js) => ev((_e, js) => global.vortax.ctx.last.wc.executeJavaScript(js, true), js);
  const open = async (url, ms = 45000) => { await ev((_e, u) => { global.vortax.ctx.last.open(u); }, url); await sleep(300); return until(() => { const t = global.vortax.ctx.last.current; return !t.loading && { url: t.url, title: t.title, failed: t.failed, blocked: t.blocked }; }, null, ms); };
  const shot = async (file) => { const b = await ev(async ({ desktopCapturer }) => { const w = global.vortax.ctx.last.bw; const id = w.getMediaSourceId(); const s = await desktopCapturer.getSources({ types: ['window'], thumbnailSize: { width: 1360, height: 860 } }); return s.find((x) => x.id.split(':')[1] === id.split(':')[1])?.thumbnail.toPNG().toString('base64'); }); if (b) fs.writeFileSync(file, Buffer.from(b, 'base64')); return !!b; };
  const stop = async () => { await app.close().catch(() => {}); };
  return { app, ev, until, inTab, open, shot, stop, log, data };
}
