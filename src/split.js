// Where the pages of a split view go. A shape is a list of columns; each column lists page numbers from top to bottom.
const GAP = 8, MIN = { w: 200, h: 140 }, MAX = 6;
const upTo = (n) => Array.from({ length: n }, (_, i) => i);
const LAYOUTS = {
  cols: (n) => upTo(n).map((i) => [i]),
  rows: (n) => [upTo(n)],
  grid: (n) => { const c = Math.ceil(Math.sqrt(n)); return upTo(c).map((k) => upTo(n).filter((i) => i % c === k)); },
  main: (n) => [[0], upTo(n).slice(1)],
};
// Sizes are shares of the room, kept in the split and evened out again when the shape changes.
function shape(s) {
  const cols = LAYOUTS[s.layout](s.ids.length), key = cols.map((c) => c.length).join();
  if (s.key !== key) Object.assign(s, { key, w: cols.map(() => 1), h: cols.map((c) => c.map(() => 1)) });
  return cols;
}
function spread(shares, total) { const room = total - GAP * (shares.length - 1), sum = shares.reduce((a, b) => a + b, 0); return shares.map((v) => (v / sum) * room); }

function place(s, area) {
  const cells = [], grips = [], ws = spread((shape(s), s.w), area.width);
  let x = area.x;
  shape(s).forEach((col, c) => {
    let y = area.y; const hs = spread(s.h[c], area.height);
    if (c) grips.push({ id: `${c - 1}`, x: x - GAP, y: area.y, width: GAP, height: area.height });
    col.forEach((i, r) => {
      if (r) grips.push({ id: `${c}.${r - 1}`, x, y: y - GAP, width: ws[c], height: GAP });
      cells[i] = { x, y, width: ws[c], height: hs[r] }; y += hs[r] + GAP;
    });
    x += ws[c] + GAP;
  });
  return { cells, grips };
}
// Moves the edge after column c, or after row r of column c ("c" or "c.r"), so that it starts at `at`. Only its two neighbours change.
function resize(s, area, id, at) {
  shape(s); const [c, r] = String(id).split('.').map(Number), tall = r !== undefined;
  const shares = tall ? s.h[c] : s.w, i = tall ? r : c, sizes = shares && spread(shares, tall ? area.height : area.width);
  if (!Number.isFinite(at) || !(i >= 0 && i < (sizes?.length || 0) - 1)) return;
  const start = (tall ? area.y : area.x) + sizes.slice(0, i).reduce((a, v) => a + v + GAP, 0), both = sizes[i] + sizes[i + 1], min = Math.min(tall ? MIN.h : MIN.w, both / 2);
  sizes[i] = Math.max(min, Math.min(both - min, at - start)); sizes[i + 1] = both - sizes[i];
  if (tall) s.h[c] = sizes; else s.w = sizes;
}
module.exports = { LAYOUTS, MAX, GAP, place, resize };
