// New tab typing, control panel, workspace preview, split view and recorder in the real app: node test/tools.mjs [folder for pictures]
import fs from 'node:fs';
import path from 'node:path';
import { start, sleep } from './lib.mjs';
import { serve } from './server.mjs';
const srv = serve(8796), A = 'http://localhost:8796/', shots = process.argv[2];
const v = await start({ settings: { mode: 'direct', startup: 'new' } });
const guard = setTimeout(() => { console.log('TIMEOUT'); v.app.process().kill(); process.exit(1); }, 88000);
let bad = 0; const ok = (name, c, extra = '') => { if (!c) bad++; console.log(c ? 'ok  ' : 'FAIL', name, c ? '' : JSON.stringify(extra)); };
const W = (body, a) => v.ev((e, [b, a]) => new Function('w', 'V', 'e', 'a', `return (async()=>{${b}})()`)(global.vortax.ctx.last, global.vortax, e, a), [body, a]);
const ui = (js) => W(`return w.bw.webContents.executeJavaScript(a)`, js), over = (js) => W(`return w.overlay.webContents.executeJavaScript(a)`, js), pic = (n) => shots && v.shot(path.join(shots, n + '.png'));
const mouse = (type, x, y, where = 'w.bw') => W(`${where}.webContents.sendInputEvent({type:a[0],x:Math.round(a[1]),y:Math.round(a[2]),button:'left',clickCount:1,modifiers:a[0]==='mouseMove'&&a[3]?['leftButtonDown']:[]})`, [type, x, y, true]);
const mid = (js) => ({ of: `(()=>{const r=${js}.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()` });
const vis = () => W(`return w.tabs.filter(t=>t.view?.getVisible()).map(t=>({id:t.id,...t.view.getBounds()}))`);
await sleep(1200);

// a new tab is ready for typing
// while another program is in front nothing here has the keyboard; the address bar must still be next in line
const typing = () => W(`const front=w.bw.isFocused();if(!front)console.log('note: another program was in front');return (w.bw.webContents.isFocused()||!front)&&!w.wc.isFocused()&&await w.bw.webContents.executeJavaScript("document.activeElement.id==='addr'")`);
ok('first window: typing goes to the address bar', await ui(`document.activeElement.id==='addr'`) && !await W('return w.wc.isFocused()')); // the window itself may start behind another program's
await v.open(A, 8000); await ui(`document.getElementById('new').click()`); await sleep(900); ok('plus button: typing starts at once', await typing());
for (const c of 'hey') await W(`w.bw.webContents.sendInputEvent({type:'char',keyCode:a})`, c); await sleep(300); ok('and the letters arrive', await ui(`document.getElementById('addr').value==='hey'`)); await W('w.hideOverlay()');
await W(`w.open(a,{background:true})`, A + 'bg'); await sleep(900); ok('a page loading in the background stays there and does not take the keyboard', await typing() && await W('return w.current.url.startsWith("vortax:")'));
await W(`w.open(a)`, A + 'front'); await sleep(900); ok('an opened page does get it', await W('return w.wc.isFocused()'));

// control panel
const fits = () => W(`const b=w.overlay.getBounds(),[,h]=w.bw.getContentSize(),need=await w.overlay.webContents.executeJavaScript("document.getElementById('box').scrollHeight");return {ok:w.overlayKind==='control'&&b.y>=8&&b.y+b.height<=h-8&&b.height>=Math.min(need,h-16)-2,b,h,need}`);
for (const h of [860, 500]) { await W('w.hideOverlay();w.bw.setSize(1200,a)', h); await sleep(400); const r = []; for (let i = 0; i < 6; i++) { await W('w.blurred=null;w.hideOverlay()'); await ui(`document.getElementById('gauge').click()`); await sleep(i % 2 ? 120 : 350); const f = await fits(); if (!f.ok) r.push(f); } ok(`control panel opens whole, window ${h} high, 6 times`, !r.length, r); await pic('control-' + h); }
await W(`w.open(a,{background:true})`, A + 'bg2'); await sleep(700); ok('a page loading does not close it', await W(`return w.overlayKind==='control'`));
await W('w.wc.focus()'); await sleep(60); ok('clicking elsewhere closes it', await W('return !w.overlayKind')); await ui(`document.getElementById('gauge').click()`); await sleep(100); ok('and the click on its own button does not reopen it', await W('return !w.overlayKind'));
await W('w.bw.setSize(1300,860)'); await sleep(300);

