// Opening animation: matter falls into the vortex, the logo lands, and the view
// flies through it into the browser, which has been loading behind it all along.
import { play, ready } from '/sound.js';
import { applyLook } from '/icons.js';
const q = new URLSearchParams(location.search);
applyLook({ accent: q.get('accent'), accentColor: q.get('color'), accentB: q.get('second'), inkColor: q.get('ink') });
const css = getComputedStyle(document.documentElement), A = css.getPropertyValue('--pa').trim(), B = css.getPropertyValue('--pb').trim(), INK = css.getPropertyValue('--di').trim();
document.querySelector('h1').append(...[...'VORTAX'].map((l, i) => { const s = document.createElement('span'); s.textContent = l; s.style.setProperty('--i', i); return s; }));
const c = document.getElementById('c'), g = c.getContext('2d'), HIT = 1.15, GO = 2.35, END = 3;
let w, h, R; const size = () => { const d = Math.min(devicePixelRatio, 1.5); w = innerWidth; h = innerHeight; R = Math.hypot(w, h) / 2; c.width = w * d; c.height = h * d; g.setTransform(d, 0, 0, d, 0, 0); g.fillStyle = INK; g.fillRect(0, 0, w, h); };
size(); addEventListener('resize', size);
const rgb = (hex, a) => `rgba(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join()},${a})`;
const dust = Array.from({ length: 760 }, (_, i) => ({ a: (i % 4) * Math.PI / 2 + Math.random() * 0.8, r: 0.35 + Math.random() * 0.95, late: Math.random() * 0.28, s: 0.7 + Math.random() * 2, col: Math.random() < 0.62 ? A : Math.random() < 0.7 ? B : '#ffffff', v: 0.25 + Math.random() ** 2 * 1.5, px: null, py: null }));
const finish = () => { document.title = 'done'; };
let t0 = 0, hit = false, gone = false;
function frame(now) {
  t0 ||= now; const t = (now - t0) / 1000, cx = w / 2, cy = h / 2;
  if (t >= END) { finish(); return; }
  requestAnimationFrame(frame);
  const leave = Math.max(0, (t - GO) / (END - GO));
  g.globalCompositeOperation = 'source-over'; g.fillStyle = INK; g.globalAlpha = leave ? 1 : t < HIT ? 0.2 : 0.3; g.fillRect(0, 0, w, h); // short memory leaves trails
  g.globalAlpha = 1; g.globalCompositeOperation = 'lighter';
  const fall = Math.min(1, t / HIT), after = Math.max(0, t - HIT);
  const core = t < HIT ? fall ** 3 * 0.32 : 0.32 * Math.exp(-after * 2.4) + 0.12;
  const glow = g.createRadialGradient(cx, cy, 0, cx, cy, R * (core + 0.05)); glow.addColorStop(0, rgb(t < HIT ? B : A, 0.16 + 0.3 * core)); glow.addColorStop(1, rgb(A, 0)); g.fillStyle = glow; g.fillRect(0, 0, w, h);
  g.lineCap = 'round';
  for (const p of dust) {
    let r, a;
    if (t < HIT) { const k = Math.min(1, Math.max(0, (t - p.late) / (HIT - p.late))); r = p.r * R * (1 - k ** 2.6); a = p.a + 7.5 * k ** 2.2 + 0.5 * t; }
    else { const e = 1 - Math.exp(-after * 2.6 * p.v); r = p.r * R * 1.15 * e * (1 + leave * 2.5); a = p.a + 8 + 1.1 * e + after * 0.16; }
    const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r * 0.72;
    if (p.px != null) { g.globalAlpha = t < HIT ? 0.25 + 0.65 * fall : Math.max(0, 0.85 * Math.exp(-after * 0.9) - leave * 0.4); g.strokeStyle = p.col; g.lineWidth = p.s; g.beginPath(); g.moveTo(p.px, p.py); g.lineTo(x, y); g.stroke(); }
    p.px = x; p.py = y;
  }
  if (t >= HIT) {
    if (!hit) { hit = true; document.body.classList.add('hit'); }
    for (const [delay, col, thick] of [[0, '#ffffff', 5], [0.07, B, 12], [0.16, A, 24]]) { const k = (after - delay) / 0.85; if (k <= 0 || k >= 1) continue; const e = 1 - (1 - k) ** 3; g.globalAlpha = (1 - k) ** 2 * 0.8; g.strokeStyle = col; g.lineWidth = thick * (1 - k) + 0.5; g.beginPath(); g.ellipse(cx, cy, e * R * 1.05, e * R * 0.76, 0, 0, 7); g.stroke(); }
    if (after < 0.22) { g.globalAlpha = (1 - after / 0.22) * 0.55; g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h); }
  }
  g.globalAlpha = 1;
  if (leave) { // open a hole onto the browser behind
    if (!gone) { gone = true; document.body.classList.add('go'); }
    g.globalCompositeOperation = 'destination-out'; const e = leave ** 1.7 * 1.5 * R, hole = g.createRadialGradient(cx, cy, e * 0.55, cx, cy, e + 1); hole.addColorStop(0, '#000'); hole.addColorStop(1, 'transparent'); g.fillStyle = hole; g.fillRect(0, 0, w, h);
  }
}
addEventListener('pointerdown', finish); addEventListener('keydown', finish);
const s = { sounds: q.get('sounds') === '1', soundVolume: +q.get('volume'), soundPack: 'aurora', keyStyle: 'creamy', ownSounds: JSON.parse(q.get('own') || '{}') };
Promise.race([Promise.all([document.getElementById('logo').decode(), s.sounds ? ready('intro', s) : 0]), new Promise((r) => setTimeout(r, 900))]).catch(() => {}).then(() => { play('intro', s); requestAnimationFrame(frame); });
