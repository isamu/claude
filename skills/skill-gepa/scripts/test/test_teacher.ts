import assert from 'node:assert/strict';
import { test } from 'node:test';

import { BEGIN_MARKER, END_MARKER, buildTeacherPrompt, extractCandidate, frontmatterName } from '../src/teacher.js';

const skill = (name: string, body = 'Do the thing.') => `---\nname: ${name}\ndescription: d\n---\n\n${body}`;
const wrap = (md: string) => `Here you go.\n${BEGIN_MARKER}\n${md}\n${END_MARKER}\nThanks.`;

test('a candidate with inner code fences survives whole', () => {
  const md = skill('s', '```bash\necho hi\n```\n\n## After the fence\nmore');
  const got = extractCandidate(wrap(md), 's');
  assert.ok(got.ok);
  if (got.ok) assert.equal(got.markdown, `${md}\n`);
});

test('missing or cut-off markers are refused', () => {
  assert.deepEqual(extractCandidate(skill('s'), 's'), { ok: false, reason: 'no begin marker' });
  const cut = extractCandidate(`${BEGIN_MARKER}\n${skill('s')}`, 's');
  assert.ok(!cut.ok && /cut off/.test(cut.reason));
  const reversed = extractCandidate(`${END_MARKER}\n${skill('s')}\n${BEGIN_MARKER}`, 's');
  assert.ok(!reversed.ok && /cut off/.test(reversed.reason));
});

test('a skill that itself quotes the end marker is kept whole', () => {
  const md = skill('s', `The tool stops reading at \`${END_MARKER}\`.\n\n## Later section`);
  const got = extractCandidate(wrap(md), 's');
  assert.ok(got.ok && got.markdown.includes('## Later section'));
});

test('an empty or renamed candidate is refused', () => {
  assert.ok(!extractCandidate(`${BEGIN_MARKER}\n  \n${END_MARKER}`, 's').ok);
  const renamed = extractCandidate(wrap(skill('other')), 's');
  assert.ok(!renamed.ok && /name/.test(renamed.reason));
  assert.ok(!extractCandidate(wrap('no frontmatter at all'), 's').ok);
});

test('with no expected name, any frontmatter passes', () => {
  assert.ok(extractCandidate(wrap('plain text'), null).ok);
});

test('frontmatterName reads quoted and bare names, and only from the frontmatter', () => {
  assert.equal(frontmatterName(skill('plain')), 'plain');
  assert.equal(frontmatterName('---\nname: "quoted"\n---\n'), 'quoted');
  assert.equal(frontmatterName('no fm\nname: x\n'), null);
});

test('the prompt carries the skill, every case and both markers', () => {
  const prompt = buildTeacherPrompt(skill('s'), [
    { fixtureId: 'c1', input: 'in', output: 'out', score: 0.25, feedback: 'missing ["x"]' },
    { fixtureId: 'c2', input: 'x'.repeat(5000), output: '', score: 0, feedback: 'empty' },
  ]);
  [skill('s'), 'c1', '0.25', 'missing ["x"]', 'c2', '[clipped]', BEGIN_MARKER, END_MARKER].forEach((part) =>
    assert.ok(prompt.includes(part), part),
  );
});
