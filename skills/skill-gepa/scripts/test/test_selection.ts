import assert from 'node:assert/strict';
import { test } from 'node:test';

import { childImproves, chooseFinal, paretoFront, pickParent, rankByMean, sampleIndices, seededRandom } from '../src/selection.js';

test('a candidate best on any one item stays on the front', () => {
  const front = paretoFront(new Map([['a', [1, 0, 0]], ['b', [0, 1, 0]], ['c', [0.5, 0.5, 0.5]], ['d', [0, 0, 0.4]]]));
  assert.deepEqual(Object.fromEntries(front), { a: 1, b: 1, c: 1 });
});

test('ties share the win', () => {
  assert.deepEqual(Object.fromEntries(paretoFront(new Map([['a', [1]], ['b', [1]]]))), { a: 1, b: 1 });
});

test('pickParent is proportional to wins and stable under insertion order', () => {
  const front = new Map([['b', 3], ['a', 1]]);
  assert.equal(pickParent(front, 0), 'a');
  assert.equal(pickParent(front, 0.24), 'a');
  assert.equal(pickParent(front, 0.26), 'b');
  assert.equal(pickParent(front, 0.999), 'b');
  assert.equal(pickParent(new Map([['a', 1], ['b', 3]]), 0.26), 'b');
  assert.throws(() => pickParent(new Map(), 0.5));
});

test('a child must strictly beat its parent', () => {
  assert.equal(childImproves([0.5, 0.5], [0.5, 0.5]), false);
  assert.equal(childImproves([0.6, 0.5], [0.5, 0.5]), true);
});

test('rankByMean orders best first with an id tiebreak', () => {
  assert.deepEqual(rankByMean(new Map([['b', [1, 0]], ['a', [0.5, 0.5]], ['c', [1, 1]], ['d', []]])), ['c', 'a', 'b', 'd']);
});

test('chooseFinal adopts only past the margin', () => {
  const means = (best: number) => new Map([['orig', 0.5], ['x', best], ['y', 0.1]]);
  assert.deepEqual(chooseFinal(means(0.6), 'orig', 0.05).adopt, true);
  assert.equal(chooseFinal(means(0.55), 'orig', 0.05).adopt, false);
  assert.equal(chooseFinal(means(0.4), 'orig', 0.05).adopt, false);
  assert.equal(chooseFinal(new Map([['orig', 0.5]]), 'orig', 0.05).adopt, false);
  assert.equal(chooseFinal(new Map([['x', 1]]), 'orig', 0.05).adopt, false);
  const adopted = chooseFinal(means(0.9), 'orig', 0.05);
  assert.ok(adopted.adopt && adopted.id === 'x');
});

test('seededRandom repeats for a seed and stays in [0,1)', () => {
  const a = seededRandom('s');
  const b = seededRandom('s');
  const xs = Array.from({ length: 200 }, () => a());
  assert.deepEqual(xs, Array.from({ length: 200 }, () => b()));
  assert.ok(xs.every((x) => x >= 0 && x < 1));
  assert.notEqual(seededRandom('t')(), xs[0]);
});

test('sampleIndices gives distinct in-range indices, capped at n', () => {
  const r = seededRandom('s');
  const got = sampleIndices(10, 4, r);
  assert.equal(new Set(got).size, 4);
  assert.ok(got.every((i) => i >= 0 && i < 10));
  assert.equal(sampleIndices(3, 9, r).length, 3);
  assert.deepEqual(sampleIndices(0, 3, r), []);
});
