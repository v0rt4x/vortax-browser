// Drives the real app against a local test site: npm test
import fs from 'node:fs';
import path from 'node:path';
import { start, sleep } from './lib.mjs';
import { serve } from './server.mjs';
const srv = serve(8793), A = 'http://localhost:8793/', shots = process.argv[2];
const v = await start({ settings: { mode: 'direct', startup: 'new', popups: true } });
const guard = setTimeout(() => { console.log('TIMEOUT'); v.app.process().kill(); process.exit(1); }, 90000);
let bad = 0; const ok = (name, c, extra = '') => { if (!c) bad++; console.log(c ? 'ok  ' : 'FAIL', name, c ? '' : JSON.stringify(extra)); };
const W = (body, a) => v.ev((e, [b, a]) => new Function('w', 'V', 'e', 'a', `return (async()=>{${b}})()`)(global.vortax.ctx.last, global.vortax, e, a), [body, a]);
const click = (sel) => W(`const r=await w.wc.executeJavaScript('(()=>{const r=document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()');for(const type of ['mouseDown','mouseUp'])w.wc.sendInputEvent({type,x:Math.round(r[0]),y:Math.round(r[1]),button:'left',clickCount:1})`);
const ui = (js) => W(`return w.bw.webContents.executeJavaScript(a)`, js);
const key = (keyCode, modifiers = [], target = 'w.bw.webContents') => W(`for(const type of ['keyDown','keyUp'])${target}.sendInputEvent({type,keyCode:a[0],modifiers:a[1]})`, [keyCode, modifiers]);

