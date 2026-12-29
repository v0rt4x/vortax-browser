// The password manager in the real app, with real clicks: node test/passwords.mjs sites|page [folder for pictures]
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { start, sleep } from './lib.mjs';
const part = process.argv[2], sites = part === 'sites', shots = process.argv[3], port = sites ? 8799 : 8793, css = '<style>body{font:16px sans-serif;margin:40px}input,select{display:block;margin:8px 0;padding:10px;width:320px}</style>';
const PAGES = {
  '/login': '<form id=f action="/done"><input id=u name=user><input id=p type=password name=pw><button id=go>Go</button></form><input id=c autocomplete="one-time-code">',
  '/join': '<form id=f action="/done"><input id=u type=email name=email><input id=p type=password autocomplete="new-password"><input id=p2 type=password autocomplete="new-password"><button id=go>Go</button></form>',
  '/step': '<form><input id=u name=username></form>',
  '/pay': '<form><input id=n autocomplete="cc-number"><input id=e autocomplete="cc-exp"><select id=m autocomplete="cc-exp-month"><option value="">-</option><option value=1>01</option><option value=3>03</option></select><input id=s autocomplete="cc-csc"><input id=x autocomplete="given-name"></form>',
};
const srv = http.createServer((q, r) => { r.setHeader('content-type', 'text/html'); r.end(`<title>${q.url}</title>${css}${PAGES[q.url] || 'done'}`); }).listen(port);
const A = `http://localhost:${port}`, B = `http://127.0.0.1:${port}`;
const v = await start({ settings: { mode: 'direct', startup: 'new' } });
const guard = setTimeout(() => { console.log('TIMEOUT'); v.app.process().kill(); process.exit(1); }, 88000);
let bad = 0; const ok = (name, c, extra = '') => { if (!c) bad++; console.log(c ? 'ok  ' : 'FAIL', name, c ? '' : JSON.stringify(extra)); };
process.on('uncaughtException', (x) => { console.log('FAIL', x.stack.slice(0, 500)); v.app.process().kill(); process.exit(1); });
const W = (body, a) => v.ev((e, [b, a]) => new Function('w', 'V', 'e', 'a', `return (async()=>{${b}})()`)(global.vortax.ctx.last, global.vortax, e, a), [body, a]);
const over = (js) => W('return w.overlay.webContents.executeJavaScript(a,true)', js), pic = (n) => shots && v.shot(path.join(shots, n + '.png'));
const click = async (sel) => { const p = await v.inTab(`(()=>{const r=document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()`); await W(`for(const type of ['mouseDown','mouseUp'])w.wc.sendInputEvent({type,x:Math.round(a[0]),y:Math.round(a[1]),button:'left',clickCount:1})`, p); await sleep(350); };
const kind = () => W('return w.overlayKind||null'), val = (id) => v.inTab(`document.getElementById('${id}').value`), key = (k) => W(`w.wc.sendInputEvent({type:'keyDown',keyCode:a});w.wc.sendInputEvent({type:'keyUp',keyCode:a})`, k);
const mine = async () => { await W(`w.show('passwords')`); for (let i = 0; i < 40; i++) { await sleep(200); if (await v.inTab(`!!document.querySelector('.vault .item,.door')`).catch(() => 0)) break; } }, press = (text) => v.inTab(`(()=>{const l=[...document.querySelectorAll('dialog[open]')].at(-1)||document;const b=[...l.querySelectorAll('button')].find(b=>b.textContent.trim()===${JSON.stringify(text)});if(!b)return false;b.click();return true})()`);
await sleep(1200);
if (!sites && part !== 'page') throw new Error('say sites or page');

