// Turns the loose words of a PDF page into lines, paragraphs, tables and pictures. No page objects needed for most of it, so it can be tested alone.
const mul = (a, b) => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];
export async function layout(page, paint, OPS) {
  const v = page.getViewport({ scale: 1 }), text = await page.getTextContent(), ops = await page.getOperatorList(), items = [];
  for (const t of text.items) { if (!t.str?.trim()) continue; const m = mul(v.transform, t.transform), size = Math.hypot(m[2], m[3]) || 10; let f = {}; try { f = page.commonObjs.get(t.fontName) || f; } catch {} const side = Math.abs(m[1]) > Math.abs(m[0]), name = f.name || ''; // words standing on their side are kept, as a piece of their own
    items.push({ s: t.str, x: m[4], y: m[5], w: side ? size : t.width, size, side, bold: !!(f.bold || f.black || /bold|black|heavy|demi/i.test(name)), italic: !!(f.italic || /italic|oblique/i.test(name)), rtl: t.dir === 'rtl' }); }
  const pics = []; if (paint) {
    let m = v.transform; const past = [], { fnArray: F, argsArray: A } = ops, seen = new Set([OPS.paintImageXObject, OPS.paintInlineImageXObject, OPS.paintImageXObjectRepeat]);
    F.forEach((f, i) => { if (f === OPS.save) past.push(m); else if (f === OPS.restore) m = past.pop() || m; else if (f === OPS.transform) m = mul(m, A[i]); else if (f === OPS.paintFormXObjectBegin) { past.push(m); if (A[i]?.[0]) m = mul(m, A[i][0]); } else if (f === OPS.paintFormXObjectEnd) m = past.pop() || m;
      else if (seen.has(f)) { const c = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([x, y]) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]), xs = c.map((p) => p[0]), ys = c.map((p) => p[1]), x = Math.max(0, Math.min(...xs)), y = Math.max(0, Math.min(...ys)), w = Math.min(v.width, Math.max(...xs)) - x, h = Math.min(v.height, Math.max(...ys)) - y; if (w > 12 && h > 12) pics.push({ x, y, w, h }); } });
    if (pics.length > 60) pics.length = 0; const whole = pics.some((p) => p.w * p.h > v.width * v.height * 0.85) && items.length > 20; // a scan behind its own words
    if (whole) pics.length = 0; if (pics.length) { const k = 2, c = await paint(k); for (const p of pics) { const o = document.createElement('canvas'); o.width = Math.ceil(p.w * k); o.height = Math.ceil(p.h * k); o.getContext('2d').drawImage(c, p.x * k, p.y * k, o.width, o.height, 0, 0, o.width, o.height); p.data = new Uint8Array(await (await new Promise((r) => o.toBlob(r, 'image/png'))).arrayBuffer()); } }
  }
  return { w: v.width, h: v.height, lines: lines(items), pics };
}
// Words that touch become one piece; a wide gap starts a new piece on the same line.
export function lines(items) {
  const out = []; let l = null;
  for (const t of items) { const gap = l && (t.rtl ? l.x - (t.x + t.w) : t.x - (l.x + l.w)), same = l && !t.side && !l.side && Math.abs(t.y - l.y) < Math.min(t.size, l.size) * 0.45 && gap < l.size * 1.4 && gap > -l.size * 1.5;
    if (same) { const space = gap > l.size * 0.12 && !/\s$/.test(l.s) && !/^\s/.test(t.s); l.runs.push({ s: (space ? ' ' : '') + t.s, bold: t.bold, italic: t.italic }); l.s += (space ? ' ' : '') + t.s; const r = Math.max(l.x + l.w, t.x + t.w); l.x = Math.min(l.x, t.x); l.w = r - l.x; l.size = Math.max(l.size, t.size); }
    else { l = { s: t.s, x: t.x, y: t.y, w: t.w, size: t.size, side: t.side, rtl: t.rtl, runs: [{ s: t.s, bold: t.bold, italic: t.italic }] }; out.push(l); } }
  for (const x of out) { x.s = x.s.trim(); x.bold = x.runs.every((r) => r.bold); } return out;
}
// Rows whose pieces start at the same places, at least two rows of at least two pieces.
export function rows(ls) { const out = []; for (const l of [...ls].sort((a, b) => a.y - b.y || a.x - b.x)) { const r = out.at(-1); if (r && Math.abs(r[0].y - l.y) < Math.min(r[0].size, l.size) * 0.5) r.push(l); else out.push([l]); } for (const r of out) r.sort((a, b) => a.x - b.x); return out; }
function tables(ls) {
  const found = [], used = new Set(); let run = [], cols = [];
  const close = () => { const cells = run.flat(); if (run.length > 1 && cells.reduce((n, c) => n + c.s.length, 0) / cells.length < 40) { found.push({ kind: 'table', y: run[0][0].y, x: Math.min(...cells.map((c) => c.x)), rows: run.map((r) => cols.map((c, i) => r.filter((l) => at(l, cols) === i).map((l) => l.s).join(' '))) , first: run[0][0] }); cells.forEach((c) => used.add(c)); } run = []; cols = []; };
  const at = (l, cs) => { let best = 0; cs.forEach((c, i) => { if (dist(l, c) < dist(l, cs[best])) best = i; }); return best; }, dist = (l, c) => Math.min(Math.abs(l.x - c.x), Math.abs(l.x + l.w - c.x - c.w), Math.abs(l.x + l.w / 2 - c.x - c.w / 2));
  for (const r of rows(ls)) {
    const fits = run.length && r.length > 1 && r[0].y - run.at(-1)[0].y < r[0].size * 4 && r.filter((l) => cols.some((c) => dist(l, c) < l.size * 1.2)).length >= r.length * 0.6;
    if (!fits) { close(); if (r.length > 1) { run = [r]; cols = r.map((l) => ({ x: l.x, w: l.w })); } continue; }
    run.push(r); for (const l of r) if (!cols.some((c) => dist(l, c) < l.size * 1.2)) { cols.push({ x: l.x, w: l.w }); cols.sort((a, b) => a.x - b.x); }
  } close(); return { found, used };
}
const LIST = /^([•●▪◦‣·*–-]|\d{1,3}[.)]|[a-z][.)])\s+/;
export function paragraphs(page, body) {
  const { found, used } = tables(page.lines), out = []; let p = null;
  for (const l of page.lines) { if (used.has(l)) { const t = found.find((f) => f.first === l); if (t) out.push(t); p = null; continue; }
    const near = p && Math.abs(l.size - p.size) < 0.8 && l.y - p.y > 0 && l.y - p.y < l.size * 1.75 && l.x < p.x + p.w && l.x + l.w > p.x && l.bold === p.bold && !LIST.test(l.s) && !(p.last.w < p.w * 0.7 && !p.last.rtl && Math.abs(p.last.x - p.x) < 4 && /[.!?:]$/.test(p.last.s));
    if (near) { const hy = /\p{L}-$/u.test(p.s), prev = p.runs.at(-1); if (hy) { p.s = p.s.slice(0, -1); prev.s = prev.s.replace(/-\s*$/, ''); } p.s += (hy ? '' : ' ') + l.s; p.runs.push(...l.runs.map((r, i) => ({ ...r, s: (i || hy ? '' : ' ') + r.s }))); p.y = l.y; p.last = l; p.w = Math.max(p.w, l.w); p.x = Math.min(p.x, l.x); }
    else { p = { kind: 'text', s: l.s, x: l.x, y: l.y, top: l.y, w: l.w, size: l.size, bold: l.bold, rtl: l.rtl, last: l, runs: [...l.runs] }; out.push(p); } }
  for (const x of out) if (x.kind === 'text') { const r = x.size / body; x.head = x.s.length < 160 && !/[.,;]$/.test(x.s) ? (r > 1.7 ? 1 : r > 1.35 ? 2 : r > 1.12 || (x.bold && x.s.length < 80) ? 3 : 0) : 0; x.list = LIST.test(x.s) && !x.head; x.center = Math.abs(x.x + x.w / 2 - page.w / 2) < 6 && x.x > page.w * 0.2; }
  for (const i of page.pics) { const k = out.findIndex((x) => (x.top ?? x.y) > i.y); out.splice(k < 0 ? out.length : k, 0, { kind: 'pic', ...i }); } return out;
}
export function bodySize(pages) { const n = new Map(); for (const p of pages) for (const l of p.lines) { const k = Math.round(l.size * 2) / 2; n.set(k, (n.get(k) || 0) + l.s.length); } return [...n].sort((a, b) => b[1] - a[1])[0]?.[0] || 11; }
export const isList = (s) => LIST.exec(s);

