// The parts of the tools page that a page cannot do itself: print to PDF, ask Microsoft Office, take photos from a phone.
const { app, BrowserWindow } = require('electron');
const { execFile } = require('node:child_process');
const fs = require('node:fs'), path = require('node:path'), http = require('node:http'), dgram = require('node:dgram'), os = require('node:os'), crypto = require('node:crypto');
const temp = () => fs.promises.mkdtemp(path.join(app.getPath('temp'), 'vortax-tool-'));
const wipe = (dir) => fs.promises.rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }).catch(() => {});

// A page or a finished document, printed in a window nobody sees. Scripts run only for real web pages.
async function print({ url, html, paper = 'A4', wide = false }, session) {
  const web = typeof url === 'string'; if (web && !/^https?:\/\//i.test(url)) throw new Error('That is not a web address.');
  const dir = web ? null : await temp(), win = new BrowserWindow({ show: false, width: 1240, height: 1600, webPreferences: { session, sandbox: true, contextIsolation: true, javascript: web, backgroundThrottling: false } });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' })); win.webContents.setAudioMuted(true); let guard;
  try {
    if (dir) await fs.promises.writeFile(path.join(dir, 'page.html'), String(html));
    await Promise.race([web ? win.loadURL(url) : win.loadFile(path.join(dir, 'page.html')), new Promise((_, no) => { guard = setTimeout(() => no(new Error('slow')), 45000); })]).catch((e) => { if (e.code !== 'ERR_ABORTED') throw new Error('The page could not be opened.'); });
    if (web) await new Promise((r) => setTimeout(r, 1200)); // pictures that load late
    return await win.webContents.printToPDF({ printBackground: true, preferCSSPageSize: !web, pageSize: paper === 'Letter' ? 'Letter' : 'A4', landscape: !!wide });
  } finally { clearTimeout(guard); win.destroy(); if (dir) await wipe(dir); }
}

// Office makes the exact PDF when it is installed. Macros are off, links are not followed, and the file is opened read-only.
const KIND = { word: ['Word.Application', /\.(docx?|rtf|odt)$/i], slides: ['PowerPoint.Application', /\.(pptx?|odp)$/i], sheet: ['Excel.Application', /\.(xlsx?|ods|csv)$/i] };
const JOB = {
  word: "$a.DisplayAlerts=0;$d=$a.Documents.Open($i,$false,$true,$false,'?');$d.ExportAsFixedFormat($o,17);$d.Close(0)",
  slides: "$d=$a.Presentations.Open($i,-1,0,0);$d.SaveAs($o,32);$d.Close()",
  sheet: "$a.DisplayAlerts=$false;$d=$a.Workbooks.Open($i,0,$true,5,'?');$d.ExportAsFixedFormat(0,$o);$d.Close($false)",
};
const shell = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
async function office(kind, { name, data }) {
  const k = KIND[kind], ext = path.extname(String(name)).toLowerCase(); if (!k || !k[1].test(ext)) throw new Error('That kind of file does not fit here.');
  const dir = await temp(), input = path.join(dir, `file${ext}`), output = path.join(dir, 'out.pdf');
  try {
    await fs.promises.writeFile(input, Buffer.from(data));
    const quit = kind === 'slides' ? 'if($a.Presentations.Count -eq 0){$a.Quit()}' : '$a.Quit()'; // PowerPoint is shared with the person's own windows
    await new Promise((r) => execFile(shell, ['-NoProfile', '-NonInteractive', '-Command', `$ErrorActionPreference='Stop';$i=$env:VX_IN;$o=$env:VX_OUT;$a=New-Object -ComObject ${k[0]};try{$a.AutomationSecurity=3;${JOB[kind]}}finally{${quit}}`], { env: { ...process.env, VX_IN: input, VX_OUT: output }, timeout: 90000, windowsHide: true }, r));
    return await fs.promises.readFile(output).catch(() => null); // null: no Office, or it could not open the file
  } finally { await wipe(dir); }
}
const profile = () => fs.promises.readFile(path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'spool', 'drivers', 'color', 'sRGB Color Space Profile.icm'));

