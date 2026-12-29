// Tab strip, search engines, settings, mods and own sounds in the real app: node test/settings.mjs [folder for pictures]
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { start, sleep } from './lib.mjs';
const shots = process.argv[2]; let sockets = 0, used;
const page = (q, r) => { r.setHeader('content-type', 'text/html'); r.end('<title>' + q.url + '</title><a id=l style="position:fixed;inset:0 0 50% 0" href="http://127.0.0.1:8798/two">go</a><p>text</p>'); };
const a = http.createServer(page).listen(8797), b = http.createServer(page).listen(8798); b.on('connection', (s) => { s.n = ++sockets; }); b.on('request', (q) => { if (q.url === '/two') used = q.socket.n; });
const A = 'http://localhost:8797/';
const v = await start({ settings: { mode: 'direct', startup: 'new', home: { clock: true, weather: false, news: false, dials: true, top: true, hidden: [], stats: true } } });
const guard = setTimeout(() => { console.log('TIMEOUT'); v.app.process().kill(); process.exit(1); }, 88000);
let bad = 0; const ok = (name, c, extra = '') => { if (!c) bad++; console.log(c ? 'ok  ' : 'FAIL', name, c ? '' : JSON.stringify(extra)); };
const W = (body, a) => v.ev((e, [b, a]) => new Function('w', 'V', 'e', 'a', `return (async()=>{${b}})()`)(global.vortax.ctx.last, global.vortax, e, a), [body, a]);
const pic = (n) => shots && v.shot(path.join(shots, n + '.png'));
await v.until(() => global.vortax.ctx.last.tabs.length); await sleep(1500);
const shell = v.app.windows().find((p) => p.url().startsWith('vortax://shell')); if (!shell) throw new Error('no shell page');

await W(`global.gone=[];e.app.on('render-process-gone',(_e,wc,d)=>gone.push([wc.getURL(),d.reason,d.exitCode]))`);
process.on('uncaughtException', async (x) => { console.log('FAIL', x.message.slice(0, 300), await W(`return [w.current?.url,w.tabs.length,w.bw.isFocused(),gone]`).catch((y) => y.message.slice(0, 100))); v.app.process().kill(); process.exit(1); });

// tab strip, with a real mouse
for (const n of ['one', 'two', 'three']) await W('w.open(a,{background:true})', A + n); await sleep(900); await W('w.close(w.tabs[0].id)'); await v.until(() => global.vortax.ctx.last.tabs.length === 3, null, 5000); await sleep(300);
const order = () => W(`return w.tabs.map(t=>t.url.split('/').pop()).join()`), tab = (n) => shell.locator('.tab:not(.out)').nth(n), drag = async (x, y, side) => { const b = await tab(y).boundingBox(); await tab(x).dragTo(tab(y), { targetPosition: { x: side === 'right' ? b.width - 12 : 12, y: 17 } }); await sleep(250); return order(); };
ok('three tabs', await order() === 'one,two,three', await order());
let o = await drag(0, 1, 'right'); ok('left to right by one', o === 'two,one,three', o);
o = await drag(0, 2, 'right'); ok('left to right, to the end', o === 'one,three,two', o);
o = await drag(2, 0, 'left'); ok('right to left', o === 'two,one,three', o);
await tab(0).dragTo(shell.locator('#new')); await sleep(250); o = await order(); ok('dropped after the last tab', o === 'one,three,two', o);
ok('no marks are left', await shell.evaluate(`!document.querySelector('.drop,.dropr,.moving')`));
await W(`w.tabs[2].pinned=true;w.tabs.sort((a,b)=>b.pinned-a.pinned);w.push()`); await sleep(200); o = await drag(0, 2, 'right'); ok('a pinned tab stays in front', o === 'two,one,three', o); await W(`w.tabs[0].pinned=false;w.push()`);
await W(`w.tabs[1].audible=true;w.push()`); await sleep(150); const snd = tab(1).locator('.snd'); await snd.click(); await sleep(200);
ok('the speaker mutes a tab without opening it', await W(`return w.tabs[1].muted&&w.tabs[1].view.webContents.isAudioMuted()&&w.active!==w.tabs[1].id`)); await snd.click(); await sleep(150); ok('and turns it back on', await W(`return !w.tabs[1].muted&&!w.tabs[1].view.webContents.isAudioMuted()`)); await W(`w.tabs[1].audible=false;w.push()`);

// search engines
ok('Google is the standard engine', await W(`return V.resolve('two words')`) === 'https://www.google.com/search?q=two%20words');
await W(`V.setSettings({engine:'own',engineUrl:'https://find.test/%s/list'})`); ok('an own engine works', await W(`return V.resolve('a & $& b')`) === 'https://find.test/a%20%26%20%24%26%20b/list'); await W(`V.setSettings({engineUrl:'nonsense'})`); ok('a broken one falls back', (await W(`return V.resolve('two words')`)).startsWith('https://www.google.com/')); await W(`V.setSettings({engine:'bing'})`); ok('and so do the others', (await W(`return V.resolve('two words')`)).startsWith('https://www.bing.com/'));

