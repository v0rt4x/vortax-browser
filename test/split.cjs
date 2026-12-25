// Split view placement: node test/split.cjs
const assert = require('node:assert'), { LAYOUTS, MAX, place, resize } = require('../src/split.js');
const area = { x: 56, y: 118, width: 1200, height: 700 };
for (const layout of Object.keys(LAYOUTS)) for (let n = 2; n <= MAX; n++) {
  const s = { ids: Array.from({ length: n }, (_, i) => i), layout };
  const check = () => {
    const { cells, grips } = place(s, area); assert.equal(cells.length, n); assert.equal(grips.length, n - 1);
    for (const c of cells) assert(c && c.width > 0 && c.height > 0 && c.x >= area.x - 0.01 && c.y >= area.y - 0.01 && c.x + c.width <= area.x + area.width + 0.01 && c.y + c.height <= area.y + area.height + 0.01);
    const all = [...cells, ...grips]; // nothing overlaps and nothing is left over
    for (const [i, a] of all.entries()) for (const b of all.slice(i + 1)) assert(a.x + a.width <= b.x + 0.01 || b.x + b.width <= a.x + 0.01 || a.y + a.height <= b.y + 0.01 || b.y + b.height <= a.y + 0.01, `${layout} ${n}`);
    return { cells, grips };
  };
  for (const g of check().grips) for (const at of [-1e4, 400, 1e5]) { resize(s, area, g.id, at); check(); }
}
const s = { ids: [1, 2, 3], layout: 'cols' }; resize(s, area, '0', 56 + 500); let c = place(s, area).cells;
assert.equal(Math.round(c[0].width), 500); assert.equal(Math.round(c[2].width), Math.round((1200 - 16) / 3)); // the third did not move
resize(s, area, '0', 0); assert.equal(Math.round(place(s, area).cells[0].width), 200);
const before = JSON.stringify(s); for (const [id, at] of [['9', 5], ['0.4', 5], ['x', 5], ['0', NaN], ['-1', 5]]) resize(s, area, id, at); assert.equal(JSON.stringify(s), before);
s.ids.push(4); c = place(s, area).cells; assert.equal(new Set(c.map((x) => Math.round(x.width))).size, 1); // a new page evens the sizes out
console.log('ok   split view: every layout fits, edges move, sizes even out');