// Photos from a phone on the same Wi-Fi. The address holds a secret, only pictures come in, and it closes with the page or after 15 minutes.
let scan = null;
const PHONE = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>VORTAX scan</title><style>body{margin:0;min-height:100vh;display:grid;place-content:center;gap:16px;padding:24px;box-sizing:border-box;background:#0b0a14;color:#eceaf6;font:18px/1.4 system-ui;text-align:center}label{display:block;padding:22px 30px;border-radius:18px;background:#8b7bff;color:#0b0a14;font-weight:700}label+label{background:#241f42;color:#eceaf6}input{position:absolute;opacity:0;width:1px}p{margin:0;color:#aaa6c6}</style></head><body><h1>Scan to your PC</h1><label>Take a photo<input type="file" accept="image/*" capture="environment"></label><label>Choose photos<input type="file" accept="image/*" multiple></label><p id="s">Photos go straight to your PC over your Wi-Fi.</p><script>let n=0;for(const i of document.querySelectorAll('input'))i.onchange=async()=>{for(const f of i.files){s.textContent='Sending...';try{const b=await createImageBitmap(f),k=Math.min(1,2600/Math.max(b.width,b.height)),c=document.createElement('canvas');c.width=b.width*k;c.height=b.height*k;c.getContext('2d').drawImage(b,0,0,c.width,c.height);const d=await new Promise(r=>c.toBlob(r,'image/jpeg',.9));const r=await fetch(location.href,{method:'POST',body:d});if(!r.ok)throw 0;n++;s.textContent=n+(n>1?' photos are':' photo is')+' on your PC.'}catch{s.textContent='That one did not arrive. Is the scan page still open on your PC?'}}i.value=''}</script></body></html>`;
function scanStop() { if (scan) { clearTimeout(scan.timer); scan.server.close(); scan.server.closeAllConnections(); scan = null; } }
async function scanStart(got, owner) {
  scanStop(); const secret = crypto.randomBytes(16).toString('hex'); let count = 0;
  const server = http.createServer((q, r) => {
    if (q.url !== `/${secret}`) { r.writeHead(404).end(); return; } r.setHeader('cache-control', 'no-store');
    if (q.method === 'GET') { r.setHeader('content-type', 'text/html; charset=utf-8'); r.end(PHONE); return; } if (q.method !== 'POST' || count >= 200) { r.writeHead(405).end(); return; }
    const parts = []; let size = 0; q.on('data', (d) => { size += d.length; if (size > 25e6) q.destroy(); else parts.push(d); }); q.on('end', () => { const b = Buffer.concat(parts); if (b[0] !== 0xff || b[1] !== 0xd8) { r.writeHead(415).end(); return; } count++; got(b); r.end('ok'); });
  });
  await new Promise((ok, no) => { server.once('error', no); server.listen(0, '0.0.0.0', ok); });
  scan = { server, timer: setTimeout(scanStop, 15 * 60e3) }; owner.once('destroyed', scanStop); const left = (e) => { if (!e.isSameDocument && e.isMainFrame) scanStop(); }; owner.on('did-start-navigation', left); server.once('close', () => { if (!owner.isDestroyed()) owner.off('did-start-navigation', left); owner.off('destroyed', scanStop); });
  const near = Object.entries(os.networkInterfaces()).filter(([n]) => !/virtual|vethernet|vmware|vbox|loopback|tap|tun|wsl/i.test(n)).flatMap(([, l]) => l).filter((a) => a.family === 'IPv4' && !a.internal && !a.address.startsWith('169.254.')); const way = await new Promise((r) => { const u = dgram.createSocket('udp4'); u.once('error', () => { u.close(); r(''); }); u.connect(9, '1.1.1.1', () => { const { address } = u.address(); u.close(); r(address); }); }); // sends nothing: it only asks Windows which network is the real one, not a virtual machine's
  near.sort((a, b) => (b.address === way) - (a.address === way) || b.address.startsWith('192.168.') - a.address.startsWith('192.168.'));
  if (!near.length) { scanStop(); throw new Error('This PC is not on a network that a phone can reach.'); } return `http://${near[0].address}:${server.address().port}/${secret}`;
}
module.exports = { print, office, profile, scanStart, scanStop };
