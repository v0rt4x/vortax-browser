// Interface sounds. Each one is modelled (struck glass, wood and key caps, soft
// synth, a small room), rendered once into memory, then replayed instantly.
const RATE = 48000;
const seeded = (n) => { let s = n * 2654435761 >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; };

// Drawing board for one sound: `out` is dry, `room` adds reverb.
function studio(c, rand) {
  const out = c.createGain(), room = c.createGain(), mix = c.createGain(); out.connect(mix);
  const len = Math.floor(RATE * 1.1), ir = c.createBuffer(2, len, RATE);
  for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); let low = 0; for (let i = 480; i < len; i++) { const t = i / len; low += (rand() * 2 - 1 - low) * (0.55 * (1 - t) ** 2 + 0.05); d[i] = low * Math.exp(-5.5 * t); } }
  const verb = c.createConvolver(), low = c.createBiquadFilter(); verb.buffer = ir; low.type = 'highpass'; low.frequency.value = 240; room.connect(low).connect(verb).connect(mix);
  const hiss = c.createBuffer(2, RATE * 2, RATE); for (let ch = 0; ch < 2; ch++) { const d = hiss.getChannelData(ch); for (let i = 0; i < d.length; i++) d[i] = rand() * 2 - 1; }
  const send = (node, wet, pan) => { const p = c.createStereoPanner(); p.pan.value = pan; node.connect(p); p.connect(out); if (wet) { const w = c.createGain(); w.gain.value = wet; p.connect(w).connect(room); } };
  const decay = (at, vol, len, attack) => { const g = c.createGain(); g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(vol, at + attack); g.gain.setTargetAtTime(0, at + attack, len / 4.5); return g; };
  return {
    c, mix, rand,
    // Struck glass or mallet: the overtones die faster than the body.
    bell(f, { at = 0, vol = 0.3, len = 0.6, ratio = 3.5, bite = 0.9, wet = 0.5, pan = 0, attack = 0.002, from = f } = {}) {
      for (const [side, cents] of [[-1, -4], [1, 4]]) {
        const car = c.createOscillator(), mod = c.createOscillator(), depth = c.createGain(), g = decay(at, vol / 2, len, attack);
        car.detune.value = cents; car.frequency.setValueAtTime(from, at); car.frequency.exponentialRampToValueAtTime(f, at + 0.04); mod.frequency.value = f * ratio;
        depth.gain.setValueAtTime(f * bite, at); depth.gain.setTargetAtTime(0, at, len / 16);
        mod.connect(depth).connect(car.frequency); car.connect(g); send(g, wet, pan + side * 0.25);
        for (const o of [car, mod]) { o.start(at); o.stop(at + len * 2); }
      }
    },
    // A 3 ms strike ringing a set of resonances: [frequency, sharpness, level].
    strike(modes, { at = 0, vol = 1, wet = 0.08, pan = 0, hard = 0.003 } = {}) {
      const n = c.createBufferSource(), g = decay(at, vol, hard, 0.0004); n.buffer = hiss; n.connect(g);
      for (const [f, q, l] of modes) { const b = c.createBiquadFilter(), v = c.createGain(); b.type = 'bandpass'; b.frequency.value = f; b.Q.value = q; v.gain.value = l * Math.sqrt(q); g.connect(b).connect(v); send(v, wet, pan); }
      n.start(at, rand() * 1.5, 0.2);
    },
    thump(f, { at = 0, vol = 0.4, len = 0.07, wet = 0.05 } = {}) { const o = c.createOscillator(), g = decay(at, vol, len, 0.0015); o.frequency.setValueAtTime(f * 1.7, at); o.frequency.exponentialRampToValueAtTime(f, at + 0.015); o.connect(g); send(g, wet, 0); o.start(at); o.stop(at + len * 3); },
    breath(a, b, { at = 0, vol = 0.1, len = 0.3, q = 0.8, wet = 0.4, peak = 0.4, pan = [0, 0] } = {}) {
      const n = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), p = c.createStereoPanner(); n.buffer = hiss; f.type = 'bandpass'; f.Q.value = q;
      f.frequency.setValueAtTime(a, at); f.frequency.exponentialRampToValueAtTime(b, at + len);
      g.gain.setValueCurveAtTime(Float32Array.from({ length: 64 }, (_, i) => { const t = i / 63; return vol * Math.sin(Math.PI * (t < peak ? t / peak / 2 : 0.5 + (t - peak) / (1 - peak) / 2)) ** 2; }), at, len);
      p.pan.setValueAtTime(pan[0], at); p.pan.linearRampToValueAtTime(pan[1], at + len); n.connect(f).connect(g).connect(p); p.connect(out); const w = c.createGain(); w.gain.value = wet; p.connect(w).connect(room); n.start(at, rand() * 0.5, len);
    },
    // Warm filtered synth, for swells and the Pulse style.
    synth(f, { at = 0, vol = 0.12, len = 0.25, open = 2400, shut = 300, wet = 0.4, attack = 0.006, to = f, pan = 0 } = {}) {
      const lp = c.createBiquadFilter(), g = decay(at, vol, len, attack); lp.type = 'lowpass'; lp.Q.value = 2.5; lp.frequency.setValueAtTime(shut, at); lp.frequency.exponentialRampToValueAtTime(open, at + attack + 0.01); lp.frequency.setTargetAtTime(shut, at + attack + 0.01, len / 4);
      for (const cents of [-9, 0, 8]) { const o = c.createOscillator(); o.type = 'sawtooth'; o.detune.value = cents; o.frequency.setValueAtTime(f, at); o.frequency.exponentialRampToValueAtTime(to, at + len * 0.6); o.connect(lp); o.start(at); o.stop(at + attack + len * 2); }
      lp.connect(g); send(g, wet, pan);
    },
  };
}

