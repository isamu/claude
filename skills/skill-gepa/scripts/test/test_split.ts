import assert from 'node:assert/strict';
import { test } from 'node:test';

import { splitFixtures } from '../src/split.js';

const items = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `case-${i}` }));

test('the split is deterministic for a seed and covers every item exactly once', () => {
  const a = splitFixtures(items(9), 's');
  const b = splitFixtures(items(9).reverse(), 's');
  assert.deepEqual(a, b);
  const all = [...a.train, ...a.validation].map((x) => x.id).sort();
  assert.deepEqual(all, items(9).map((x) => x.id).sort());
});

test('about a third is held out, and each side has at least one item from two up', () => {
  [2, 3, 4, 5, 9, 30].forEach((n) => {
    const { train, validation } = splitFixtures(items(n), 's');
    assert.ok(train.length >= 1 && validation.length >= 1, `n=${n}`);
    assert.equal(validation.length, Math.min(n - 1, Math.round(n / 3)), `n=${n}`);
  });
});

test('zero or one item holds nothing out', () => {
  assert.deepEqual(splitFixtures([], 's'), { train: [], validation: [] });
  assert.deepEqual(splitFixtures(items(1), 's').validation, []);
});

test('a different seed can give a different split', () => {
  const seeds = ['a', 'b', 'c', 'd', 'e'].map((s) => splitFixtures(items(12), s).validation.map((x) => x.id).join());
  assert.ok(new Set(seeds).size > 1);
});