// main menu
const openMenu = async () => { await W('w.blurred=null;w.hideOverlay()'); await ui(`document.getElementById('menu').click()`); await sleep(750); }, press = (keyCode) => W(`for(const type of ['rawKeyDown','keyUp'])w.overlay.webContents.sendInputEvent({type,keyCode:a})`, keyCode);
await openMenu(); await pic('menu'); const seen = await over(`(()=>{const b=document.getElementById('box').getBoundingClientRect(),l=[...document.querySelectorAll('.deck button')].filter(n=>n.offsetWidth).map(n=>({t:n.ariaLabel||n.innerText,r:n.getBoundingClientRect()}));return {n:l.length,even:(()=>{const c=document.querySelector('.core').getBoundingClientRect(),d=[...document.querySelectorAll('.moon i')].map(n=>{const r=n.getBoundingClientRect();return Math.hypot(r.x+r.width/2-c.x-c.width/2,r.y+r.height/2-c.y-c.height/2)});return Math.max(...d)-Math.min(...d)<3})(),out:l.filter(x=>x.r.x<b.x||x.r.right>b.right||x.r.y<b.y||x.r.bottom>b.bottom).map(x=>x.t),hit:l.filter(x=>!document.elementFromPoint(x.r.x+x.r.width/2,x.r.y+x.r.height/2)?.closest('button')).map(x=>x.t)}})()`);
ok('menu shows all its buttons inside the panel, none covered, the circle even', seen.n === 21 && seen.even && !seen.out.length && !seen.hit.length, seen);
await over(`[...document.querySelectorAll('.zoom button')].at(-1).click()`); await sleep(150); ok('menu zooms and stays open', await W(`return Math.round(w.wc.getZoomFactor()*100)===110&&w.overlayKind==='menu'`) && await over(`document.querySelector('.zoom b').textContent==='110%'`)); await over(`document.querySelectorAll('.zoom button')[1].click()`);
await press('Down'); await sleep(60); ok('arrow keys walk through it', await over(`document.activeElement.ariaLabel?.startsWith('History')`), await over('document.activeElement.outerHTML.slice(0,120)'));
await openMenu(); for (const c of 'down') await W(`w.overlay.webContents.sendInputEvent({type:'char',keyCode:a})`, c); await sleep(120); await pic('menu-search'); await press('Enter'); await sleep(500); ok('typing finds an action and Enter runs it', await W(`return w.current.url==='vortax://downloads/'&&!w.overlayKind`), await W('return [w.current.url,w.overlayKind]')); await W('w.close()'); await sleep(200);
await openMenu(); await over(`[...document.querySelectorAll('.here button')].find(b=>/Split/.test(b.innerText)).click()`); await sleep(300); ok('a menu tool opens its panel', await W(`return w.overlayKind==='split'`)); await W('w.hideOverlay()');
await openMenu(); const tabsNow = await W('return w.tabs.length'); await over(`document.querySelector('.core').click()`); await sleep(400); ok('the logo opens a tab, ready for typing', await W('return w.tabs.length===a+1', tabsNow) && await ui(`document.activeElement.id==='addr'`)); await W('w.close()'); await sleep(200);

// workspaces: preview on hover, close all on right-click
const ws = await W('return V.settings.workspaces.map(x=>x.id)'), [bx, by] = await ui(mid(`document.querySelector('#wss button')`).of);
await W(`w.sleep(w.tabs.find(t=>t.url.endsWith('bg')))`); await mouse('mouseMove', 400, 60); await mouse('mouseMove', bx, by); await sleep(1300);
const cards = await over(`[...document.querySelectorAll('.card')].map(c=>({t:c.innerText,pic:!!c.querySelector('.shot img:not(.fav)')?.naturalWidth}))`), count = await W('return w.inWs(a).length', ws[0]);
ok('hover shows every tab of the workspace, with pictures', cards.length === count && cards.filter((c) => c.pic).length === count - 1, { cards, count }); ok('without taking the keyboard', await W('return !w.overlay.webContents.isFocused()')); await pic('preview');
await mouse('mouseMove', 700, 60); await sleep(700); ok('and leaves with the mouse', await W('return !w.overlayKind'));
await mouse('mouseMove', bx, by); await sleep(700); await W(`w.overlay.webContents.sendInputEvent({type:'mouseMove',x:50,y:50});await new Promise(r=>setTimeout(r,60))`); await mouse('mouseMove', 700, 60); await W(`w.overlay.webContents.sendInputEvent({type:'mouseMove',x:52,y:52})`); await sleep(100); await over(`document.querySelector('.card button').click()`); await sleep(400); ok('a click on a picture goes to that tab', await W('return w.active===w.inWs(a)[0].id&&!w.overlayKind', ws[0]));
await W(`w.open(a[0],{ws:a[1],background:true});w.open(a[0],{ws:a[1],background:true,asleep:true})`, [A, ws[1]]); await sleep(600); const kept = await W('return w.inWs(a).length', ws[0]);
const menu = await W(`const M=e.Menu,b=M.buildFromTemplate;let l;M.buildFromTemplate=(t)=>{l=t;return {popup(){}}};await w.bw.webContents.executeJavaScript("document.querySelectorAll('#wss button')[1].dispatchEvent(new MouseEvent('contextmenu',{bubbles:true}))");await new Promise(r=>setTimeout(r,150));M.buildFromTemplate=b;const i=l.find(x=>/^Close all/.test(x.label));i.click();return i.label`); await sleep(600);
ok('right-click closes all tabs of that workspace only', menu === 'Close all 2 tabs' && await W('return w.inWs(a[1]).length===0&&w.inWs(a[0]).length===a[2]', [ws[0], ws[1], kept]), menu);

