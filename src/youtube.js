// YouTube tools. `inject` is turned into text and run inside youtube.com pages.
function inject(opts) {
  const KEY = '__vtx';
  if (window[KEY]) { window[KEY].set(opts); return; }
  let o = opts, rate = 1, gain = null, ctx = null, segs = [], segId = '', loop = false, raf = 0;
  const video = () => document.querySelector('#movie_player video, #shorts-player video, video.html5-main-video');
  const player = () => document.querySelector('#movie_player');
  const el = (tag, css, text) => { const e = document.createElement(tag); e.style.cssText = css; if (text) e.textContent = text; return e; };
  const toast = (text, undo) => {
    const p = player(); if (!p) return;
    p.querySelector('.vtx-toast')?.remove();
    const t = el('div', 'position:absolute;right:16px;bottom:76px;z-index:70;background:#0d0b17e6;color:#eceaf6;border:1px solid #8b7bff66;border-radius:10px;padding:9px 14px;font:500 14px Bahnschrift,sans-serif;display:flex;gap:12px;align-items:center', text);
    t.className = 'vtx-toast';
    if (undo) { const b = el('button', 'all:unset;cursor:pointer;color:#5fd6ea;font-weight:600', 'Undo'); b.onclick = () => { undo(); t.remove(); }; t.append(b); }
    p.append(t); setTimeout(() => t.remove(), 4000);
  };

  // Safety net behind the network rules: if an ad still starts, jump past it.
  const skipAd = () => {
    const p = player(), v = video();
    if (!p || !v) return;
    if (p.classList.contains('ad-showing') || p.classList.contains('ad-interrupting')) {
      document.querySelector('.ytp-ad-skip-button, .ytp-ad-skip-button-modern, .ytp-skip-ad-button')?.click();
      if (isFinite(v.duration) && v.duration > 0 && v.currentTime < v.duration - 0.2) { v.muted = true; v.currentTime = v.duration; p.dataset.vtxMuted = '1'; }
    } else if (p.dataset.vtxMuted) { v.muted = false; delete p.dataset.vtxMuted; }
  };

  const style = document.createElement('style');
  const css = () => {
    const hide = [
      'ytd-ad-slot-renderer,ytd-in-feed-ad-layout-renderer,#masthead-ad,#player-ads,ytd-promoted-sparkles-web-renderer,ytd-enforcement-message-view-model,ytd-mealbar-promo-renderer,yt-mealbar-promo-renderer,ytd-guide-entry-renderer:has(a[href="/premium"])',
      o.shorts && 'ytd-reel-shelf-renderer,ytd-rich-shelf-renderer[is-shorts],a[title="Shorts"],ytd-mini-guide-entry-renderer[aria-label="Shorts"],ytd-guide-entry-renderer:has(a[title="Shorts"]),grid-shelf-view-model:has(ytm-shorts-lockup-view-model),yt-chip-cloud-chip-renderer:has([title="Shorts"])',
      o.focus && 'ytd-watch-flexy #related,ytd-watch-flexy #comments,ytd-watch-flexy ytd-merch-shelf-renderer',
      o.endCards && '#movie_player .ytp-ce-element,#movie_player .iv-branding,#movie_player .ytp-cards-teaser,#movie_player .ytp-fullscreen-grid',
      o.ambient && '#cinematics',
    ].filter(Boolean).join(',');
    style.textContent = `${hide}{display:none!important}
      #vtx-glow{position:absolute;pointer-events:none;z-index:-1}#movie_player>#vtx-glow{z-index:0}
      ${o.ambient ? 'ytd-page-manager{overflow-x:clip}html[dark] ytd-watch-metadata #title,html[dark] ytd-watch-metadata #owner{text-shadow:0 0 6px #000b,0 1px 2px #000b}' : ''}
      ${o.ambient ? 'ytd-watch-flexy #below,ytd-watch-flexy #secondary{position:relative;z-index:1}' : ''}
      #movie_player.vtx-audio video{opacity:0}#movie_player.vtx-audio .html5-video-container{background:var(--vtx-art) center/contain no-repeat;width:100%;height:100%}
      video.vtx-tuned{filter:var(--vtx-filter)}`;
  };
  const dark = () => { const h = document.documentElement; if (o.dark && !h.hasAttribute('dark')) { h.setAttribute('dark', ''); h.dataset.vtxDark = '1'; } else if (!o.dark && h.dataset.vtxDark) { h.removeAttribute('dark'); delete h.dataset.vtxDark; } };
  (document.head || document.documentElement).append(style); css(); dark();

  // Light around the player, drawn from a tiny copy of the picture. In theatre
  // and full screen it fills the black bars instead.
  // On automatic, each picture is measured: dark scenes glow more, bright ones
  // less, dull colours are lifted, cuts switch at once, and black bars baked
  // into the video are left out.
  let measured = 0, armed = null, dirty = false, beat = 0, level = null;
  const probe = document.createElement('canvas').getContext('2d', { willReadFrequently: true }); probe.canvas.width = 32; probe.canvas.height = 18;
  const auto = { power: 0.7, colour: 1.7, last: null, crop: [0, 0] };
  const measure = () => {
    const d = probe.getImageData(0, 0, 32, 18).data, rows = new Array(18).fill(0), cols = new Array(32).fill(0);
    let lum = 0, sat = 0, lit = 0, diff = 0;
    for (let i = 0; i < 576; i++) {
      const r = d[i * 4], g = d[i * 4 + 1], b = d[i * 4 + 2], hi = Math.max(r, g, b), y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      lum += y; if (hi > 24) { sat += (hi - Math.min(r, g, b)) / hi; lit++; }
      const row = (i / 32) | 0, col = i % 32; if (hi > rows[row]) rows[row] = hi; if (hi > cols[col]) cols[col] = hi;
      if (auto.last) diff += Math.abs(y - auto.last[i]);
    }
    auto.last = Float32Array.from({ length: 576 }, (_, i) => 0.2126 * d[i * 4] + 0.7152 * d[i * 4 + 1] + 0.0722 * d[i * 4 + 2]);
    const bar = (a) => { let n = 0; while (n < a.length / 3 && a[n] < 18 && a[a.length - 1 - n] < 18) n++; return n && n < a.length / 3 ? n + 1 : 0; };
    auto.crop = [bar(cols), bar(rows)];
    lum /= 576 * 255; sat = lit ? sat / lit : 0;
    const hour = new Date().getHours(), night = hour >= 22 || hour < 6 ? 0.85 : 1;
    const ease = diff / 576 > 28 ? 1 : 0.2; // a cut switches at once
    auto.power += ((0.5 + 0.45 * (1 - lum)) * night - auto.power) * ease;
    auto.colour += ((sat < 0.06 ? 1 : 2.6 - 1.2 * Math.min(1, sat)) - auto.colour) * ease; // grey films stay grey
  };
  const dress = (c, inside) => {
    const s = o.glowAuto ? Math.round(Math.min(320, Math.max(60, (video()?.clientWidth || 800) * 0.2)) / 10) * 10 : o.glowSize, soft = o.glowAuto ? 80 : o.glowBlur;
    const power = (o.glowAuto ? auto.power : o.glowPower / 100) * (o.glowPulse ? 0.55 + 0.65 * beat : 1);
    c.style.inset = inside ? '-6%' : `${-s}px`; c.style.width = c.style.height = inside ? '112%' : `calc(100% + ${2 * s}px)`;
    c.style.opacity = Math.min(1, power).toFixed(3);
    c.style.filter = `blur(${Math.round(s * (0.05 + soft / 160)) + 4}px) saturate(${o.glowAuto ? auto.colour.toFixed(2) : o.glowColour / 100})${o.glowShift ? ` hue-rotate(${o.glowShift}deg)` : ''}`;
  };
  // Bass of the sound, eased so the light swells and never flickers.
  const listen = () => {
    if (!level || ctx.state !== 'running') { beat += (0.7 - beat) * 0.05; return; }
    level.getByteFrequencyData(level.vtx); const now = (level.vtx[1] + level.vtx[2] + level.vtx[3]) / 765;
    beat += (now - beat) * (now > beat ? 0.25 : 0.06);
  };
  const glow = (now) => {
    raf = requestAnimationFrame(glow);
    if (document.hidden) return;
    const v = video(), full = document.fullscreenElement;
    let c = document.getElementById('vtx-glow');
    const host = full ? player() : document.querySelector('ytd-watch-flexy[theater]:not([hidden]) #full-bleed-container, ytd-watch-flexy:not([theater]):not([hidden]) #player-container-inner, ytd-watch-flexy:not([theater]):not([hidden]) #player-container');
    if (!host || !v || location.pathname !== '/watch') { c?.remove(); return; }
    // Drawn once for each picture the video shows, so the light never lags behind it.
    if (armed !== v) { armed = v; const next = () => { dirty = true; if (armed === v) v.requestVideoFrameCallback(next); }; next(); }
    const fresh = !c || c.parentElement !== host;
    if (fresh) { c?.remove(); c = document.createElement('canvas'); c.id = 'vtx-glow'; c.width = 64; c.height = 36; if (!full) { host.style.position = 'relative'; host.style.zIndex = '0'; } host.prepend(c); }
    if (o.glowPulse) listen(); else if (!dirty && !fresh) return;
    try {
      if (o.glowAuto && (fresh || now - measured > 200)) { measured = now; probe.drawImage(v, 0, 0, 32, 18); measure(); }
      dress(c, !!full); if (!dirty && !fresh) return;
      const [x, y] = o.glowAuto ? auto.crop : [0, 0], w = v.videoWidth / 32, h = v.videoHeight / 18, g = c.getContext('2d');
      g.imageSmoothingQuality = 'medium'; g.globalAlpha = fresh ? 1 : { smooth: 0.2, dreamy: 0.04 }[o.glowSync] || 1;
      g.drawImage(v, x * w, y * h, v.videoWidth - 2 * x * w, v.videoHeight - 2 * y * h, 0, 0, 64, 36); dirty = false;
    } catch {}
  };
  const light = () => { cancelAnimationFrame(raf); dirty = true; if (o.ambient) raf = requestAnimationFrame(glow); else { armed = null; document.getElementById('vtx-glow')?.remove(); } };
  light();

  // Sound: equaliser, loudness levelling and boost. The audio graph is only
  // built once one of them is used, and only while the page may play sound.
  const EQ = { off: [0, 0, 0], bass: [8, 0, 0], voice: [-4, 5, 2], music: [4, -1, 4], night: [-3, 2, 0] };
  let boost = 1, nodes = null;
  const wired = new WeakSet();
  const tune = () => {
    const m = video();
    if (!m || (!nodes && boost === 1 && o.eq === 'off' && !o.stable && !o.voice && !(o.ambient && o.glowPulse))) return;
    if (!ctx) {
      ctx = new AudioContext(); gain = ctx.createGain();
      const f = (type, frequency) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = frequency; return b; };
      nodes = [f('lowshelf', 160), f('peaking', 1800), f('highshelf', 6000), ctx.createDynamicsCompressor()];
      nodes[0].connect(nodes[1]).connect(nodes[2]).connect(nodes[3]).connect(gain).connect(ctx.destination);
      level = ctx.createAnalyser(); level.fftSize = 512; level.vtx = new Uint8Array(level.frequencyBinCount); nodes[2].connect(level);
    }
    const go = () => {
      if (ctx.state !== 'running') return;
      if (!wired.has(m)) { wired.add(m); ctx.createMediaElementSource(m).connect(nodes[0]); }
      (EQ[o.eq] || EQ.off).forEach((g, i) => { nodes[i].gain.value = g + (o.voice ? [-4, 6, 1][i] : 0); });
      const night = o.eq === 'night', c = nodes[3];
      c.threshold.value = night ? -42 : o.stable ? -32 : 0; c.ratio.value = night ? 9 : o.stable ? 6 : 1; c.knee.value = night || o.stable ? 24 : 0; c.release.value = 0.3;
      gain.gain.value = boost;
    };
    if (ctx.state === 'running') go(); else ctx.resume().then(go);
  };

  let fadeFrom = null, audioOnly = false, pic = null, ab = [], sleepAt = 0, awayPip = false;
  // The best quality on offer up to the chosen one. Ones YouTube sells separately are not playable and are passed over.
  const ORDER = ['highres', 'hd2880', 'hd2160', 'hd1440', 'hd1080', 'hd720', 'large', 'medium', 'small', 'tiny'];
  const quality = () => {
    const p = player(), want = audioOnly ? 'tiny' : o.quality; if (want === 'auto') return true;
    if (!p?.setPlaybackQualityRange || p.classList.contains('ad-showing')) return false;
    try {
      const data = p.getAvailableQualityData?.() || [], has = (data.length ? data.filter((x) => x.isPlayable !== false).map((x) => x.quality) : p.getAvailableQualityLevels?.() || []).filter((x) => ORDER.includes(x)).sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b));
      const q = has.find((x) => ORDER.indexOf(x) >= ORDER.indexOf(want)) || has.at(-1); if (q) { p.setPlaybackQualityRange(q, q); return true; }
    } catch {}
    return false;
  };
  const look = () => {
    const p = player(), m = video(); if (!p || !m) return;
    p.classList.toggle('vtx-audio', audioOnly);
    const id = new URLSearchParams(location.search).get('v');
    if (audioOnly && /^[\w-]{11}$/.test(id || '')) p.style.setProperty('--vtx-art', `url(https://i.ytimg.com/vi/${id}/hqdefault.jpg)`);
    m.classList.toggle('vtx-tuned', !!pic);
    if (pic) m.style.setProperty('--vtx-filter', `brightness(${pic.brightness}%) contrast(${pic.contrast}%) saturate(${pic.saturate}%)`);
  };
  // Subtitles: the list comes with the video, the switch is the player's own.
  const subList = () => { try { return (player().getPlayerResponse().captions?.playerCaptionsTracklistRenderer.captionTracks || []).map((t) => ({ code: t.languageCode, kind: t.kind || '', name: t.name?.simpleText || t.name?.runs?.map((r) => r.text).join('') || t.languageCode })); } catch { return []; } };
  const subNow = () => { try { const p = player(), t = p.getOption('captions', 'track'); return document.querySelector('.ytp-subtitles-button')?.getAttribute('aria-pressed') === 'true' && t?.languageCode ? `${t.languageCode}|${t.kind || ''}` : ''; } catch { return ''; } };
  const subSet = (v) => {
    const p = player(), b = document.querySelector('.ytp-subtitles-button'), on = b?.getAttribute('aria-pressed') === 'true'; if (!p || !b) return;
    if (!v) { if (on) b.click(); return; }
    if (!on) b.click(); // also loads the subtitles part of the player
    const [languageCode, kind] = v.split('|'); setTimeout(() => { try { p.setOption('captions', 'track', { languageCode, ...(kind && { kind }) }); } catch {} }, on ? 0 : 400);
  };
  const theater = () => { const f = document.querySelector('ytd-watch-flexy:not([hidden])'); if (o.theater && f && !f.hasAttribute('theater') && !f.dataset.vtx) { f.dataset.vtx = '1'; document.querySelector('.ytp-size-button')?.click(); } };
  const dislikes = (n) => { const t = document.querySelector('dislike-button-view-model button'); if (t && n != null) { t.style.width = 'auto'; let s = t.querySelector('.vtx-d'); if (!s) { s = el('span', 'margin:0 10px 0 4px'); s.className = 'vtx-d'; t.append(s); } s.textContent = Intl.NumberFormat('en', { notation: 'compact' }).format(n); } };

  const onTime = (e) => {
    const v = e.target;
    if (v !== video()) return;
    skipAd();
    if (ab.length === 2 && (v.currentTime >= ab[1] || v.currentTime < ab[0] - 0.5)) v.currentTime = ab[0];
    if (!o.sponsor || player()?.classList.contains('ad-showing')) return;
    for (const s of segs) if (!s.done && v.currentTime >= s.from && v.currentTime < s.to - 0.3) {
      s.done = true; const back = v.currentTime; v.currentTime = s.to;
      toast(`Skipped ${s.name}`, () => { v.currentTime = back; });
      break;
    }
  };
  document.addEventListener('timeupdate', onTime, true);
  document.addEventListener('loadeddata', (e) => { if (e.target === video()) { if (rate !== 1) e.target.playbackRate = rate; e.target.loop = loop; ab = []; look(); tune(); theater(); } }, true);
  document.addEventListener('playing', skipAd, true);
  document.addEventListener('playing', tune, true);
  // The first video can start before this script does, and its quality list comes later still: try until it takes, once per video,
  // so a quality chosen by hand in the player stays.
  let picked = '';
  const settle = () => { const id = new URLSearchParams(location.search).get('v') || location.pathname, m = video(); if (picked === id || !m || m.readyState < 2 || m.paused) return; tune(); if (quality()) picked = id; };
  setInterval(() => {
    skipAd(); dark(); settle();
    if (sleepAt && Date.now() > sleepAt - 8000) { const m = video(); if (m && Date.now() < sleepAt) { fadeFrom ??= m.volume; m.volume = Math.max(0, fadeFrom * (sleepAt - Date.now()) / 8000); } else { sleepAt = 0; if (m) { m.pause(); if (fadeFrom != null) m.volume = fadeFrom; } fadeFrom = null; } }
    if (o.stillWatching) { const b = document.querySelector('yt-confirm-dialog-renderer #confirm-button button, ytmusic-you-there-renderer button'); if (b && b.offsetParent && video()?.paused) b.click(); }
  }, 1000);

  window[KEY] = {
    set(n) { const q = o.quality; o = n; css(); dark(); if (n.quality !== q) { if (n.quality === 'auto') try { player().setPlaybackQualityRange('auto', 'auto'); } catch {} quality(); } light(); tune(); theater(); },
    away() { const m = video(); if (m && !m.paused && !document.pictureInPictureElement) m.requestPictureInPicture().then(() => { awayPip = true; }).catch(() => {}); },
    home() { if (awayPip && document.pictureInPictureElement) document.exitPictureInPicture(); awayPip = false; },
    segments(id, list) { if (new URLSearchParams(location.search).get('v') === id) { if (segId !== id) segId = id; segs = list; } },
    dislikes,
    cmd(name, v) {
      const m = video();
      if (!m) return null;
      if (name === 'rate') { rate = v; m.playbackRate = v; }
      if (name === 'loop') { loop = !loop; m.loop = loop; toast(loop ? 'Loop on' : 'Loop off'); }
      if (name === 'pip') return document.pictureInPictureElement ? document.exitPictureInPicture().then(() => null) : m.requestPictureInPicture().then(() => null);
      if (name === 'boost') { boost = v; tune(); }
      if (name === 'audio') { audioOnly = !audioOnly; look(); quality(); if (!audioOnly && o.quality === 'auto') try { player().setPlaybackQualityRange('auto', 'auto'); } catch {} toast(audioOnly ? 'Audio only: picture off, less data' : 'Picture on'); }
      if (name === 'ab') { ab = ab.length === 2 ? [] : [...ab, m.currentTime].sort((x, y) => x - y); toast(['Repeat cleared', 'Start set. Press again at the end', 'Repeating this part'][ab.length]); }
      if (name === 'sleep') { if (fadeFrom != null) { m.volume = fadeFrom; fadeFrom = null; } sleepAt = v ? Date.now() + v * 60000 : 0; }
      if (name === 'picture') { pic = v; look(); }
      if (name === 'subs') { subSet(v); return null; }
      if (name === 'frame') { const c = document.createElement('canvas'); c.width = m.videoWidth; c.height = m.videoHeight; c.getContext('2d').drawImage(m, 0, 0); return c.toDataURL('image/png'); }
      return { rate: m.playbackRate, boost, loop, audio: audioOnly, ab: ab.length, sleep: sleepAt ? Math.ceil((sleepAt - Date.now()) / 60000) : 0, picture: pic, subs: subList(), sub: subNow(), playing: m.videoHeight };
    },
  };
  Object.defineProperty(window, KEY, { enumerable: false });
}

const LABELS = { sponsor: 'sponsor', selfpromo: 'self promotion', interaction: 'like reminder', intro: 'intro', outro: 'end cards', music_offtopic: 'non-music part' };

// Only the first 4 characters of the video's hash leave the browser, so
// SponsorBlock never learns which video is playing.
async function sponsorSegments(fetchText, id) {
  const hash = require('node:crypto').createHash('sha256').update(id).digest('hex').slice(0, 4);
  const cats = encodeURIComponent(JSON.stringify(Object.keys(LABELS)));
  const all = JSON.parse(await fetchText(`https://sponsor.ajay.app/api/skipSegments/${hash}?categories=${cats}`));
  return (all.find((v) => v.videoID === id)?.segments || []).filter((s) => s.actionType === 'skip').map((s) => ({ from: s.segment[0], to: s.segment[1], name: LABELS[s.category] }));
}

const isYouTube = (url) => /^https:\/\/(www|m|music)\.youtube\.com\//.test(url);
const videoId = (url) => (isYouTube(url) ? new URL(url).searchParams.get('v') : null);
const script = (opts) => `(${inject})(${JSON.stringify(opts)})`;

module.exports = { script, sponsorSegments, isYouTube, videoId };
