// Player tools on ordinary sites, against a local clip: node test/player.mjs [picture folder]
import { createRequire } from 'node:module'; import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
import { start, sleep } from './lib.mjs';
const clip = fs.readFileSync(path.join(import.meta.dirname, 'clip.webm')), P = 8794, Q = 8795, shots = process.argv[2];
const tag = (src) => `<body style="background:#101014;color:#ccc;font:16px sans-serif;margin:120px 260px"><div style="overflow:hidden;background:#000"><video id=v loop autoplay controls style="width:100%;display:block" src="${src}"><track kind=subtitles label=English srclang=en src=/s.vtt><track kind=subtitles label=French srclang=fr src=/s.vtt></video></div><p>Text under the player`;
const serve = (port) => http.createServer((q, r) => {
  if (q.url === '/clip') { r.setHeader('content-type', 'video/webm'); return r.end(clip); }
  if (q.url === '/s.vtt') { r.setHeader('content-type', 'text/vtt'); return r.end('WEBVTT\n\n00:00.000 --> 00:09.000\nHello subtitles\n'); }
  r.setHeader('content-type', 'text/html');
  r.end(`<title>P</title>${q.url === '/frame' ? `<iframe allow=autoplay style="width:700px;height:420px" src="http://127.0.0.1:${Q}/"></iframe>` : q.url === '/foreign' ? tag(`http://127.0.0.1:${Q}/clip`) : q.url === '/none' ? 'no video' : tag('/clip')}
  <script>window.hls={levels:[{height:360},{height:720}],currentLevel:-1,autoLevelEnabled:true}</script>`);
}).listen(port);
const servers = [serve(P), serve(Q)];
const v = await start({ settings: { mode: 'direct', startup: 'new' } }); const guard = setTimeout(() => { console.log('TIMEOUT'); v.app.process().kill(); process.exit(1); }, 58000);
let bad = 0; const ok = (name, c, extra = '') => { if (!c) bad++; console.log(c ? 'ok  ' : 'FAIL', name, c ? '' : JSON.stringify(extra)); };
const W = (body, a) => v.ev((e, [b, a]) => new Function('w', 'V', 'e', 'a', `return (async()=>{${b}})()`)(global.vortax.ctx.last, global.vortax, e, a), [body, a]);
const cmd = (name, value) => W('return w.player(a[0],a[1])', [name, value]), set = (p) => W('return w.playerSet(a)', p), page = async (u) => { await v.open(`http://localhost:${P}${u}`); await sleep(900); };

await page('/none'); ok('no player, no button', await W('return !w.current.media') && await cmd('state') === null);
await page('/'); let s = await cmd('state'); ok('finds the player', s?.video && s.sound && await W('return w.state().media'), s);
ok('speed', (await cmd('rate', 1.5)).rate === 1.5 && await v.inTab(`v.playbackRate===1.5`));
s = await cmd('subs', 1); ok('subtitles', s.subs.join() === 'English,French' && s.sub === 1 && await v.inTab(`v.textTracks[1].mode==='showing'&&v.textTracks[0].mode==='disabled'`), s); await cmd('subs', -1);
s = await cmd('quality', 2); ok('quality where the player offers it', s.quality.list.join() === 'Auto,360p,720p' && await v.inTab('hls.currentLevel===1'), s.quality);
await set({ stable: true, voice: true, ambient: true }); await cmd('boost', 2); await sleep(1500); ok('sound still plays with stable volume and boosts on', await W('return w.wc.isCurrentlyAudible()'));
ok('light surrounds the picture', await v.inTab(`(()=>{const a=document.getElementById('vtp-glow').getBoundingClientRect(),b=v.getBoundingClientRect();return a.left<b.left&&a.right>b.right&&a.top<b.top&&getComputedStyle(document.getElementById('vtp-glow')).pointerEvents==='none'})()`));
if (shots) { await v.shot(path.join(shots, 'player.png')); await W(`w.bw.webContents.executeJavaScript("document.getElementById('yt').click()")`); await sleep(900); await v.shot(path.join(shots, 'player-panel.png')); await W('w.hideOverlay()'); }
await cmd('sleep', 15); ok('sleep timer', (await cmd('state')).sleep === 15);
await page('/foreign'); await sleep(1500); s = await cmd('state'); ok('a video that would go silent is left alone', s.sound === false && await W('return w.wc.isCurrentlyAudible()'), s); ok('its choices came back for this site', s.prefs.stable && await v.inTab(`!!document.getElementById('vtp-glow')`));
await page('/frame'); s = await cmd('rate', 2); ok('works in an embedded player', s?.rate === 2, s);
await set({ stable: false, voice: false, ambient: false }); ok('nothing kept once all is off', await W('return Object.keys(V.settings.players).length===0'));
// YouTube's own script, on a stand-in for its player
await page('/'); await v.inTab(`(()=>{const p=document.createElement('div');p.id='movie_player';v.before(p);p.append(v);const b=document.createElement('button');b.className='ytp-subtitles-button';b.ariaPressed='false';b.onclick=()=>{b.ariaPressed=String(b.ariaPressed!=='true')};p.append(b);p.track={};p.asked=[];p.list=[];p.getAvailableQualityData=()=>p.list;p.setPlaybackQualityRange=(q)=>{p.asked.push(q)};p.getPlayerResponse=()=>({captions:{playerCaptionsTracklistRenderer:{captionTracks:[{languageCode:'en',name:{simpleText:'English'}},{languageCode:'fr',kind:'asr',name:{runs:[{text:'French (auto)'}]}}]}}});p.getOption=()=>p.track;p.setOption=(_m,_o,t)=>{p.track=t};v.play()})();0`);
const yt = createRequire(import.meta.url)('../src/youtube.js'), inject = (o) => v.inTab(yt.script({ eq: 'off', quality: 'auto', glowSize: 60, glowPower: 60, glowColour: 150, ...o }) + ';0');
await inject({}); let y = await v.inTab(`__vtx.cmd('state')`); ok('YouTube: lists subtitles, off at first', y.subs.map((x) => x.name).join() === 'English,French (auto)' && y.sub === '', y);
await v.inTab(`__vtx.cmd('subs','fr|asr')`); await sleep(600); y = await v.inTab(`__vtx.cmd('state')`); ok('YouTube: subtitles on', y.sub === 'fr|asr', y.sub); await v.inTab(`__vtx.cmd('subs','')`); ok('YouTube: subtitles off', (await v.inTab(`__vtx.cmd('state')`)).sub === '');
const asked = () => v.inTab(`document.getElementById('movie_player').asked.join()`); await inject({ quality: 'highres' }); await sleep(1200); const early = await asked();
await v.inTab(`document.getElementById('movie_player').list=[{quality:'highres',isPlayable:false},{quality:'hd1440',isPlayable:true},{quality:'hd720',isPlayable:true}];0`); await sleep(2400); ok('YouTube: highest playable quality, once the list arrives, once', early === '' && await asked() === 'hd1440', [early, await asked()]);
await inject({ stable: true, voice: true }); await sleep(1200); ok('YouTube: sound plays with stable volume and voice boost', await W('return w.wc.isCurrentlyAudible()'));
clearTimeout(guard); await v.stop(); servers.forEach((x) => x.close()); console.log(bad ? `${bad} FAILED` : 'player: all passed'); process.exit(bad ? 1 : 0);
