import { LOGOS } from '/logos.js';
const P = {
  back: 'M15 5l-7 7 7 7', forward: 'M9 5l7 7-7 7', reload: 'M20 11a8 8 0 1 0-2.3 6.2M20 4v7h-7', stop: 'M6 6l12 12M18 6L6 18', plus: 'M12 5v14M5 12h14',
  star: 'M12 3.8l2.5 5.2 5.7.8-4.1 4 1 5.7-5.1-2.7-5.1 2.7 1-5.7-4.1-4 5.7-.8z', key: 'M14.5 9.5a4 4 0 1 0-3.6 4l1.6 1.6h2v2h2v2h3v-3l-5.2-5.2z', menu: 'M5 7h14M5 12h14M5 17h14',
  down: 'M12 4v11M7 11l5 5 5-5M5 20h14', split: 'M4 5h16v14H4zM12 5v14', shot: 'M4 8h3l2-3h6l2 3h3v11H4zM12 16a3 3 0 1 0 0-6 3 3 0 0 0 0 6z', pip: 'M4 5h16v14H4zM12 12h6v5h-6z',
  shield: 'M12 3l7.5 3v5.5c0 4.6-3.1 8-7.5 9.5-4.4-1.5-7.5-4.900-7.500-9.500V6z', gauge: 'M4 16a8 8 0 1 1 16 0M12 16l4-5', play: 'M4 6h16v12H4zM10 9.500l4.500 2.500-4.500 2.500z',
  home: 'M4 11l8-7 8 7v9h-5v-6H9v6H4z', game: 'M7 8h10a5 5 0 0 1 4 8c-1.500 1.500-3 .500-4-1l-1-1H8l-1 1c-1 1.500-2.500 2.500-4 1a5 5 0 0 1 4-8zM8 10v3M6.500 11.500h3M16 11h.01M17.500 13h.01', work: 'M4 8h16v11H4zM9 8V5h6v3M4 13h16', inbox: 'M4 13l2-8h12l2 8v6H4zM4 13h5l1 2h4l1-2h5',
  gear: 'M12 15.200a3.200 3.200 0 1 0 0-6.400 3.200 3.200 0 0 0 0 6.400zM12 2.800v3M12 18.200v3M2.800 12h3M18.200 12h3M5.500 5.500l2.100 2.100M16.400 16.400l2.100 2.100M5.500 18.500l2.100-2.100M16.400 7.600l2.100-2.100', clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3.500 2', puzzle: 'M9 5a2 2 0 1 1 4 0h5v5a2 2 0 1 1 0 4v5H5v-5a2 2 0 1 0 0-4V5z',
  fire: 'M12 3c1 4 5 5.500 5 10a5 5 0 0 1-10 0c0-2 1-3 2-4 .500 1.500 1.500 2 2 2 .500-3-.500-5 1-8z', search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM16 16l5 5', sound: 'M5 10v4h3l4 4V6l-4 4zM16 9a4 4 0 0 1 0 6', mute: 'M5 10v4h3l4 4V6l-4 4zM16 10l4 4M20 10l-4 4', moon: 'M19 14a7.500 7.500 0 1 1-9-9 6 6 0 0 0 9 9z', tab: 'M4 7h7l2 3h7v9H4z', lock: 'M6 11h12v9H6zM8.500 11V8a3.500 3.500 0 0 1 7 0v3', open: 'M8 16L17 7M10 7h7v7', folder: 'M4 6h6l2 2h8v11H4z', trash: 'M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13', copy: 'M8 8h11v12H8zM5 16V4h11', pause: 'M9 6v12M15 6v12', mask: 'M3 8c3-1.500 6-1.500 9 0 3-1.500 6-1.500 9 0-.500 6-3 8-5 8s-3-2-4-2-2 2-4 2-4.500-2-5-8zM7 11.500h2M15 11.500h2', edit: 'M4 20h4L19 9l-4-4L4 16z', check: 'M5 12.500l4.500 4.500L19 7',
};
export const icon = (n, size = 18) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${P[n] || P.tab}"/></svg>`;
export const APPS = { whatsapp: ['WhatsApp', 'Wa', '#3ddc84'], telegram: ['Telegram', 'Te', '#4db5f5'], discord: ['Discord', 'Di', '#8b95ff'], instagram: ['Instagram', 'In', '#ff6fa8'], messenger: ['Messenger', 'Me', '#5a9bff'], x: ['X', 'X', '#e8e6f5'], tiktok: ['TikTok', 'Tk', '#5fe3e0'], twitch: ['Twitch', 'Tw', '#b18cff'], spotify: ['Spotify', 'Sp', '#4ade80'], ytmusic: ['YouTube Music', 'Yt', '#ff6b6b'], claude: ['Claude', 'Cl', '#e8a07c'], chatgpt: ['ChatGPT', 'Gp', '#7fd6bd'], gemini: ['Gemini', 'Ge', '#8ab4ff'] };
export const el = (tag, props = {}, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(props)) { if (v == null || v === false) continue; if (k === 'html') e.innerHTML = v; else if (k.startsWith('on')) e[k.toLowerCase()] = v; else if (k in e && k !== 'list' && k !== 'style') e[k] = v; else e.setAttribute(k, v === true ? '' : v); } e.append(...kids.flat().filter((k) => k != null && k !== false)); return e; };
export const applyLook = (s) => {
  const r = document.documentElement;
  r.dataset.accent = s.accent;
  if (s.accent === 'custom' && /^#[0-9a-fA-F]{6}$/.test(s.accentColor || '')) {
    r.style.setProperty('--a', s.accentColor);
    r.style.setProperty('--b', `color-mix(in srgb, ${s.accentColor} 55%, #ffffff)`);
  } else { r.style.removeProperty('--a'); r.style.removeProperty('--b'); }
};
export const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return u; } };
export const letter = (u, t) => { const h = host(u) || t || '?'; let n = 0; for (const c of h) n = (n * 31 + c.charCodeAt(0)) % 360; return el('span', { className: 'letter', style: `--h:${n}` }, h[0].toUpperCase()); };
// The page's own icon, else the one remembered for that site, else a letter.
export const fav = (x) => { if (/^vortax:/.test(x.url || '')) return el('img', { className: 'fav', src: '/icon.png', alt: '' }); const site = /^https?:/.test(x.url || '') && `vortax://icons/${encodeURIComponent(host(x.url))}`, first = x.favicon || site; if (!first) return letter(x.url, x.title); const i = el('img', { className: 'fav', src: first, alt: '', draggable: false, loading: 'lazy' }); i.onerror = () => { if (site && !i.src.startsWith('vortax://icons')) i.src = site; else i.replaceWith(letter(x.url, x.title)); }; return i; };
export const mb = (n) => (n >= 1024 ? (n / 1024).toFixed(1) + ' GB' : Math.round(n) + ' MB');
// Brand logos keep their own colours; the black ones turn white on the dark frame.
export const logo = (n, size = 21) => { const l = LOGOS[n], hex = { x: '#ffffff', tiktok: '#ffffff', chatgpt: '#ffffff', discord: '#7983f5', twitch: '#a970ff' }[n] || l?.hex; const fill = n === 'instagram' ? 'url(#ig)' : hex; const grad = n === 'instagram' ? '<defs><linearGradient id="ig" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="#ffc24a"/><stop offset=".45" stop-color="#ff3b72"/><stop offset="1" stop-color="#a546ff"/></linearGradient></defs>' : ''; return el('span', { className: 'logo', style: 'display:grid', html: l ? `<svg width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true">${grad}<path fill="${fill}" d="${l.path}"/></svg>` : `<b>${APPS[n]?.[1] || n}</b>` }); };
