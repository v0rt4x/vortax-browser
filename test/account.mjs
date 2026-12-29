// The account with the real server code and two "PCs": node test/account.mjs [folder for pictures]. Needs PHP (env PHP=path).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { start, sleep } from './lib.mjs';
const php = process.env.PHP || 'D:/claude/tools/php/php.exe'; if (!fs.existsSync(php)) { console.log('account: skipped, no PHP here'); process.exit(0); }
const store = fs.mkdtempSync(path.join(os.tmpdir(), 'vortax-acc-')), shots = process.argv[2], URL_ = 'http://127.0.0.1:8790/'; process.env.VORTAX_ACCOUNTS = URL_;
const srv = spawn(php, ['-S', '127.0.0.1:8790', '-t', 'server'], { env: { ...process.env, VORTAX_DATA: store }, stdio: 'ignore' }); await sleep(700);
let bad = 0; const ok = (name, c, extra = '') => { if (!c) bad++; console.log(c ? 'ok  ' : 'FAIL', name, c ? '' : JSON.stringify(extra)); };
const apps = [], bye = (code) => { srv.kill(); for (const a of apps) a.app.process().kill(); process.exit(code); }; process.on('uncaughtException', (x) => { (async () => { console.log('FAIL', x.stack.slice(0, 500)); for (const v of apps) console.log(await v.W('return trail').catch((e) => e.message.slice(0, 80))); bye(1); })(); });
setTimeout(() => { console.log('TIMEOUT'); bye(1); }, 90000).unref();
const pc = async (extra = {}) => { const v = await start({ settings: { mode: 'direct', startup: 'new', vaultLock: 0, ...extra } }); apps.push(v); v.W = (body, a) => v.ev((e, [b, a]) => new Function('w', 'V', 'e', 'a', `return (async()=>{${b}})()`)(global.vortax.ctx.last, global.vortax, e, a), [body, a]); v.pic = (n) => shots && v.shot(path.join(shots, n + '.png')); v.call = (c, a) => v.inTab(`vx.call(${JSON.stringify(c)},${JSON.stringify(a)})`); await v.W(`w.show('account')`); await sleep(1200); await v.W(`global.trail=[];w.wc.on('did-start-navigation',(d)=>d.isMainFrame&&trail.push(['nav',d.url]));w.wc.on('render-process-gone',(_e,d)=>trail.push(['gone',d.reason]));w.wc.on('destroyed',()=>trail.push(['closed']));w.wc.on('input-event',(_e,i)=>i.type==='mouseDown'&&trail.push(['click']))`); return v; };
const post = (b) => fetch(URL_, { method: 'POST', body: JSON.stringify(b) }).then(async (r) => ({ code: r.status, ...await r.json() })), sync = (v) => v.W('await V.account.sync();return V.account.error');
const NAME = 'sam@a.test', PASS = 'Purple-Giraffe-Boat-9', NEXT = 'Orange-Lantern-Hill-3', MASTER = 'winter apple train';
const [a, b] = await Promise.all([pc(), pc()]);

// PC one: a life worth keeping
await a.W(`V.vault.put({origin:'https://shop.test',user:'sam',pass:'Shop-Pass-55'});V.vault.save({type:'card',title:'Everyday',number:'4242424242424242'});await V.vault.protect(a);V.setSettings({accent:'crimson',engine:'bing'});V.ctx.bookmarks.push({url:'https://news.test/',title:'News',folder:'bar'});V.ctx.history.add('https://seen.test/page','Seen')`, MASTER);
await a.pic('join'); ok('weak password refused', /longer/.test((await a.call('accountJoin', { name: NAME, pass: 'password12' })).error));
const { code, error } = await a.call('accountJoin', { name: NAME, pass: PASS }); ok('account made, with a code', /^([A-Z2-9]{5}-){4}[A-Z2-9]{5}$/.test(code || ''), error); ok('first save', await sync(a) === '', await sync(a));
const raw = () => fs.readdirSync(store).map((f) => { try { return fs.readFileSync(path.join(store, f), 'latin1'); } catch { return ''; } }).join(''); ok('the server holds nothing readable', !/Shop-Pass|shop\.test|news\.test|seen\.test|crimson|4242|Purple-Gir/.test(raw()) && !raw().includes(code));
ok('taken name', /taken/.test((await b.call('accountJoin', { name: NAME.toUpperCase(), pass: PASS })).error)); ok('wrong password', /not right/.test((await b.call('accountLogin', { name: NAME, pass: 'nope nope nope' })).error));