const D = 293.66, E5 = 659.26, Fs = 739.99, A4 = 440, B4 = 493.88, D5 = 587.33, A5 = 880, B5 = 987.77, D6 = 1174.66, E6 = 1318.51;
const burn = (s) => { s.breath(140, 900, { len: 1.1, vol: 0.9, q: 0.5, peak: 0.25 }); s.breath(3200, 500, { at: 0.1, len: 1, vol: 0.3, pan: [-0.6, 0.6] }); s.thump(46, { vol: 0.7, len: 0.7 }); for (let i = 0; i < 14; i++) s.strike([[1800 + s.rand() * 3500, 5, 1]], { at: 0.12 + s.rand() * 0.75, vol: 0.12 + s.rand() * 0.3, pan: s.rand() * 1.4 - 0.7 }); };
const shield = (s) => { [D / 2, D * 0.75, D].forEach((f, i) => s.synth(f, { vol: 0.07, len: 1.1, attack: 0.3, open: 1300, pan: (i - 1) * 0.4 })); [D5, A5, D6].forEach((f, i) => s.bell(f, { at: 0.26 + i * 0.07, vol: 0.13, len: 1, bite: 0.4 })); };
const begin = (s) => { [D / 2, D * 0.75, D, Fs / 2, A4].forEach((f, i) => s.synth(f, { at: i * 0.05, vol: 0.05, len: 1.5, attack: 0.5, open: 1700, pan: (i - 2) * 0.3 })); s.breath(300, 4200, { len: 1.1, vol: 0.05, peak: 0.7, pan: [-0.7, 0.7] }); [D5, Fs, A5, E6].forEach((f, i) => s.bell(f, { at: 0.42 + i * 0.09, vol: 0.12, len: 1.3, bite: 0.35, pan: (i - 1.5) * 0.25 })); };

// Timed to the opening animation: a rising pull, the landing at 1.15 s, then the way through.
const intro = (s) => {
  s.breath(140, 5200, { len: 1.16, vol: 0.34, peak: 0.96, q: 0.7, pan: [-0.8, 0.5], wet: 0.5 }); s.breath(90, 1400, { len: 1.14, vol: 0.4, peak: 0.95, q: 0.6, pan: [0.7, -0.4] });
  for (const [f, p] of [[D / 4, 0], [D / 2, -0.4], [D * 0.75, 0.4]]) s.synth(f, { to: f * 2, vol: 0.07, len: 1.2, attack: 0.85, open: 2600, shut: 180, pan: p });
  for (let i = 0; i < 9; i++) s.bell([D5, Fs, A5, B5, D6][i % 5] * (i > 4 ? 2 : 1), { at: 0.25 + 0.85 * (i / 9) ** 0.6, vol: 0.02 + i * 0.006, len: 0.25, bite: 0.3, pan: Math.sin(i * 2.4) * 0.8 });
  const at = 1.15; s.thump(41, { at, vol: 1, len: 1 }); s.thump(82, { at, vol: 0.4, len: 0.3 }); s.strike([[220, 4, 1], [900, 3, 0.5], [3200, 2, 0.4]], { at, vol: 1, wet: 0.8, hard: 0.02 }); s.breath(6000, 500, { at, len: 1, vol: 0.2, peak: 0.03, pan: [0, 0] });
  [D / 2, D * 0.75, D, Fs, A5].forEach((f, i) => s.synth(f, { at: at + 0.01, vol: i < 3 ? 0.13 : 0.06, len: 1.7, attack: 0.03, open: 3800, shut: 420, wet: 0.7, pan: (i - 2) * 0.35 }));
  [D5, A5, D6, E6, Fs * 2, A5 * 2].forEach((f, i) => s.bell(f, { at: at + 0.12 + i * 0.05, vol: 0.13, len: 1.5, bite: 0.55, wet: 0.9, pan: (i - 2.5) * 0.28 }));
  s.breath(500, 7500, { at: 2.3, len: 0.7, vol: 0.13, peak: 0.6, pan: [-0.5, 0.5], wet: 0.7 }); s.bell(A5 * 2, { at: 2.75, vol: 0.05, len: 0.9, bite: 0.2, wet: 0.9 });
};