// ---- comparing: every word with its place, then the shortest set of changes (Myers)
export const words = (pages) => pages.flatMap((p, page) => p.lines.flatMap((l) => { const out = []; for (const m of l.s.matchAll(/\S+/g)) { const a = m.index / l.s.length, w = m[0].length / l.s.length; out.push({ s: m[0], page, x: (l.x + (l.rtl ? 1 - a - w : a) * l.w) / p.w, y: (l.y - l.size) / p.h, w: (w * l.w) / p.w, h: (l.size * 1.25) / p.h }); } return out; }));
export function diff(a, b, most = 4000) {
  let s = 0, ea = a.length, eb = b.length; while (s < ea && s < eb && a[s] === b[s]) s++; while (ea > s && eb > s && a[ea - 1] === b[eb - 1]) { ea--; eb--; }
  const A = a.slice(s, ea), B = b.slice(s, eb), N = A.length, M = B.length, gone = new Set(), fresh = new Set(), v = new Map([[1, 0]]), trace = []; let D = 0, done = !N && !M;
  for (; !done && D <= Math.min(N + M, most); D++) { trace.push(new Map(v)); for (let k = -D; k <= D; k += 2) { let x = k === -D || (k !== D && (v.get(k - 1) ?? -1) < (v.get(k + 1) ?? -1)) ? v.get(k + 1) : v.get(k - 1) + 1; let y = x - k; while (x < N && y < M && A[x] === B[y]) { x++; y++; } v.set(k, x); if (x >= N && y >= M) { done = true; break; } } if (done) break; }
  if (!done) return { gone: new Set(A.map((_, i) => s + i)), fresh: new Set(B.map((_, i) => s + i)), rough: true };
  let x = N, y = M; for (let d = trace.length - 1; d >= 0 && (x > 0 || y > 0); d--) { const w = trace[d], k = x - y, pk = k === -d || (k !== d && (w.get(k - 1) ?? -1) < (w.get(k + 1) ?? -1)) ? k + 1 : k - 1, px = w.get(pk) ?? 0, py = px - pk; while (x > px && y > py) { x--; y--; } if (d) { if (x === px) { y--; fresh.add(s + y); } else { x--; gone.add(s + x); } } } return { gone, fresh };
}

