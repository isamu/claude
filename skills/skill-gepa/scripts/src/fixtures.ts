import { parseAllDocuments } from 'yaml';

/** One fixture, normalised from the formats found in skill `tests/fixtures/*.yaml`. */
export type Fixture = {
  id: string;
  description: string;
  input: string;
  mustContain: string[];
  mustNotContain: string[];
};

export type FixtureVerdict = { usable: true; fixture: Fixture } | { usable: false; id: string; reason: string };

const PLACEHOLDER = /\bTODO\b/;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const asText = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

const asStrings = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string' && v.trim() !== '') : [];

/** `inputs:` is a map of named inputs; render it as labelled blocks so the student sees every one. */
function renderInputs(inputs: Record<string, unknown>): string {
  return Object.entries(inputs)
    .map(([name, value]) => `${name}:\n${typeof value === 'string' ? value.trim() : JSON.stringify(value)}`)
    .join('\n\n');
}

function readInput(doc: Record<string, unknown>): string {
  if (isRecord(doc.inputs)) return renderInputs(doc.inputs);
  return asText(doc.input);
}

function readMustContain(doc: Record<string, unknown>): string[] {
  const nested = isRecord(doc.expected) ? asStrings(doc.expected.contains) : [];
  return [...asStrings(doc.expected_output_contains), ...nested];
}

function placeholderReason(fixture: Fixture): string | null {
  if (fixture.input === '') return 'no input';
  if (PLACEHOLDER.test(fixture.input)) return 'input is a TODO placeholder';
  if (fixture.mustContain.some((s) => PLACEHOLDER.test(s))) return 'expected text is a TODO placeholder';
  const describes = fixture.description !== '' && !PLACEHOLDER.test(fixture.description);
  if (fixture.mustContain.length === 0 && !describes) return 'nothing to score against: no expected text and no description';
  return null;
}

/** Classify one parsed YAML document. A fixture is usable only if something real can be scored. */
export function classifyFixture(doc: unknown, fallbackId: string): FixtureVerdict {
  if (!isRecord(doc)) return { usable: false, id: fallbackId, reason: 'not a mapping' };
  const fixture: Fixture = {
    id: asText(doc.name) || fallbackId,
    description: asText(doc.description),
    input: readInput(doc),
    mustContain: readMustContain(doc),
    mustNotContain: asStrings(doc.must_not_contain),
  };
  const reason = placeholderReason(fixture);
  return reason === null ? { usable: true, fixture } : { usable: false, id: fixture.id, reason };
}

/** Parse one fixture file's text; a file may hold several `---` documents. */
export function parseFixtureFile(text: string, fileId: string): FixtureVerdict[] {
  const docs = parseAllDocuments(text).map((d) => d.toJS());
  const present = docs.filter((d) => d !== null && d !== undefined);
  return present.map((doc, i) => classifyFixture(doc, present.length > 1 ? `${fileId}#${i + 1}` : fileId));
}
