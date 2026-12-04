import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { Fixture } from '../src/fixtures.js';
import { clamp01, combineScore, mean, parseJudgeReply, scoreMechanically } from '../src/score.js';

const fixture = (mustContain: string[], mustNotContain: string[] = []): Fixture => ({ id: 'f', description: '', input: 'i', mustContain, mustNotContain });

test('contains share is counted case-insensitively', () => {
  const m = scoreMechanically('Alpha and BETA', fixture(['alpha', 'beta', 'gamma']));
  assert.equal(m.containsFraction, 2 / 3);
  assert.deepEqual(m.missing, ['gamma']);
});

test('no expected text means no mechanical share, not zero', () => {
  assert.equal(scoreMechanically('x', fixture([])).containsFraction, null);
});

test('a forbidden string zeroes the case whatever else passed', () => {
  const m = scoreMechanically('alpha secret', fixture(['alpha'], ['SECRET']));
  assert.deepEqual(m.forbiddenFound, ['SECRET']);
  assert.equal(combineScore(m, 1), 0);
});

test('mechanical and judge are averaged; either alone stands alone', () => {
  const half = { containsFraction: 0.5, missing: [], forbiddenFound: [] };
  assert.equal(combineScore(half, 1), 0.75);
  assert.equal(combineScore(half, null), 0.5);
  assert.equal(combineScore({ containsFraction: null, missing: [], forbiddenFound: [] }, 0.8), 0.8);
  assert.equal(combineScore({ containsFraction: null, missing: [], forbiddenFound: [] }, null), 0);
});

test('judge reply is parsed out of surrounding prose and clamped', () => {
  assert.deepEqual(parseJudgeReply('Sure: {"score": 0.7, "reason": "ok"} done'), { score: 0.7, reason: 'ok' });
  assert.deepEqual(parseJudgeReply('{"score": 4}'), { score: 1, reason: '' });
  assert.deepEqual(parseJudgeReply('{"score": "0.5"}'), { score: 0.5, reason: '' });
  assert.equal(parseJudgeReply('{"score": -2}')?.score, 0);
});

test('an unusable judge reply is no judgement, not a zero', () => {
  ['', 'no json here', '{not json}', '{"reason": "x"}', '{"score": "high"}', '[1]', 'null'].forEach((t) =>
    assert.equal(parseJudgeReply(t), null, t),
  );
});

test('clamp01 and mean edge cases', () => {
  assert.equal(clamp01(Number.NaN), 0);
  assert.equal(clamp01(Number.POSITIVE_INFINITY), 0);
  assert.equal(clamp01(2), 1);
  assert.equal(mean([]), 0);
  assert.equal(mean([1, 0]), 0.5);
});
