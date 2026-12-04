/**
 * The teacher's prompt and the extraction of its answer.
 *
 * The answer is fenced by MARKERS, not by triple backticks: a skill body holds code blocks of its own, and a
 * backtick fence ends at the first one. That is how a candidate once came back cut off mid-section and was
 * scored as if it were a design.
 */
export const BEGIN_MARKER = '<<<BEGIN_SKILL_MD>>>';
export const END_MARKER = '<<<END_SKILL_MD>>>';

export type ReflectionRow = {
  fixtureId: string;
  input: string;
  output: string;
  score: number;
  feedback: string;
};

const INPUT_CHARS_SHOWN = 1500;
const OUTPUT_CHARS_SHOWN = 2500;

const clip = (s: string, n: number): string => (s.length > n ? `${s.slice(0, n)}\n…[clipped]` : s);

function renderRow(row: ReflectionRow, i: number): string {
  return [
    `### Case ${i + 1}: ${row.fixtureId} (score ${row.score.toFixed(2)})`,
    `Input:\n${clip(row.input, INPUT_CHARS_SHOWN)}`,
    `Output:\n${clip(row.output, OUTPUT_CHARS_SHOWN)}`,
    `Feedback: ${row.feedback}`,
  ].join('\n');
}

export function buildTeacherPrompt(currentSkill: string, rows: readonly ReflectionRow[]): string {
  return [
    'You are improving a Claude Code skill: an instruction document the model follows when doing a task.',
    'The skill was run on the cases below and scored. Rewrite it so the low-scoring cases would pass,',
    'without breaking what already works. Shorter is fine when length is not earning its place; do not',
    'pad. Keep the YAML frontmatter, and keep its `name` exactly as it is.',
    '',
    '=== CURRENT SKILL ===',
    currentSkill,
    '=== END CURRENT SKILL ===',
    '',
    '=== SCORED CASES ===',
    rows.map(renderRow).join('\n\n'),
    '=== END SCORED CASES ===',
    '',
    `Reply with the COMPLETE new SKILL.md between the line ${BEGIN_MARKER} and the line ${END_MARKER}.`,
    'Write the whole document: no "(unchanged)", no ellipsis, nothing outside the markers.',
  ].join('\n');
}

export type Extraction = { ok: true; markdown: string } | { ok: false; reason: string };

const frontmatterName = (md: string): string | null => {
  const fm = md.match(/^---\n([\s\S]*?)\n---/);
  const line = fm?.[1].match(/^name:\s*["']?([^"'\n]+?)["']?\s*$/m);
  return line ? line[1] : null;
};

/** Take the candidate out of the teacher's reply, refusing anything incomplete or renamed. */
export function extractCandidate(reply: string, expectedName: string | null): Extraction {
  const begin = reply.indexOf(BEGIN_MARKER);
  const end = reply.lastIndexOf(END_MARKER);
  if (begin === -1) return { ok: false, reason: 'no begin marker' };
  if (end === -1 || end < begin) return { ok: false, reason: 'no end marker: the reply was cut off' };
  const markdown = reply.slice(begin + BEGIN_MARKER.length, end).trim();
  if (markdown === '') return { ok: false, reason: 'empty candidate' };
  if (expectedName !== null && frontmatterName(markdown) !== expectedName) {
    return { ok: false, reason: `frontmatter name is not '${expectedName}'` };
  }
  return { ok: true, markdown: `${markdown}\n` };
}

export { frontmatterName };