// Tunings share one scale, so sounds that overlap still agree.
const STYLES = {
  aurora: {
    open: (s) => { s.breath(700, 5200, { len: 0.2, vol: 0.06, pan: [-0.4, 0.4] }); s.bell(A4, { from: A4 * 0.94, vol: 0.2, len: 0.4, bite: 0.5 }); s.bell(E5, { at: 0.055, vol: 0.22, len: 0.6, bite: 0.6, pan: 0.15 }); s.bell(E6 * 2, { at: 0.06, vol: 0.02, len: 0.4, bite: 0.1 }); },
    close: (s) => { s.breath(3600, 500, { len: 0.17, vol: 0.05, peak: 0.2, pan: [0.3, -0.3] }); s.bell(E5, { vol: 0.16, len: 0.25, bite: 0.4, wet: 0.3 }); s.bell(A4, { at: 0.05, vol: 0.2, len: 0.4, bite: 0.3, wet: 0.35 }); },
    select: (s) => { s.strike([[1450, 9, 0.5], [2900, 8, 0.2]], { vol: 0.5, wet: 0.25 }); s.bell(B5, { vol: 0.07, len: 0.16, bite: 0.2 }); },
    on: (s) => { s.bell(D5, { vol: 0.18, len: 0.25 , bite: 0.5 }); s.bell(A5, { at: 0.07, vol: 0.2, len: 0.55, bite: 0.5 }); }, off: (s) => { s.bell(A5, { vol: 0.14, len: 0.2, bite: 0.4 }); s.bell(D5, { at: 0.07, vol: 0.18, len: 0.4, bite: 0.3 }); },
    done: (s) => [D5, Fs, A5, D6, E6].forEach((f, i) => s.bell(f, { at: i * 0.075, vol: 0.17 - i * 0.012, len: 0.9, bite: 0.5, wet: 0.7, pan: (i - 2) * 0.2 })),
    shield, burn, start: begin,
  },
  pulse: {
    open: (s) => { s.breath(400, 7000, { len: 0.19, vol: 0.12, peak: 0.75, pan: [-0.5, 0.5] }); s.synth(D, { to: D * 2, vol: 0.13, len: 0.2, open: 5200 }); s.synth(A5, { at: 0.1, vol: 0.07, len: 0.3, open: 6500, wet: 0.7 }); s.thump(74, { at: 0.1, vol: 0.45, len: 0.14 }); },
    close: (s) => { s.breath(6500, 300, { len: 0.2, vol: 0.12, peak: 0.12, pan: [0.5, -0.5] }); s.synth(D * 2, { to: D * 0.75, vol: 0.13, len: 0.22, open: 3600 }); s.thump(62, { at: 0.03, vol: 0.4, len: 0.16 }); },
    select: (s) => { s.synth(B5, { vol: 0.08, len: 0.06, open: 7000, wet: 0.3 }); s.strike([[3400, 6, 0.4]], { vol: 0.4 }); s.thump(120, { vol: 0.25, len: 0.05 }); },
    on: (s) => { s.synth(D5, { vol: 0.1, len: 0.09, open: 6000 }); s.synth(A5, { at: 0.07, vol: 0.1, len: 0.26, open: 7000, wet: 0.6 }); }, off: (s) => { s.synth(A5, { vol: 0.09, len: 0.08, open: 5000 }); s.synth(D5, { at: 0.07, vol: 0.1, len: 0.24, open: 2800 }); },
    done: (s) => { [D5, A5, D6].forEach((f, i) => s.synth(f, { at: i * 0.09, vol: 0.1, len: 0.3 + i * 0.12, open: 7000, wet: 0.7, pan: (i - 1) * 0.35 })); s.thump(73, { at: 0.18, vol: 0.4, len: 0.2 }); },
    shield, burn, start: (s) => { begin(s); s.thump(55, { at: 0.42, vol: 0.5, len: 0.5 }); },
  },
  wood: {
    open: (s) => { s.strike([[520, 16, 0.9], [1390, 14, 0.35], [2700, 9, 0.12]], { vol: 0.7, wet: 0.2 }); s.strike([[780, 18, 0.9], [2080, 14, 0.3]], { at: 0.06, vol: 0.75, wet: 0.25 }); },
    close: (s) => { s.strike([[780, 14, 0.8], [2080, 12, 0.2]], { vol: 0.55, wet: 0.15 }); s.strike([[470, 15, 1], [1240, 12, 0.3]], { at: 0.055, vol: 0.7, wet: 0.2 }); },
    select: (s) => s.strike([[740, 24, 1], [1950, 16, 0.12]], { vol: 0.5, wet: 0.12 }),
    on: (s) => { s.strike([[660, 18, 0.9], [1760, 12, 0.2]], { vol: 0.6 }); s.strike([[990, 22, 0.9], [2640, 12, 0.2]], { at: 0.07, vol: 0.7, wet: 0.25 }); }, off: (s) => { s.strike([[990, 18, 0.8]], { vol: 0.5 }); s.strike([[660, 18, 0.9], [1760, 12, 0.2]], { at: 0.07, vol: 0.6, wet: 0.2 }); },
    done: (s) => [587, 740, 880, 1175].forEach((f, i) => { s.strike([[f, 45, 1], [f * 2.7, 20, 0.2]], { at: i * 0.08, vol: 0.7, wet: 0.35 }); s.bell(f, { at: i * 0.08, vol: 0.06, len: 0.35, bite: 0.1 }); }),
    shield, burn, start: begin,
  },
};
const cap = (body, click, weight) => (size, gain = 1) => (s) => { // press, then the quieter release
  const p = (0.95 + s.rand() * 0.1) / size; s.strike(body.map(([f, q, l]) => [f * p, q, l]), { vol: 0.95 * gain, wet: 0.05, pan: s.rand() * 0.3 - 0.15 }); if (click) s.strike(click.map(([f, q, l]) => [f * p, q, l]), { vol: 0.5 * gain, hard: 0.0012 }); s.thump(weight * p, { vol: 0.32 * gain * size, len: 0.045 * size });
  s.strike(body.map(([f, q, l]) => [f * p * 1.35, q, l * 0.8]), { at: 0.062 + s.rand() * 0.012, vol: 0.28 * gain });
};
const KEYBOARDS = {
  creamy: cap([[430, 5, 1], [860, 5, 0.5], [1700, 4, 0.16]], null, 135),
  clicky: cap([[620, 5, 0.6], [2300, 6, 0.5]], [[4300, 5, 1], [6800, 4, 0.5]], 160),
  glass: (size) => (s) => { const f = [D6, E6, 1480, 1760][Math.floor(s.rand() * 4)] / size; s.strike([[f, 26, 0.7], [f * 2.76, 20, 0.2]], { vol: 0.6, wet: 0.3 }); s.bell(f, { vol: 0.05, len: 0.12, bite: 0.2 }); },
  soft: cap([[300, 3, 1], [650, 3, 0.35]], null, 105),
};
const KEY = { key: 1, back: 0.88, space: 1.45, enter: 1.3 };
const LEVEL = { key: 0.34, back: 0.32, space: 0.4, enter: 0.42, select: 0.3, open: 0.5, close: 0.44, on: 0.4, off: 0.38, done: 0.5, shield: 0.42, burn: 0.6, start: 0.42, intro: 0.72 };
export const styles = { aurora: 'Aurora', pulse: 'Pulse', wood: 'Wood' };
export const keyboards = { creamy: 'Creamy', clicky: 'Clicky', glass: 'Glass', soft: 'Quiet' };
export const names = Object.keys(LEVEL);
export const EVENTS = { key: 'Typing', space: 'Space bar', enter: 'Enter key', back: 'Backspace', open: 'New tab', close: 'Close a tab', select: 'Switch tab', on: 'Switch turned on', off: 'Switch turned off', done: 'Download finished', shield: 'Hidden connection ready', burn: 'Everything erased', start: 'VORTAX opens, without the animation', intro: 'Opening animation' };