// PC two: fresh install, sign in
ok('sign in', !(await b.call('accountLogin', { name: NAME, pass: PASS })).error); let s = await b.W(`return [V.settings.accent,V.settings.engine,V.ctx.bookmarks.some(x=>x.url==='https://news.test/'),V.ctx.history.list('seen').length,V.settings.mode]`);
ok('settings, bookmarks and history are back', s.join() === 'crimson,bing,true,1,direct', s); ok('passwords wait for the master password', await b.W(`return V.account.need==='vault'&&V.vault.items.length===0`)); await b.W(`w.wc.reload()`); await sleep(900); await b.pic('account');
ok('wrong master password', /not the master/.test((await b.call('accountVault', { secret: 'something' })).error)); ok('right one', !(await b.call('accountVault', { secret: MASTER })).error);
ok('passwords are back, still protected', await b.W(`return V.vault.has('https://shop.test','sam','Shop-Pass-55')&&V.vault.items.length===2&&!!V.vault.wraps`), await b.W('return [V.vault.items.length,V.account.need,V.account.error]'));
// both ways
await b.W(`const i=V.vault.logins[0];V.vault.save({...i,pass:'Shop-Pass-66'});V.vault.put({origin:'https://two.test',user:'x',pass:'Two-Pass-1'});V.ctx.bookmarks.splice(V.ctx.bookmarks.findIndex(x=>x.url==='https://news.test/'),1)`); await a.W(`V.setSettings({engine:'ecosia'});V.ctx.bookmarks.push({url:'https://later.test/',title:'L',folder:'bar'})`);
await sync(b); await sync(a); await sync(b); s = []; for (const v of [a, b]) s.push(await v.W(`return [V.vault.has('https://shop.test','sam','Shop-Pass-66'),V.vault.logins.length,V.settings.engine,V.ctx.bookmarks.filter(x=>/news|later/.test(x.url)).map(x=>x.title).join()].join()`));
ok('both PCs end up the same', s[0] === 'true,2,ecosia,L' && s[1] === s[0], s);
const rev = () => post({ do: 'get', token: tok }).then((r) => r.rev), tok = await a.W('return V.account.state.token'), r1 = await rev(); await sync(a); await sync(b); ok('nothing changed, nothing sent', await rev() === r1, [r1, await rev()]);
await a.W(`V.vault.remove(V.vault.logins.find(i=>i.user==='x').id)`); await sync(a); await sync(b); ok('a deleted password goes to the trash there', await b.W(`return V.vault.logins.length===1&&V.vault.trash.length===1`));
await b.W('V.vault.lock()'); await sync(b); await sync(a); ok('a locked PC does not empty the account', await a.W('return V.vault.items.length') === 2); await b.W('await V.vault.unlock(a)', MASTER);
await a.W(`V.ctx.history.clear()`); await sync(a); await sync(b); await sync(a); ok('cleared history stays cleared', await a.W('return V.ctx.history.count()') === 0);
// panel, page
const over = (js) => a.W('return w.overlay.webContents.executeJavaScript(a,true)', js), shell = a.app.windows().find((p) => p.url().startsWith('vortax://shell')); await shell.locator('#me').click(); for (let i = 0; i < 25; i++) { await sleep(200); if (await over(`/Saved/.test(box.textContent)`)) break; } ok('panel says hello', await over(`/Hello sam!/.test(box.textContent)&&/Saved just now/.test(box.textContent)`), await over('box.textContent')); await a.pic('me'); await a.W('w.hideOverlay();w.wc.reload()'); await sleep(1000); ok('page lists both PCs', await a.inTab(`(document.body.textContent.match(/Last seen/g)||[]).length===1&&/This PC/.test(document.body.textContent)`)); await a.pic('manage');
// forgotten password
const re = await b.call('accountRecover', { name: NAME, code: code.toLowerCase(), pass: NEXT }); ok('recovery code sets a new password', !!re.code && re.code !== code, re.error); await sync(a); ok('the other PC is signed out and keeps its things', await a.W(`return !V.account.state&&V.vault.items.length===2`) && /signed out/.test(await a.W('return V.account.error')));
ok('old password is dead', /not right/.test((await a.call('accountLogin', { name: NAME, pass: PASS })).error)); ok('new one works', !(await a.call('accountLogin', { name: NAME, pass: NEXT })).error && await a.W(`return V.vault.items.length===2&&V.account.error===''`), await a.W('return [V.vault.items.length,V.account.error,V.account.need]'));
// the server on its own
ok('no token, no parcel', (await post({ do: 'get', token: 'a'.repeat(64) })).code === 401); ok('stale save refused', (await post({ do: 'put', token: await a.W('return V.account.state.token'), rev: 0, box: 'x' })).code === 409); ok('nonsense refused', (await post({ do: 'put', token: ['x'] })).code === 400 && (await post({ do: "x' OR 1" })).code === 400);
let last; const key = 'A'.repeat(43); for (let i = 0; i < 9; i++) last = await post({ do: 'login', name: 'someone', auth: key }); ok('guessing is slowed down', last.code === 429, last);
ok('delete', !(await a.call('accountDelete', { pass: NEXT })).error); ok('gone from the server, kept here', (await post({ do: 'login', name: NAME, auth: key })).code === 403 && !raw().includes(NAME) | await a.W('return V.vault.items.length===2'));
const errs = [...a.log, ...b.log].filter((l) => /TypeError|ReferenceError|Unhandled/.test(l)); ok('no errors', !errs.length, errs.slice(0, 3));
await Promise.all([a.stop(), b.stop()]); srv.kill(); console.log(bad ? `${bad} FAILED` : 'all passed'); process.exit(bad ? 1 : 0);
