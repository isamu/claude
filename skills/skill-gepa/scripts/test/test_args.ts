import assert from 'node:assert/strict';
import { homedir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';

import { DEFAULTS, parseArgs } from '../src/args.js';

const now = new Date('2026-12-04T09:08:07.123Z');

test('a skill folder and its SKILL.md name the same skill, with defaults beside it', () => {
  const a = parseArgs(['--skill', '/x/my-skill'], now);
  const b = parseArgs(['--skill', '/x/my-skill/SKILL.md'], now);
  assert.equal(a.skillFile, '/x/my-skill/SKILL.md');
  assert.deepEqual(a, b);
  assert.equal(a.fixturesDir, '/x/my-skill/tests/fixtures');
  assert.equal(a.outDir, path.join(homedir(), '.cache', 'skill-gepa', 'my-skill-20261204-090807'));
  assert.equal(a.seed, 'my-skill');
  assert.equal(a.yes, false);
  assert.equal(a.maxUsd, DEFAULTS.maxUsd);
  assert.equal(a.teacher, DEFAULTS.teacher);
});

test('flags override defaults', () => {
  const a = parseArgs(['--skill', '/x/s', '--max-usd', '3.5', '--teacher', 'sonnet', '--yes', '--fixtures', '/f', '--seed', 'z'], now);
  assert.equal(a.maxUsd, 3.5);
  assert.equal(a.teacher, 'sonnet');
  assert.equal(a.fixturesDir, '/f');
  assert.equal(a.seed, 'z');
  assert.equal(a.yes, true);
});

test('bad input is refused with the flag named', () => {
  assert.throws(() => parseArgs([], now), /--skill/);
  assert.throws(() => parseArgs(['--skill'], now), /--skill needs a value/);
  assert.throws(() => parseArgs(['--skill', '/x/s', '--max-usd', '--yes'], now), /--max-usd needs a value/);
  ['0', '-1', 'abc', 'Infinity'].forEach((v) => assert.throws(() => parseArgs(['--skill', '/x/s', '--max-usd', v], now), /positive number/, v));
});