// split view
await W(`for(const n of ['one','two','three','four'])w.open(a+n,{background:true});w.select(w.tabs.find(t=>t.url.endsWith('one')).id)`, A); await sleep(900);
const id = (n) => W(`return w.tabs.find(t=>t.url.endsWith(a)).id`, n), one = await id('one'), two = await id('two'), three = await id('three'), four = await id('four');
await ui(`document.getElementById('splitter').click()`); await sleep(400); ok('split panel offers the other tabs', await over(`document.querySelectorAll('.add button').length`) === await W('return w.inWs().length'), await over('document.body.innerText'));
await over(`document.querySelector('.add button[title]').click()`); await sleep(300); ok('adding one shows two pages, panel stays', (await vis()).length === 2 && await W(`return w.overlayKind==='split'`)); await W('w.dropSplit(w.split.ids[1]);w.hideOverlay()');
for (const i of [two, three, four]) await ui(`vx.call('splitAdd',${i})`); await sleep(300); let l = await vis(); ok('four pages side by side', l.length === 4 && new Set(l.map((b) => b.y)).size === 1 && new Set(l.map((b) => b.x)).size === 4, l);
await ui(`vx.call('arrange',{layout:'grid'})`); await sleep(200); l = await vis(); ok('or in a grid', new Set(l.map((b) => b.x)).size === 2 && new Set(l.map((b) => b.y)).size === 2, l);
const [gx, gy] = await ui(mid(`document.querySelector('#tiles div:not(.flat)')`).of), w0 = l.find((b) => b.id === one).width; await mouse('mouseMove', gx, gy); await mouse('mouseDown', gx, gy); for (const d of [20, 60, 120]) { await mouse('mouseMove', gx + d, gy); await sleep(60); } await mouse('mouseUp', gx + 120, gy); await sleep(200); l = await vis(); ok('dragging an edge resizes', Math.abs(l.find((b) => b.id === one).width - w0 - 120) < 3, [w0, l]);
await ui(`document.getElementById('splitter').click()`); await sleep(400); await pic('split'); const [p, q] = await over(`[0,1].map(i=>{const r=document.querySelectorAll('.map .cell')[i].getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})`);
await mouse('mouseDown', ...p, 'w.overlay'); await mouse('mouseMove', ...q, 'w.overlay'); await mouse('mouseUp', ...q, 'w.overlay'); await sleep(250); ok('dragging on the map swaps two pages', await W('return w.split.ids.join()') === [two, one, three, four].join(), await W('return w.split.ids'));
await W('w.hideOverlay();w.tab(a).view.webContents.focus()', three); await sleep(150); ok('clicking a page makes it the active one', await W('return w.active===a&&w.shared.ids.length===4', three));
await W('w.open()'); await sleep(300); ok('another tab shows alone', (await vis()).length === 1); await W('w.close()'); await sleep(300); await W('w.select(a)', one); await sleep(200); ok('and the split is still there', (await vis()).length === 4);
await W('w.close(a)', one); await sleep(500); ok('closing a page keeps the others', (await vis()).length === 3 && await W('return w.shared?.ids.length===3')); await W('w.toggleSplit()'); await sleep(100); ok('leaving shows one page', (await vis()).length === 1 && !await W('return w.split'));

