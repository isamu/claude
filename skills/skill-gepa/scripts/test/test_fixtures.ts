import assert from 'node:assert/strict';
import { test } from 'node:test';

import { classifyFixture, parseFixtureFile } from '../src/fixtures.js';

const verdict = (doc: unknown) => classifyFixture(doc, 'file');

test('a fixture with input and expected text is usable', () => {
  const v = verdict({ name: 'a', input: 'hello', expected_output_contains: ['x'] });
  assert.equal(v.usable, true);
  if (v.usable) assert.deepEqual(v.fixture.mustContain, ['x']);
});

test('expected.contains and expected_output_contains are merged', () => {
  const v = verdict({ input: 'i', expected_output_contains: ['a'], expected: { contains: ['b'] } });
  assert.ok(v.usable && v.fixture.mustContain.join() === 'a,b');
});

test('inputs map is rendered with every name', () => {
  const v = verdict({ inputs: { topic: 'cats', n: 3 }, description: 'writes about cats' });
  assert.ok(v.usable);
  if (v.usable) {
    assert.match(v.fixture.input, /topic:\ncats/);
    assert.match(v.fixture.input, /n:\n3/);
  }
});

test('description alone is enough to score with the judge', () => {
  assert.equal(verdict({ input: 'i', description: 'answers politely' }).usable, true);
});

test('placeholders and empty fixtures are refused, each with its reason', () => {
  const cases: [unknown, RegExp][] = [
    ['just a string', /not a mapping/],
    [null, /not a mapping/],
    [[1, 2], /not a mapping/],
    [{ description: 'd' }, /no input/],
    [{ input: '   ', description: 'd' }, /no input/],
    [{ input: 'TODO: write input', description: 'd' }, /input is a TODO/],
    [{ input: 'i', expected_output_contains: ['TODO'] }, /expected text is a TODO/],
    [{ input: 'i' }, /nothing to score/],
    [{ input: 'i', description: 'TODO describe' }, /nothing to score/],
  ];
  cases.forEach(([doc, reason]) => {
    const v = verdict(doc);
    assert.equal(v.usable, false, JSON.stringify(doc));
    if (!v.usable) assert.match(v.reason, reason);
  });
});

test('TODO inside a word is not a placeholder', () => {
  assert.equal(verdict({ input: 'mastodon TODOS list', description: 'd' }).usable, true);
});

test('non-string list items are dropped, not stringified', () => {
  const v = verdict({ input: 'i', expected_output_contains: ['a', 3, null, ''], must_not_contain: [true, 'bad'] });
  assert.ok(v.usable);
  if (v.usable) {
    assert.deepEqual(v.fixture.mustContain, ['a']);
    assert.deepEqual(v.fixture.mustNotContain, ['bad']);
  }
});

test('a multi-document file gets numbered ids; a single one keeps the file id', () => {
  const multi = parseFixtureFile('input: a\ndescription: d\n---\ninput: b\ndescription: d\n', 'f');
  assert.deepEqual(multi.map((v) => (v.usable ? v.fixture.id : v.id)), ['f#1', 'f#2']);
  const single = parseFixtureFile('input: a\ndescription: d\n', 'f');
  assert.deepEqual(single.map((v) => (v.usable ? v.fixture.id : v.id)), ['f']);
});

test('a name field wins over the file id', () => {
  const [v] = parseFixtureFile('name: named\ninput: a\ndescription: d\n', 'f');
  assert.ok(v.usable && v.fixture.id === 'named');
});

test('an empty file yields nothing', () => {
  assert.deepEqual(parseFixtureFile('', 'f'), []);
});