if (sites) {
// signing in, saving
await v.open(A + '/login'); await click('#u'); ok('nothing saved, nothing offered', await kind() === null, await kind());
await v.inTab(`u.value='sam@a.test';p.value='Winter-Pass-77';0`); await click('#go'); await sleep(600);
ok('offers to save', await W(`return w.bars.some(b=>b.key==='pw'&&b.buttons.length===3)`)); await W(`w.answer(w.bars.find(b=>b.key==='pw').id,1)`); ok('saved', await W('return V.vault.logins.length') === 1);
// the list under the field
await v.open(A + '/login'); await v.inTab(`u.focus();0`); await sleep(300); ok('a page cannot open the list by itself', await kind() === null, await kind());
await click('#u'); ok('a click shows it', await kind() === 'pw', await kind()); ok('with the name and no password', await over(`/sam@a\\.test/.test(box.textContent)&&!/Winter/.test(document.documentElement.outerHTML)`)); await pic('fill');
ok('the page keeps the keyboard', await v.inTab(`document.activeElement.id`) === 'u'); await key('Escape'); await sleep(300); ok('Escape hides it', await kind() === null);
await click('#p'); await over(`document.querySelector('.pws button').click()`); await sleep(400); ok('fills both fields', await val('u') === 'sam@a.test' && await val('p') === 'Winter-Pass-77', [await val('u'), await val('p')]);
await v.open(A + '/step'); await click('#u'); await over(`document.querySelector('.pws button').click()`); await sleep(400); ok('fills a name asked on its own', await val('u') === 'sam@a.test');
await v.open(B + '/login'); await click('#u'); ok('another site gets nothing', await kind() === null, await kind());
// authenticator code
await W(`const i=V.vault.logins[0];i.totp='GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';V.vault.flush()`); await v.open(A + '/login'); await click('#c'); await over(`document.querySelector('.pws button').click()`); await sleep(400); ok('fills the 6-digit code', /^\d{6}$/.test(await val('c')), await val('c'));
// a new account
await v.open(A + '/join'); await click('#p'); ok('offers a strong password', await over(`!!document.querySelector('.fresh')`)); await pic('strong'); await over(`document.querySelector('.fresh').click()`); await sleep(400);
const made = await val('p'); ok('fills both new password fields', made.length === 20 && made === await val('p2'), made.length); ok('and keeps it for later', await W('return V.vault.made[0].pass===a', made));
await v.inTab(`u.value='new@a.test';0`); await click('#go'); await sleep(600); ok('offers to save the new account', await W(`return w.bars.some(b=>b.key==='pw'&&/new@a/.test(b.text))`)); await W(`w.answer(w.bars.find(b=>b.key==='pw').id,1)`);
}
// cards and details
if (!sites) await W(`for(const [user,pass] of [['sam@a.test','Winter-Pass-77'],['new@a.test','Kq7#vXw2!mLp9$zRt4&a']])V.vault.put({origin:'${A}',user,pass,totp:'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'})`);
await W(`V.vault.save({type:'card',title:'Everyday',holder:'Test Person',number:'4242 4242 4242 4242',month:'3',year:'2031',cvc:'123'});V.vault.save({type:'identity',first:'Sam',last:'Test',email:'sam@a.test'});V.vault.save({type:'login',origin:'weak.test',user:'sam',pass:'password123'});V.vault.save({type:'note',title:'Door',note:'1st floor'})`);
if (sites) {
await v.open(A + '/pay'); await click('#n'); ok('card list hides the number', await over(`/•••• 4242/.test(box.textContent)&&!/424242/.test(box.textContent)`)); await over(`document.querySelector('.pws button').click()`); await sleep(400);
const paid = [await val('n'), await val('e'), await val('m'), await val('s'), await val('x')]; ok('fills the card, and only the card', paid.join() === '4242424242424242,03/31,3,123,', paid); await click('#x'); await over(`document.querySelector('.pws button').click()`); await sleep(400); ok('fills personal details', await val('x') === 'Sam');
// passkeys: a quiet question must not open the Windows window
ok('quiet passkey question waits', await v.inTab(`(async()=>{const c=new AbortController();setTimeout(()=>c.abort(),600);const t=Date.now();const e=await navigator.credentials.get({mediation:'conditional',signal:c.signal,publicKey:{challenge:new Uint8Array(32)}}).catch(e=>e.name);return e==='AbortError'&&Date.now()-t>500&&await PublicKeyCredential.isConditionalMediationAvailable()===false})()`));
// the vault panel
const shell = v.app.windows().find((p) => p.url().startsWith('vortax://shell')); await v.open(A + '/login'); await shell.locator('#safe').click(); await sleep(600);
ok('panel: suggestion first', await over(`document.querySelector('.list h3').textContent==='For this website'&&document.querySelectorAll('.it').length>=7`), await kind()); await pic('vault');
await over(`document.querySelectorAll('.it [title^=More]')[0].click()`); await sleep(200); ok('panel: menu', await over(`[...document.querySelectorAll('.more:not([hidden]) button')].map(b=>b.textContent).filter(t=>!/6-digit/.test(t)).join()`) === 'Copy name or email,Copy password,Edit,Password history,Move to trash', await over(`document.querySelector('.more:not([hidden])')?.textContent`)); await pic('vaultmenu');
await over(`(()=>{const f=document.querySelector('.safe>input');f.value='weak';f.oninput()})()`); ok('panel: search', await over(`document.querySelectorAll('.it').length`) === 1);
await over(`[...document.querySelectorAll('.more button')].find(b=>/trash/.test(b.textContent)).click()`); await sleep(400); ok('panel: to the trash', await W(`return V.vault.trash.length===1&&!V.vault.logins.some(i=>/weak/.test(i.origin))`));
await over(`document.querySelector('.it .main').click()`); await sleep(400); ok('panel: fills the page', await val('u') !== '' && await val('p') !== '', await val('u'));
await mine(); await press('Trash'); await sleep(200); await press('Restore'); await sleep(500); ok('restored', await W(`return V.vault.logins.some(i=>/weak/.test(i.origin))&&!V.vault.trash.length`));
} else {

// the page
await mine(); ok('lists everything', await v.inTab(`document.querySelectorAll('.vault .item').length`) === 6, await v.inTab(`document.querySelectorAll('.vault .item').length`)); ok('no password in the page', !await v.inTab(`/password123|Winter-Pass|4242424242/.test(document.documentElement.outerHTML)`)); await pic('list');
await press('Add password'); await sleep(300); await v.inTab(`(()=>{const i=document.querySelectorAll('dialog input');i[0].value='bad site';i[1].value='x';i[2].value='y'})()`); await press('Save'); await sleep(400); ok('a wrong website is explained', await v.inTab(`/website/.test(document.querySelector('dialog .wrong').textContent)`));
await v.inTab(`document.querySelector('dialog input').value='shop.test';document.querySelector('dialog [title="Make a strong password"]').click()`); await sleep(300); await pic('edit'); await press('Save'); await sleep(600); ok('added by hand', await W(`return V.vault.logins.some(i=>i.origin==='https://shop.test'&&i.pass.length===20)`));
await v.inTab(`[...document.querySelectorAll('.item .m')].find(b=>/^localhost/.test(b.textContent)&&/sam/.test(b.textContent)).click()`); await sleep(500); ok('shows the running code', await v.inTab(`/^\\d{3} \\d{3} +\\d+s$/.test(document.querySelector('.code').textContent)`)); await press('Cancel'); await sleep(200);
await press('Password health'); await v.inTab(`[...document.querySelectorAll('.side button')].find(b=>/health/.test(b.textContent)).click()`); await sleep(300); ok('health finds the weak one', await v.inTab(`/1 of 4/.test(document.querySelector('.score').textContent)&&/weak\\.test/.test(document.querySelector('.vault').textContent)`), await v.inTab(`document.querySelector('.score').textContent`)); await pic('health');
await press('Generator'); await sleep(300); ok('generator', (await v.inTab(`document.querySelector('.made').textContent`)).length === 20); await pic('generator');
// master password
await press('Safety and backup'); await sleep(200); await pic('safety'); await press('Set it up'); await sleep(200); const type = (...l) => v.inTab(`(()=>{const i=[...document.querySelectorAll('dialog[open]')].at(-1).querySelectorAll('input');${JSON.stringify(l)}.forEach((t,n)=>{i[n].value=t})})()`);
await type('test master one', 'other'); await press('Continue'); await sleep(200); ok('both must match', await v.inTab(`/same/.test(document.querySelector('dialog .wrong').textContent)`)); await type('test master one', 'test master one'); await press('Continue');
await v.until(() => global.vortax.vault.wraps, null, 8000); await sleep(400); const code = await v.inTab(`document.querySelector('dialog .made').textContent`); ok('recovery code is shown', /^([A-Z2-9]{5}-){4}[A-Z2-9]{5}$/.test(code)); await press('I wrote it down'); await sleep(400);
await press('Lock'); await sleep(600); ok('locked: list gone from the page and memory', await v.inTab(`!!document.querySelector('.door')&&!document.querySelector('.vault')`) && await W('return V.vault.locked&&V.vault.items.length===0')); await pic('locked');
await v.inTab(`document.querySelector('.door input').value='nope nope';document.querySelector('.door .main').click()`); await v.inTab(`new Promise(r=>{const t=setInterval(()=>{if(document.querySelector('.wrong')?.textContent){clearInterval(t);r(1)}},50);setTimeout(r,8000)})`); ok('wrong password stays out', await W('return V.vault.locked') && await v.inTab(`!!document.querySelector('.wrong').textContent`));
await v.open(A + '/login'); await click('#u'); ok('a locked vault asks first', await over(`!!document.querySelector('.unlock')&&!/sam/.test(box.textContent)`)); await pic('unlock'); await W('w.overlay.webContents.focus()'); await sleep(100);
await over(`document.querySelector('.unlock input').value='test master one';document.querySelector('.unlock .main').click()`); await v.until(() => !global.vortax.vault.locked, null, 8000); await sleep(400); ok('then shows the list', await kind() === 'pw' && await over(`/sam@a/.test(box.textContent)`), await kind());
await over(`document.querySelector('.pws button').click()`); await sleep(400); ok('and fills', await val('p') === 'Winter-Pass-77'); await W(`V.vault.lock()`);
await v.open(A + '/login'); await v.inTab(`u.value='late@a.test';p.value='Late-Pass-88';0`); await click('#go'); await sleep(500); await W(`w.answer(w.bars.find(b=>b.key==='pw').id,1)`); await sleep(400); await over(`document.querySelector('.unlock input').value=${JSON.stringify(code)};document.querySelector('.unlock .main').click()`); await v.until(() => !global.vortax.vault.locked, null, 9000); await sleep(300);
ok('saving while locked waits for the unlock, recovery code works', await W(`return V.vault.has('${A}','late@a.test','Late-Pass-88')`));
ok('nothing readable on disk', !/Winter|late@a|4242/.test(fs.readFileSync(path.join(v.data, 'passwords.bin'), 'latin1')));
}
ok('sites see none of it', (await v.open(A + '/login'), await v.inTab(`typeof vx==='undefined'`))); ok('no errors', !v.log.some((l) => /TypeError|ReferenceError|Unhandled/.test(l)), v.log.filter((l) => /Error|Unhandled/.test(l)).slice(0, 3));
clearTimeout(guard); await v.stop(); srv.close(); console.log(bad ? `${bad} FAILED` : 'all passed'); process.exit(bad ? 1 : 0);