// websites: early connection, tweaks, zoom
await v.open(A + 'hover', 8000); const [x, y] = await W(`const b=w.current.view.getBounds();return [b.width/2,b.height/4]`), over = (x, y) => W(`w.wc.sendInputEvent({type:'mouseMove',x:a[0],y:a[1]})`, [Math.round(x), Math.round(y)]);
await over(x, y); await sleep(20); await over(x + 3, y); await sleep(700); ok('resting on a link opens the line', sockets === 1, sockets); await v.inTab(`document.getElementById('l').click()`); await sleep(700); ok('and the click uses it', await W(`return w.current.url.endsWith('/two')`) && used === 1, used);
await W(`V.setSettings({fastLinks:false})`); await v.open(A + 'hover2', 8000); const had = sockets; await over(x, y); await sleep(20); await over(x + 3, y); await sleep(500); ok('not when it is switched off', sockets === had);
const css = (p, sel = 'p') => v.inTab(`getComputedStyle(document.querySelector('${sel}')).${p}`);
await W(`V.setSettings({siteCss:[{site:'localhost',css:'p{color:rgb(1, 2, 3)!important}',on:true}],tweaks:['links']})`); await sleep(300); ok('own styles reach the open page', await css('color') === 'rgb(1, 2, 3)' && (await css('textDecorationLine', 'a')) === 'underline', [await css('color')]);
await v.open(A + 'styled', 8000); ok('and new ones', await css('color') === 'rgb(1, 2, 3)'); await v.open('http://127.0.0.1:8798/x', 8000); ok('but not other sites', await css('color') === 'rgb(0, 0, 0)'); await W(`w.close()`); await sleep(200); await W(`V.setSettings({siteCss:[],tweaks:[]})`); await sleep(300); ok('and go away again', await css('color') === 'rgb(0, 0, 0)');
await W(`V.setSettings({pageZoom:1.25})`); await v.open(A + 'zoomed', 8000); await sleep(200); ok('page zoom is used', await W('return Math.round(w.wc.getZoomFactor()*100)===125')); await W('w.zoom(-1);w.zoom(0)'); ok('and is what reset goes back to', await W(`return Math.round(w.wc.getZoomFactor()*100)===125&&!V.settings.zooms.localhost`)); await W(`V.setSettings({pageZoom:1})`);

// settings page
const press = (text, sel = 'button') => v.inTab(`(()=>{const b=[...document.querySelectorAll(${JSON.stringify(sel)})].find(b=>b.innerText.trim()===${JSON.stringify(text)});b?.click();return !!b})()`);
await W(`w.show('settings')`); await sleep(900); ok('every section opens', await v.inTab(`(async()=>{const l=[...document.querySelectorAll('.side button')].map(b=>b.innerText.trim());for(const t of l){[...document.querySelectorAll('.side button')].find(b=>b.innerText.trim()===t).click();await new Promise(r=>setTimeout(r,250));if(!document.querySelector('.box .rows>*'))return t}return l.length===12})()`) === true);
await v.inTab(`(()=>{const i=document.querySelector('input[type=search]');i.value='sponsor';i.dispatchEvent(new Event('input'))})()`); await sleep(400); ok('search finds a setting in any section', await v.inTab(`document.querySelectorAll('.rows>*').length===1&&/Skip sponsors/.test(document.querySelector('.rows').innerText)`)); await pic('set-search');
await v.inTab(`document.querySelector('.rows .switch').click()`); await sleep(200); ok('and it can be changed there', await W('return V.settings.yt.sponsor===false&&V.settings.yt.ambient===true'));
await press('Appearance'); await sleep(300); await press('Neon'); await sleep(300); await press('Light'); await sleep(400);
const seen = `getComputedStyle(document.body).backgroundColor`, light = (c) => { const n = c.match(/[\d.]+/g).slice(0, 3).map(Number); return (/^color/.test(c) ? n.map((x) => x * 255) : n).every((x) => x > 200); };
ok('theme and light look reach the page, the frame and Windows', await W(`return V.settings.accent==='neon'&&!e.nativeTheme.shouldUseDarkColors`) && light(await v.inTab(seen)) && light(await shell.evaluate(`getComputedStyle(document.getElementById('addr').closest('form,label,div')).color`)) === false, [await v.inTab(seen)]); await pic('set-light');