// A sound the person chose for this event. Their key sound also serves the space bar, Enter and Backspace.
const ownOf = (name, s) => (s.ownSounds?.[name] ? name : name in KEY && s.ownSounds?.key ? 'key' : '');
export async function own(name, s, as = name) {
  const r = await fetch(`/sounds/${name}?${s.ownSounds[name].at}`); if (!r.ok) throw new Error('missing');
  const all = await new OfflineAudioContext(2, 1, RATE).decodeAudioData(await r.arrayBuffer()), chans = Array.from({ length: Math.min(2, all.numberOfChannels) }, (_, i) => all.getChannelData(i));
  let top = 0; for (const d of chans) for (let i = 0; i < d.length; i++) top = Math.max(top, Math.abs(d[i])); if (!top) throw new Error('silent');
  let from = all.length; for (const d of chans) { const i = d.findIndex((v) => Math.abs(v) > top * 0.01); if (i >= 0) from = Math.min(from, i); } // silence at the start would feel like a delay
  const len = Math.min(all.length - from, RATE * (as in KEY ? 0.8 : 6)), out = new AudioBuffer({ length: len, numberOfChannels: chans.length, sampleRate: RATE }), fade = Math.min(len, RATE * 0.06);
  chans.forEach((d, c) => out.copyToChannel(d.slice(from, from + len).map((v, i) => v * LEVEL[as] / top * Math.min(1, (len - i) / fade)), c));
  return out;
}