// ---- a summary without any service: the sentences that hold the words the text keeps coming back to
const DULL = new Set(('the of and to in a is that it for on are as with his they at be this from or had by not but what all were when we there can an your which their if do will each about how up out them then she many some so these would other into has more her two like him see time could no make than first been its who now people my made over did down only way find use may water long little very after words called just where most know get through back much before go good new write our used me man too any day same right look think also around another came come work three word must because does part de la le les des et un une du en est que qui dans pour pas sur au aux par plus ce se sont avec son sa ses il elle on ne nous vous ils cette être été ont mais ou où comme el los las y del que en una por con para es no lo su al في من على إلى عن أن هذا هذه التي الذي ما لا مع كان و هو هي').split(' '));
export function summary(pages, share = 0.15) {
  const body = bodySize(pages), text = pages.flatMap((p) => paragraphs({ ...p, pics: [] }, body)).filter((x) => x.kind === 'text' && !x.head && x.s.length > 40).map((x) => x.s), split = (s) => (typeof Intl.Segmenter === 'function' ? [...new Intl.Segmenter(undefined, { granularity: 'sentence' }).segment(s)].map((x) => x.segment.trim()) : s.split(/(?<=[.!?؟])\s+/)).filter((x) => x.length > 25);
  const all = text.flatMap((t) => split(t).map((s, i) => ({ s, lead: i === 0 }))), key = (s) => [...new Set((s.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) || []).filter((w) => !DULL.has(w)))], n = new Map(); for (const x of all) for (const w of key(x.s)) n.set(w, (n.get(w) || 0) + 1);
  all.forEach((x, i) => { const k = key(x.s); x.i = i; x.score = k.length < 4 ? 0 : k.reduce((t, w) => t + Math.log(n.get(w)), 0) / Math.sqrt(k.length) * (x.lead ? 1.15 : 1) * (i < all.length * 0.08 ? 1.2 : 1) * (x.s.length > 420 ? 0.6 : 1); });
  const want = Math.max(3, Math.min(15, Math.round(all.length * share))), kept = []; for (const x of [...all].sort((a, b) => b.score - a.score)) { if (kept.length >= want || !x.score) break; const k = new Set(key(x.s)); if (!kept.some((y) => key(y.s).filter((w) => k.has(w)).length > k.size * 0.6)) kept.push(x); }
  return { points: kept.sort((a, b) => a.i - b.i).map((x) => x.s), topics: [...n].filter(([, c]) => c > 1).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([w]) => w), words: text.join(' ').split(/\s+/).length };
}
