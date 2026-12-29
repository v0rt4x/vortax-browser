// Joining changes from two PCs: node test/sync.cjs
const assert = require('node:assert'), { merge, stable } = require('../src/sync.js');
const M = (o) => new Map(Object.entries(o)), O = (m) => Object.fromEntries(m), base = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, stable(v)]));
const run = (b, l, r, first) => O(merge(base(b), M(l), M(r), stable, first)), start = { a: 1, b: 2 };
assert.deepEqual(run(start, { a: 1, b: 2 }, { a: 5, b: 2 }), { a: 5, b: 2 }, 'changed there');
assert.deepEqual(run(start, { a: 5, b: 2 }, { a: 1, b: 2 }), { a: 5, b: 2 }, 'changed here');
assert.deepEqual(run(start, { b: 2 }, { a: 1, b: 2 }), { b: 2 }, 'deleted here');
assert.deepEqual(run(start, { a: 1, b: 2 }, { b: 2 }), { b: 2 }, 'deleted there');
assert.deepEqual(run(start, { b: 2 }, { a: 9, b: 2 }), { a: 9, b: 2 }, 'deleted here, edited there: kept');
assert.deepEqual(run(start, { a: 9, b: 2 }, { b: 2 }), { a: 9, b: 2 }, 'edited here, deleted there: kept');
assert.deepEqual(run(start, { a: 7, b: 2, c: 3 }, { a: 8, b: 2, d: 4 }), { a: 7, b: 2, c: 3, d: 4 }, 'both changed: this PC, and both new ones');
assert.deepEqual(run({}, { a: 7, c: 3 }, { a: 8, d: 4 }, true), { a: 8, c: 3, d: 4 }, 'first time: the account wins, nothing is lost');
assert.equal(stable({ b: 1, a: [{ d: 1, c: undefined }] }), stable({ a: [{ d: 1 }], b: 1 }));
console.log('sync: all passed');