export async function render(name, s, variant = 0) {
  const mine = ownOf(name, s); if (mine) try { return await own(mine, s, name); } catch {} // the file is gone: the built-in sound plays
  const make = name in KEY ? (KEYBOARDS[s.keyStyle] || KEYBOARDS.creamy)(KEY[name]) : name === 'intro' ? intro : (STYLES[s.soundPack] || STYLES.aurora)[name];
  const c = new OfflineAudioContext(2, RATE * (name in KEY ? 0.45 : name === 'intro' ? 4.4 : /start|shield|burn/.test(name) ? 2.8 : 1.6), RATE), st = studio(c, seeded(variant * 7 + name.length * 131 + 3));
  st.mix.connect(c.destination); make(st);
  const buf = await c.startRendering(), chans = [buf.getChannelData(0), buf.getChannelData(1)]; let top = 0; for (const d of chans) for (const v of d) top = Math.max(top, Math.abs(v));
  const k = LEVEL[name] / (top || 1), fade = RATE * 0.06; // equal loudness, and an end that never clicks
  for (const d of chans) for (let i = 0; i < d.length; i++) d[i] *= k * Math.min(1, (d.length - i) / fade);
  return buf;
}

let ac, idle, bank = new Map(), bankOf = '';
const idOf = (s) => `${s.soundPack}/${s.keyStyle}/${JSON.stringify(s.ownSounds || {})}`;
const get = (name, s, v) => { if (ownOf(name, s)) v = 0; const k = name + v; if (!bank.has(k)) bank.set(k, render(name, s, v)); return bank.get(k); };
export function prepare(s) { // render ahead, so the first press is instant too
  const id = idOf(s); if (id !== bankOf) { bankOf = id; bank = new Map(); }
  if (s.sounds) for (const n of names) if (n !== 'intro') for (let v = 0; v < (n in KEY ? 5 : 1); v++) get(n, s, v);
}
export const ready = (name, s) => { bankOf ||= idOf(s); return get(name, s, 0); };
export async function play(name, s) {
  if (!s?.sounds || !(s.soundVolume > 0) || !(name in LEVEL)) return;
  if (idOf(s) !== bankOf) prepare(s);
  ac ||= new AudioContext({ latencyHint: 'interactive', sampleRate: RATE }); ac.resume();
  clearTimeout(idle); idle = setTimeout(() => ac.suspend(), 8000); // an idle audio engine costs processor time
  const buf = await get(name, s, name in KEY ? Math.floor(Math.random() * 5) : 0), src = ac.createBufferSource(), g = ac.createGain();
  src.buffer = buf; if (name in KEY) src.playbackRate.value = 0.97 + Math.random() * 0.06; g.gain.value = (s.soundVolume / 100) ** 1.5 * 1.4; src.connect(g).connect(ac.destination); src.start();
}
