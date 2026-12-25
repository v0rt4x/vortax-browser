// Player tools for every site except YouTube, which has its own. `inject` is turned
// into text and run in each frame of the page, because many players sit in a frame.
function inject(opts) {
  const KEY = '__vtp';
  if (window[KEY]) { window[KEY].set(opts); return; }
  let o = opts, rate = 0, boost = 1, loop = false, sleepAt = 0, fadeFrom = null, ctx = null, nodes = null, raf = 0, canvas = null, drawn = 0, main = null;
  const wired = new WeakSet(), refused = new WeakSet();

  // The biggest visible video, one that is playing first; else a playing sound. Looks inside web components too.
  const all = (root, out = []) => { for (const e of root.querySelectorAll('*')) { if (e.tagName === 'VIDEO' || e.tagName === 'AUDIO') out.push(e); if (e.shadowRoot) all(e.shadowRoot, out); } return out; };
  const score = (m) => { const r = m.getBoundingClientRect(), live = !m.paused && !m.ended; return m.tagName === 'AUDIO' ? (live ? 2 : 0) : m.readyState < 1 || r.width < 120 ? 0 : r.width * r.height * (live ? 100 : 1); };
  const find = () => { let best = null, top = 0; for (const m of all(document)) { const s = score(m); if (s > top) { top = s; best = m; } } return (main = best); };

  // A video from another server that did not allow it would go silent once its sound is
  // routed through here, for good. Reading one pixel fails in exactly the same cases.
  const mayRoute = (m) => {
    if (m.mediaKeys || refused.has(m)) return false;
    if (m.srcObject || /^(blob|data):/.test(m.currentSrc)) return true;
    if (m.tagName === 'AUDIO' || !m.videoWidth) { try { return !!m.crossOrigin || new URL(m.currentSrc).origin === location.origin; } catch { return false; } }
    try { const g = document.createElement('canvas').getContext('2d'); g.drawImage(m, 0, 0, 1, 1); g.getImageData(0, 0, 1, 1); return true; } catch { return false; }
  };
  const wanted = () => o.stable || o.voice || boost !== 1;
  const sound = () => {
    const m = main; if (!m || m.readyState < 2 || (!nodes && !wanted()) || (!wired.has(m) && !mayRoute(m))) return;
    if (!ctx) {
      ctx = new AudioContext();
      const f = (type, frequency) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = frequency; return b; };
      nodes = [f('lowshelf', 160), f('peaking', 2200), ctx.createDynamicsCompressor(), ctx.createGain()];
      nodes[0].connect(nodes[1]).connect(nodes[2]).connect(nodes[3]).connect(ctx.destination);
    }
    const go = () => {
      if (ctx.state !== 'running') return;
      if (!wired.has(m)) { if (!wanted()) return; try { ctx.createMediaElementSource(m).connect(nodes[0]); wired.add(m); } catch { refused.add(m); return; } } // the player already uses its sound itself
      nodes[0].gain.value = o.voice ? -4 : 0; nodes[1].gain.value = o.voice ? 6 : 0;
      const c = nodes[2]; c.threshold.value = o.stable ? -32 : 0; c.ratio.value = o.stable ? 6 : 1; c.knee.value = o.stable ? 24 : 0; c.release.value = 0.3;
      nodes[3].gain.value = boost;
    };
    if (ctx.state === 'running') go(); else ctx.resume().then(go).catch(() => {});
  };

  // Light around the picture. It lies over the page with the picture cut out, so it
  // works whatever the site's layout is; in full screen it fills the black bars.
  const glow = (now) => {
    raf = requestAnimationFrame(glow); if (document.hidden) return;
    const m = main, full = document.fullscreenElement, r = m?.isConnected && m.tagName === 'VIDEO' && m.videoWidth && m.getBoundingClientRect();
    if (!r || r.width < 240 || full === m) { if (canvas) canvas.style.display = 'none'; return; }
    const host = full || document.body; if (!host) return;
    if (!canvas) { canvas = document.createElement('canvas'); canvas.width = 32; canvas.height = 18; canvas.id = 'vtp-glow'; canvas.ariaHidden = 'true'; }
    if (canvas.parentNode !== host) host.append(canvas);
    const k = getComputedStyle(m).objectFit === 'contain' ? Math.min(r.width / m.videoWidth, r.height / m.videoHeight) : 0, w = k ? m.videoWidth * k : r.width, h = k ? m.videoHeight * k : r.height;
    const s = Math.min(130, Math.max(40, w * 0.09)), x = r.left + (r.width - w) / 2 - s, y = r.top + (r.height - h) / 2 - s, W = w + 2 * s, H = h + 2 * s;
    canvas.style.cssText = `all:initial;position:fixed;pointer-events:none;z-index:2147483646;mix-blend-mode:screen;left:${x}px;top:${y}px;width:${W}px;height:${H}px;filter:blur(${s * 0.6}px) saturate(1.7);opacity:.75;clip-path:path(evenodd,"M${-s} ${-s}H${W + s}V${H + s}H${-s}ZM${s} ${s}H${s + w}V${s + h}H${s}Z")`;
    if (now - drawn < 80 || m.readyState < 2) return; drawn = now;
    const g = canvas.getContext('2d'); g.globalAlpha = 0.25; try { g.drawImage(m, 0, 0, 32, 18); } catch {}
  };
  const light = () => { cancelAnimationFrame(raf); if (o.ambient) raf = requestAnimationFrame(glow); else { canvas?.remove(); canvas = null; } };

  const tracks = (m) => [...(m?.textTracks || [])].filter((t) => /^(subtitles|captions)$/.test(t.kind));
  // Quality has no common switch. These are the players that publish one.
  const quality = () => {
    try { const p = typeof window.jwplayer === 'function' && window.jwplayer(), l = p?.getQualityLevels?.(); if (l?.length > 1) return { list: l.map((x) => x.label), at: p.getCurrentQuality(), set: (i) => p.setCurrentQuality(i) }; } catch {}
    try { const p = Object.values(window.videojs?.getPlayers?.() || {}).find((x) => x?.qualityLevels), q = p && Array.from(p.qualityLevels()); if (q?.length > 1) { const on = q.filter((x) => x.enabled); return { list: ['Auto', ...q.map((x) => `${x.height || Math.round(x.bitrate / 1000)}${x.height ? 'p' : ' kbps'}`)], at: on.length === 1 ? q.indexOf(on[0]) + 1 : 0, set: (i) => q.forEach((x, n) => { x.enabled = !i || n === i - 1; }) }; } } catch {}
    try { const h = window.hls; if (h?.levels?.length > 1) return { list: ['Auto', ...h.levels.map((x) => `${x.height}p`)], at: h.autoLevelEnabled ? 0 : h.currentLevel + 1, set: (i) => { h.currentLevel = i - 1; } }; } catch {}
    return null;
  };

  const fit = () => { const was = main, m = find(); if (!m) return; if (m !== was) { if (rate) m.playbackRate = rate; if (loop) m.loop = true; } sound(); };
  document.addEventListener('playing', fit, true); document.addEventListener('loadeddata', () => { if (rate && main) main.playbackRate = rate; }, true);
  setInterval(() => {
    fit();
    if (sleepAt && Date.now() > sleepAt - 8000) { const m = main; if (m && Date.now() < sleepAt) { fadeFrom ??= m.volume; m.volume = Math.max(0, fadeFrom * (sleepAt - Date.now()) / 8000); } else { sleepAt = 0; if (m) { m.pause(); if (fadeFrom != null) m.volume = fadeFrom; } fadeFrom = null; } }
  }, 1000);

  const api = {
    set(n) { o = n; fit(); light(); },
    state() {
      const m = find(); if (!m) return null;
      const t = tracks(m), q = quality();
      return { score: score(m), video: m.tagName === 'VIDEO', rate: m.playbackRate, boost, loop: m.loop, sleep: sleepAt ? Math.ceil((sleepAt - Date.now()) / 60000) : 0, sound: wired.has(m) || mayRoute(m), subs: t.map((x) => x.label || x.language || 'Subtitles'), sub: t.findIndex((x) => x.mode === 'showing'), quality: q && { list: q.list, at: q.at } };
    },
    cmd(name, v) {
      const m = find(); if (!m) return null;
      if (name === 'rate') { rate = v; m.playbackRate = v; }
      if (name === 'boost') { boost = v; sound(); }
      if (name === 'loop') { loop = !m.loop; m.loop = loop; }
      if (name === 'pip') return (document.pictureInPictureElement ? document.exitPictureInPicture() : m.requestPictureInPicture()).then(() => null, () => null);
      if (name === 'sleep') { if (fadeFrom != null) { m.volume = fadeFrom; fadeFrom = null; } sleepAt = v ? Date.now() + v * 60000 : 0; }
      if (name === 'subs') tracks(m).forEach((t, i) => { t.mode = i === v ? 'showing' : 'disabled'; });
      if (name === 'quality') quality()?.set(v);
      return api.state();
    },
  };
  Object.defineProperty(window, KEY, { value: api, enumerable: false });
  api.set(opts);
}
const script = (opts) => `(${inject})(${JSON.stringify(opts)})`;
const OFF = { stable: false, voice: false, ambient: false };

// Every frame of a page, and the one that holds the player the user means.
const frames = (wc) => wc.mainFrame.framesInSubtree.filter((f) => /^https?:/.test(f.url));
const run = (f, code) => f.executeJavaScript(code, true).catch(() => null);
const apply = (wc, prefs) => Promise.all(frames(wc).map((f) => run(f, `${script({ ...OFF, ...prefs })};0`)));
async function command(wc, name, value) {
  const found = (await Promise.all(frames(wc).map(async (f) => ({ f, s: await run(f, 'window.__vtp?.state()') })))).filter((x) => x.s).sort((a, b) => b.s.score - a.s.score)[0];
  if (!found) return null;
  return name === 'state' ? found.s : (await run(found.f, `window.__vtp.cmd(${JSON.stringify(name)},${JSON.stringify(value ?? null)})`)) || found.s;
}
module.exports = { apply, command, OFF };