// recorder
const out = path.join(v.data, 'videos'); fs.mkdirSync(out); await W(`e.app.setPath('videos',a)`, out);
await W(`w.wc.loadURL(a)`, `data:text/html,<body style="margin:0;background:rgb(200,30,60)"><script>const c=new AudioContext(),o=c.createOscillator();o.connect(c.destination);o.start();let i=0;setInterval(()=>{document.body.style.backgroundColor=i++%2?'rgb(200,30,60)':'rgb(201,31,61)'},30)</script>`); await sleep(800); await W(`await w.wc.executeJavaScript('c.resume()',true)`);
await ui(`document.getElementById('record').click()`); await v.until(() => global.vortax.ctx.last.overlay.webContents.executeJavaScript(`document.querySelectorAll('.pickrec .card').length>1`), null, 6000); await sleep(200); const screen = await over(`vx.call('recSources').then(l=>l.find(s=>s.screen)?.id)`); ok('recorder lists the screen', !!screen);
const film = async (o, busy = async () => {}) => {
  const had = fs.existsSync(path.join(out, 'VORTAX')) ? fs.readdirSync(path.join(out, 'VORTAX')) : []; await ui(`void vx.call('recStart',${JSON.stringify(o)})`); await sleep(1900); const live = await ui(`!document.getElementById('rec').hidden`); await busy(); await sleep(700); await pic('recording'); await ui(`document.getElementById('recStop').click()`); await v.until(() => !global.vortax.ctx.last.rec, null, 5000); await sleep(200);
  const name = fs.readdirSync(path.join(out, 'VORTAX')).find((n) => !had.includes(n)), file = name && path.join(out, 'VORTAX', name); if (!file) return { live, bars: await W('return w.bars.map(b=>b.text)') };
  return { live, name, size: fs.statSync(file).size, ...await ui(`(async()=>{const b=Uint8Array.from(atob('${fs.readFileSync(file).toString('base64')}'),c=>c.charCodeAt(0)),x=document.createElement('video');x.muted=true;x.src=URL.createObjectURL(new Blob([b],{type:'video/mp4'}));await new Promise((r,j)=>{x.onloadeddata=r;x.onerror=()=>j(x.error.message)});await x.play();await new Promise(r=>setTimeout(r,500));const c=new OffscreenCanvas(8,8).getContext('2d');c.drawImage(x,0,0,8,8);const a=await new OfflineAudioContext(1,1,48000).decodeAudioData(b.buffer).then(a=>Math.max(...a.getChannelData(0).slice(24000,60000)),()=>-1);const r={w:x.videoWidth,h:x.videoHeight,secs:x.duration,rgb:[...c.getImageData(4,4,1,1).data],loud:a};x.remove();return r})()`).catch((e) => ({ broken: e.message })) };
};
let f = await film({ id: 'tab', sound: true, fps: 30 }, async () => { await W('w.open()'); await sleep(600); }); // and the user goes to another tab meanwhile
ok('records this tab with its sound, also from behind', f.live && /\.mp4$/.test(f.name) && f.w > 600 && f.secs > 2 && f.secs < 6 && Math.abs(f.rgb[0] - 200) < 25 && f.rgb[1] < 70 && f.loud > 0.3, f); ok('and offers the file', await W(`return w.bars.some(b=>/^Recording saved/.test(b.text))`), await W('return w.bars'));
f = await film({ id: screen, sound: true, fps: 60 }, async () => { await ui(`document.getElementById('recPause').click()`); await sleep(1500); await ui(`document.getElementById('recPause').click()`); }); ok('records the screen, and a pause is left out', f.live && f.w >= 1000 && f.secs > 1.5 && f.secs < 4, f);
await W(`w.bars=[];w.push()`); await ui(`vx.call('recStart',{id:'window:1:0'})`); ok('a window that is gone gives a message', await W(`return /closed or minimised/.test(w.bars[0]?.text)&&!w.rec`));
ok('web pages cannot use the recorder', await v.inTab(`typeof vx==='undefined'||vx.call('recStart',{id:'tab'}).then(()=>false,()=>true)`) && !await W('return !!w.rec'));
const errs = v.log.join('').split('\n').filter((x) => /uncaught|unhandled|TypeError|ReferenceError/i.test(x)); ok('no errors logged', !errs.length, errs.slice(0, 5));
if (v.log.join('').includes('another program was in front')) console.log('note: another program was in front for part of this');
clearTimeout(guard); await v.stop(); srv.close(); console.log(bad ? `${bad} FAILED` : 'all passed'); process.exit(bad ? 1 : 0);