// address bar, typed like a person
await ui(`document.getElementById('addr').focus()`);
for (const c of 'localhost:8793') await W(`w.bw.webContents.sendInputEvent({type:'char',keyCode:a})`, c);
await sleep(300); ok('suggestions open', await W(`return w.overlayKind==='suggest'`)); await key('Enter');
ok('address bar opens a page', await v.until(() => global.vortax.ctx.last.current.title === 'T', null, 6000), await W('return w.current.url'));
ok('tab strip shows it', await ui(`document.querySelector('.tab.on .t').textContent==='T'`));
// links and pop-ups
await click('#b'); await sleep(900); ok('link opens a tab and keeps its opener', await W(`return w.tabs.length===2&&w.current.title==='opener:true'`), await W('return w.tabs.map(t=>t.title)'));
await key('w', ['control']); await sleep(600); ok('Ctrl+W closes, back to first tab', await W(`return w.tabs.length===1&&w.current.title==='T'`));
await key('t', ['control', 'shift']); await sleep(800); ok('Ctrl+Shift+T reopens it', await W(`return w.tabs.length===2&&/popup/.test(w.current.url)`)); await W('w.close()'); await sleep(500);
await click('#w'); await sleep(1000); ok('second pop-up from one click is blocked', await W(`return w.tabs.length===2`), await W('return w.tabs.map(t=>t.url)')); await W('w.tabs[1]&&w.close(w.tabs[1].id)'); await sleep(500);
await W(`w.wc.executeJavaScript("open('/popup9')");w.current.gesture=0`); await sleep(500); ok('pop-up without a click is blocked', await W(`return w.tabs.length===1`));
await W(`w.wc.executeJavaScript("document.getElementById('v').click()",true)`); await sleep(500); ok('sites cannot open internal pages', await W(`return w.wc.getURL().startsWith('http')`));
ok('sites see no VORTAX bridge', await v.inTab(`typeof vx==='undefined'&&typeof require==='undefined'`));
// downloads
const before = await W(`return e.app.getPath('downloads')`); const dl = path.join(v.data, 'dl'); fs.mkdirSync(dl); await W(`e.app.setPath('downloads',a)`, dl);
await click('#d'); await sleep(1200); const got = fs.readdirSync(dl); ok('download stays inside the folder', got.length === 1 && fs.statSync(path.join(dl, got[0])).size === 300000, got); await W(`e.app.setPath('downloads',a)`, before);
// passwords
await v.inTab(`f.user.value='sam';f.pw.value='s3cret-test';0`); await click('#f button'); await sleep(900);
ok('offers to save the password', await W(`return !!w.bars.find(b=>b.key==='pw')`)); await ui(`document.querySelector('#note button').click()`); await sleep(500);
ok('saved, and encrypted on disk', await W(`return V.vault.items.length===1`) && !fs.readFileSync(path.join(v.data, 'passwords.bin')).includes('s3cret'));
await v.open(A); await sleep(600); ok('key button appears', await W('return !!w.current.hasLogin')); await ui(`document.getElementById('key').click()`); await sleep(400); ok('fills the sign-in', await v.inTab(`f.user.value==='sam'&&f.pw.value==='s3cret-test'`));
// history, bookmarks, find
ok('history recorded', await W(`return V.ctx.history.count()>=1`)); await key('d', ['control'], 'w.wc'); await sleep(400); ok('Ctrl+D bookmarks', await W(`return V.ctx.bookmarks.length===1`)); await sleep(200); ok('bookmarks bar shows it', await ui(`!document.getElementById('marks').hidden`));
await key('f', ['control'], 'w.wc'); await sleep(200); await ui(`(()=>{const f=document.getElementById('findText');f.value='hello';f.oninput()})()`); await sleep(600); ok('find in page', await ui(`document.getElementById('findN').textContent==='1 of 1'`), await ui(`document.getElementById('findN').textContent`)); await ui(`document.getElementById('findX').click()`);
// sleep, split, workspaces, panel
const n = await W('return w.tabs.length'); await W(`w.open()`); await sleep(500); await W(`w.sleep(w.tabs[a-1])`, n); ok('tab sleeps', await W('return !w.tabs[a-1].view&&w.tabs.length===a+1', n)); await W('w.select(w.tabs[a-1].id)', n); await sleep(900); ok('and wakes with its page', await v.inTab(`document.querySelector('h1').textContent==='hello'`).catch(() => false));
await W('w.toggleSplit()'); await sleep(400); ok('split view shows two pages', await W(`return w.tabs.filter(t=>t.view?.getVisible()).length===2`)); if (shots) await v.shot(shots + '/split.png'); await W('w.toggleSplit()');
await W(`w.workspace('play')`); await sleep(400); ok('workspace has its own tabs', await ui(`document.querySelectorAll('.tab:not(.out)').length===1`)); await W(`w.workspace('main')`);
// more bookmarks than fit, resizable panels side by side
await W(`for(let i=0;i<40;i++)V.ctx.bookmarks.push({url:'https://s'+i+'.test/',title:'Bookmark number '+i,folder:'bar'});w.push()`); await sleep(400);
const bar = await ui(`(()=>{const m=document.getElementById('marks'),l=[...m.children].filter(n=>n.id!=='more');return {more:document.getElementById('more').offsetWidth,shown:l.filter(n=>n.offsetWidth).length,all:l.length,over:m.scrollWidth-m.clientWidth}})()`); ok('bookmarks that do not fit move into a list', bar.more > 0 && bar.shown > 0 && bar.shown < bar.all && bar.over <= 0, bar);
await W(`V.ctx.bookmarks.splice(1);w.push()`); await sleep(300); ok('and the button goes away when they fit', await ui(`document.getElementById('more').offsetWidth===0`));
await W(`for(const n of ['x','tiktok']){const {WebContentsView}=e;const v=new WebContentsView();w.bw.contentView.addChildView(v,0);v.webContents.loadURL('about:blank');w.panels.set(n,v);w.togglePanel(n)}`); await sleep(300);
ok('two side panels at once', await W(`return w.panelRects.length===2&&[...w.panels.values()].every(v=>v.getVisible())&&w.current.view.getBounds().x>w.panelRects[1].x`), await W('return w.panelRects'));
await ui(`vx.call('panelWidth',{name:'x',width:500})`); ok('a panel can be made wider', await W(`return w.panelRects[0].width===500&&w.panelRects[1].width===420`), await W('return w.panelRects')); await ui(`vx.call('panelWidth',{name:'x',width:9999})`); ok('but the page keeps its room', await W(`return w.current.view.getBounds().width>=320`)); await W(`w.closePanel('x');w.closePanel('tiktok')`);
// extensions: list, unpin, and a pop-up that is fully on screen
const xd = path.join(v.data, 'ext-test'); fs.mkdirSync(xd); fs.writeFileSync(path.join(xd, 'manifest.json'), JSON.stringify({ manifest_version: 3, name: 'Wide', version: '1.0', action: { default_popup: 'p.html' } })); fs.writeFileSync(path.join(xd, 'p.html'), '<body style="margin:0;width:560px;height:420px">hi');
const xid = await W(`return (await e.session.defaultSession.extensions.loadExtension(a)).id`, xd); await sleep(900); const xb = `document.getElementById('ext').firstChild.shadowRoot.querySelector('.action')`;
ok('extension button shows', await ui(`${xb}?.offsetWidth>0`)); await ui(`vx.call('extPin','${xid}')`); await sleep(300); ok('and can be unpinned', await ui(`${xb}.offsetWidth===0`));
await ui(`vx.call('extOpen','${xid}')`); await v.until(() => { const l = global.vortax.ctx.last.bw.constructor.getAllWindows(); return l.length > 1 && l.some((b) => b.getBounds().width === 560 && b.isVisible()); }, null, 4000);
const pop = await W(`const p=e.BrowserWindow.getAllWindows().find(b=>b!==w.bw);if(!p)return null;const b=p.getBounds(),m=w.bw.getBounds();p.destroy();return {b,m}`); ok('its pop-up opens inside the window', pop && pop.b.width === 560 && pop.b.height === 420 && pop.b.x >= pop.m.x && pop.b.x + 560 <= pop.m.x + pop.m.width, pop);
// new tab page
await W(`w.open()`); await sleep(700); const pg = (c, a) => v.inTab(`vx.call(${JSON.stringify(c)},${JSON.stringify(a)})`);
ok('shortcuts: add, no junk, no doubles', await pg('addDial', { url: 'one.example.com', title: 'One' }) && await pg('addDial', { url: 'two.example.com' }) && !await pg('addDial', { url: 'two words' }) && !await pg('addDial', { url: 'one.example.com' }));
ok('shortcuts: edit and move', await pg('dialEdit', { url: 'https://two.example.com', to: { url: 'three.example.com', title: 'Three' } }) && (await pg('dialMove', { url: 'https://three.example.com', before: 'https://one.example.com' }), await W(`return V.ctx.bookmarks.filter(b=>b.folder==='dial').map(b=>b.title).join()`)) === 'Three,One');
await pg('set', { home: { news: false, weather: false } }); ok('page settings merge', await W(`return V.settings.home.news===false&&V.settings.home.clock===true`)); await W('w.close()'); await sleep(400);
// Google's refusal page offers the way in, and the offer leaves with the page
const nav = (u) => W(`w.current.view.webContents.emit('did-navigate',{},a);return w.bars.filter(b=>b.key==='gsignin').length`, u);
ok('refused Google sign-in offers the import', await nav('https://accounts.google.com/v3/signin/rejected?x=1') === 1 && await nav('https://accounts.google.com/v3/signin/identifier') === 0 && await nav('https://evil.test/https://accounts.google.com/signin/rejected') === 0);
// the engine can swap which page is visible
await W(`const o=w.tabs.find(t=>t.view&&t!==w.current);w.current.view.setVisible(false);o?.view.setVisible(true)`); await sleep(1300); ok('the active page comes back by itself', await W(`return w.tabs.every(t=>!t.view||t.view.getVisible()===(t===w.current))`));
// ad blocker switch
ok('blocker is on by default', await W(`return V.settings.adblock&&!!V.ctx.blocker.check('https://securepubads.g.doubleclick.net/tag/js/gpt.js','script','https://example.com/',1)`));
await W(`V.setSettings({adblock:false})`); ok('blocker can be turned off', await W(`return V.ctx.blocker.check('https://securepubads.g.doubleclick.net/tag/js/gpt.js','script','https://example.com/',1)===null`)); await W(`V.setSettings({adblock:true,adblockOff:['example.com']})`); ok('or for one site', await W(`return !V.ctx.blocker.isOn('https://www.example.com/')&&V.ctx.blocker.isOn('https://other.com/')`));
// panels and pages
for (const [k, id] of [['shield', 'shield'], ['control', 'gauge']]) { await ui(`document.getElementById('${id}').click()`); await sleep(900); ok(k + ' panel', await W(`return w.overlayKind===a&&(await w.overlay.webContents.executeJavaScript('document.body.innerText.length'))>40`, k)); if (shots) await v.shot(`${shots}/p-${k}.png`); await W('w.hideOverlay()'); }
for (const p of ['settings', 'history', 'bookmarks', 'downloads', 'extensions', 'passwords', 'import']) { await W(`w.show(a)`, p); await sleep(700); ok('page: ' + p, await v.inTab(`!!document.querySelector('h1')`)); if (shots) await v.shot(`${shots}/p-${p}.png`); }
const names = await W(`const o=[];for(const t of w.tabs)if(t.view&&/^vortax/.test(t.url)&&!/import/.test(t.url))o.push(await t.view.webContents.executeJavaScript('document.body.innerText'));return o.join(' ')`); const hit = names.match(/\b(tor|opera|chrome|chromium|firefox|brave|safari|edge)\b/gi); ok('no other browser named', !hit, hit);
// private window
await W(`V.ctx.newWindow({priv:true}).open(a)`, A); await sleep(1500); const h = await W('return V.ctx.history.count()'); ok('private window keeps no history', await W(`return w.priv&&V.ctx.history.count()===a`, h) && !(await W('return !!w.current.hasLogin&&w.ses===V.ctx.session'))); await W('w.bw.close()'); await sleep(600);
// fail closed
await W(`V.setSettings({mode:'proxy',proxy:''})`); await sleep(500); await v.open('https://example.com/', 9000); ok('no proxy set: traffic stops', await W('return w.current.failed===true'), await W('return w.current'));
await sleep(300); const errs = v.log.join('').split('\n').filter((l) => /uncaught|unhandled|TypeError|ReferenceError/i.test(l)); ok('no errors logged', !errs.length, errs.slice(0, 5));
clearTimeout(guard); await v.stop(); srv.close(); console.log(bad ? `${bad} FAILED` : 'all passed'); process.exit(bad ? 1 : 0);