// own sounds: a file comes in through the picker
const wav = (n, amp = 9000) => { const d = Buffer.alloc(44 + n * 2); d.write('RIFF', 0); d.writeUInt32LE(36 + n * 2, 4); d.write('WAVEfmt ', 8); d.writeUInt32LE(16, 16); d.writeUInt16LE(1, 20); d.writeUInt16LE(1, 22); d.writeUInt32LE(22050, 24); d.writeUInt32LE(44100, 28); d.writeUInt16LE(2, 32); d.writeUInt16LE(16, 34); d.write('data', 36); d.writeUInt32LE(n * 2, 40); for (let i = 4000; i < n; i++) d.writeInt16LE(Math.round(Math.sin(i / 8) * amp), 44 + i * 2); return d; };
const good = path.join(v.data, 'my click.wav'), broken = path.join(v.data, 'broken.mp3'); fs.writeFileSync(good, wav(12000)); fs.writeFileSync(broken, 'not a sound');
const upload = async (file, label) => { await W(`e.dialog.showOpenDialog=async()=>({canceled:false,filePaths:[a]})`, file); await v.inTab(`[...document.querySelectorAll('.row')].find(r=>r.firstChild.firstChild.textContent===${JSON.stringify(label)}).querySelector('.btn').click()`); await sleep(900); };
await W(`V.setSettings({sounds:true,soundVolume:5})`); await press('Sounds'); await sleep(400); await upload(good, 'Typing'); await upload(good, 'New tab'); await upload(broken, 'Close a tab'); await pic('set-sounds');
ok('own sounds are kept, a broken file is refused', await W(`return Object.keys(V.settings.ownSounds).sort().join()==='key,open'&&V.settings.ownSounds.open.file==='my click.wav'`) && !fs.existsSync(path.join(v.data, 'sounds', 'close')), await W('return V.settings.ownSounds'));
const heard = await shell.evaluate(`(async()=>{const m=await import('/sound.js'),s={soundPack:'aurora',keyStyle:'creamy',ownSounds:${JSON.stringify(await W('return V.settings.ownSounds'))}},f=async n=>{const b=await m.render(n,s),d=b.getChannelData(0);return {len:b.duration,first:d.findIndex(v=>Math.abs(v)>.01)/48000,top:Math.max(...d)}};return {open:await f('open'),space:await f('space'),close:await f('close')}})()`);
ok('they are what plays, without the silence before them, at the usual loudness', Math.abs(heard.open.len - 8000 / 22050) < 0.03 && heard.open.first < 0.01 && Math.abs(heard.open.top - 0.5) < 0.06 && Math.abs(heard.space.len - heard.open.len) < 0.01 && heard.close.len > 1, heard);

// mods
await W(`w.show('mods')`); await sleep(800); await v.inTab(`[...document.querySelectorAll('.mod')].find(m=>/Golden hour/.test(m.innerText)).querySelector('.btn').click()`); await sleep(700);
ok('a mod sets everything it names, and nothing else', await W(`const s=V.settings;return s.accent==='gold'&&s.wallpaper==='sunset'&&s.soundPack==='wood'&&s.scheme==='dark'&&s.tweaks.join()==='warm'&&s.mode==='direct'&&!('name' in s)&&!('note' in s)`)); await pic('mods');
const file = path.join(v.data, 'x.vortaxmod'); await v.inTab(`(()=>{const i=document.querySelector('input[placeholder=Name]');i.value='Mine';})()`); await press('Save as a mod'); await sleep(500); await W(`e.dialog.showSaveDialog=async()=>({canceled:false,filePath:a})`, file); await v.inTab(`document.querySelectorAll('.box')[1].querySelector('[aria-label^="Save Mine"]').click()`); await sleep(300);
const saved = JSON.parse(fs.readFileSync(file, 'utf8')); ok('my look becomes a mod and a file', saved.name === 'Mine' && saved.accent === 'gold' && saved.tweaks[0] === 'warm', saved);
await W(`e.dialog.showOpenDialog=async()=>({canceled:false,filePaths:[a]})`, file); await press('Choose a file'); await sleep(500); ok('and comes back from one', await W('return V.settings.mods.length===2'));
await v.inTab(`void vx.call('resetSettings')`); await sleep(500); await W(`w.asking(true)`); await sleep(500); ok('reset puts the look back and keeps mods and connection', await W(`const s=V.settings;return s.accent==='vortex'&&s.tweaks.length===0&&s.engine==='google'&&s.yt.sponsor&&s.mods.length===2&&s.mode==='direct'`));
ok('the downloader is found when it is installed', await W(`const z=await V.downloaderZip();return z===null||z.endsWith('.zip')`));
const zip = path.resolve('../vortax-downloader/extension for VORTAX.zip'); if (fs.existsSync(zip)) {
  await W(`await V.offerDownloader(async()=>a)`, zip); await sleep(300); const said = await W(`const b=w.bars.find(b=>b.key==='downloader');return b?.text`); await shell.getByRole('button', { name: 'Add', exact: true }).click(); await sleep(600); ok('its button is offered, and asks before it is added', /VORTAX Downloader/.test(said) && await W(`return !!w.asking&&V.settings.dlAsked`), said); await W('w.asking(true)'); await sleep(1500);
  ok('then it is there, and not offered again', await W(`await V.offerDownloader(async()=>a);return e.session.defaultSession.extensions.getAllExtensions().some(x=>x.name==='VORTAX Downloader')&&!w.bars.some(b=>b.key==='downloader')`, zip));
}
const errs = v.log.join('').split('\n').filter((x) => /uncaught|unhandled|TypeError|ReferenceError/i.test(x)); ok('no page crashed', await W('return gone.length===0'), await W('return gone')); ok('no errors logged', !errs.length, errs.slice(0, 5));
clearTimeout(guard); await v.stop(); a.close(); b.close(); console.log(bad ? `${bad} FAILED` : 'all passed'); process.exit(bad ? 1 : 0);
