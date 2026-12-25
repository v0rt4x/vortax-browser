// Screen recording. The window's own frame captures and encodes (startRecording in ui/shell.js); this side lists what can be recorded and writes the file as it comes in.
const { desktopCapturer, shell } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const { hostOf } = require('./blocker.js');

async function sources(w) {
  const list = await desktopCapturer.getSources({ types: ['screen', 'window'], thumbnailSize: { width: 320, height: 200 } });
  const seen = list.filter((s) => !s.thumbnail.isEmpty()).map((s) => ({ id: s.id, name: s.name, screen: s.id.startsWith('screen:'), pic: `data:image/jpeg;base64,${s.thumbnail.toJPEG(72).toString('base64')}` }));
  return seen.sort((a, b) => b.screen - a.screen);
}

async function start(w, { id, sound = false, mic = false, fps = 30 }) {
  if (w.rec) return;
  w.hideOverlay();
  const t = id === 'tab' ? w.current : null, say = (text) => w.bar({ key: 'rec', text, buttons: [] });
  const video = t ? t.view.webContents.mainFrame : (await desktopCapturer.getSources({ types: ['screen', 'window'], thumbnailSize: { width: 0, height: 0 } })).find((s) => s.id === id);
  if (w.rec) return;
  if (!video) { say('That window is closed or minimised. Choose something else to record.'); return; }
  w.rec = { tab: t, stream: { video, ...(sound && { audio: t ? video : 'loopback' }) }, file: null, bytes: 0, name: t ? hostOf(t.url) || t.title : video.name };
  if (t) t.capturing = true; // a sleeping tab cannot be recorded
  try { await w.bw.webContents.executeJavaScript(`startRecording(${JSON.stringify({ sound: !!sound, mic: !!mic, fps: fps === 60 ? 60 : 30 })})`, true); }
  catch (e) { end(w); say(/microphone/i.test(e.message) ? 'The microphone is not available. Check it in the Windows privacy settings, or record without it.' : `Recording could not start: ${e.message}`); }
}
// Answers the frame's request for the picture and sound that were chosen; anyone else's request is not ours.
const streamFor = (wc, wins) => [...wins].find((w) => w.rec && w.bw.webContents === wc)?.rec.stream;

async function open(w, ext) {
  if (!w.rec || w.rec.file || !['mp4', 'webm'].includes(ext)) return false;
  const dir = path.join(w.ctx.app.getPath('videos'), 'VORTAX'), d = new Date(), z = (n) => String(n).padStart(2, '0');
  await fs.promises.mkdir(dir, { recursive: true });
  const name = `recording-${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())} ${z(d.getHours())}-${z(d.getMinutes())}-${z(d.getSeconds())}`;
  w.rec.file = path.join(dir, `${name}.${ext}`);
  await fs.promises.writeFile(w.rec.file, '', { flag: 'wx' });
  return true;
}
// Written piece by piece, so a crash costs a second and not the whole recording.
async function chunk(w, data) {
  if (!w.rec?.file) return false;
  try { await fs.promises.appendFile(w.rec.file, Buffer.from(data)); w.rec.bytes += data.byteLength; return true; }
  catch (e) { w.rec.failed = e.message; return false; }
}
function end(w) {
  const r = w.rec; if (!r) return; w.rec = null; if (r.tab) r.tab.capturing = false;
  if (!r.file) return;
  if (!r.bytes) { fs.promises.unlink(r.file).catch(() => {}); w.bar({ key: 'rec', text: r.failed ? `The recording could not be saved: ${r.failed}` : 'Nothing was recorded.', buttons: [] }); return; }
  w.bar({ key: 'rec', sticky: true, text: r.failed ? `The recording stopped early: ${r.failed}` : `Recording saved (${(r.bytes / 1048576).toFixed(1)} MB).`, buttons: [['Play it', 1], ['Show file', 2]], done: (v) => { if (v === 1) shell.openPath(r.file); if (v === 2) shell.showItemInFolder(r.file); } });
}
module.exports = { sources, start, streamFor, open, chunk, end };
