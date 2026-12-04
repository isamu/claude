import type { Fixture } from './fixtures.js';

export type MechanicalScore = {
  /** Share of `mustContain` found, or null when the fixture names none. */
  containsFraction: number | null;
  missing: string[];
  forbiddenFound: string[];
};

/** Case-insensitive, because fixtures are written by hand and the casing of a key word is not the point. */
const includes = (haystack: string, needle: string): boolean => haystack.toLowerCase().includes(needle.toLowerCase());

export function scoreMechanically(output: string, fixture: Fixture): MechanicalScore {
  const missing = fixture.mustContain.filter((s) => !includes(output, s));
  const forbiddenFound = fixture.mustNotContain.filter((s) => includes(output, s));
  const containsFraction =
    fixture.mustContain.length === 0 ? null : (fixture.mustContain.length - missing.length) / fixture.mustContain.length;
  return { containsFraction, missing, forbiddenFound };
}

/**
 * One score in [0,1] for GEPA.
 *
 * A forbidden string zeroes the case: it is the fixture saying "this output is wrong whatever else it got
 * right". Otherwise the mechanical share and the judge are averaged, so neither alone can carry a candidate.
 */
export function combineScore(mechanical: MechanicalScore, judgeScore: number | null): number {
  if (mechanical.forbiddenFound.length > 0) return 0;
  const parts = [mechanical.containsFraction, judgeScore].filter((v): v is number => v !== null);
  if (parts.length === 0) return 0;
  return clamp01(parts.reduce((a, b) => a + b, 0) / parts.length);
}

export const clamp01 = (n: number): number => (Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0);

/** The judge answers `{"score": <0..1>, "reason": "..."}`; anything else is no judgement, not a zero. */
export function parseJudgeReply(text: string): { score: number; reason: string } | null {
  const match = text.match(/\{[\s\S]*\}/);
  if (!match) return null;
  try {
    const parsed: unknown = JSON.parse(match[0]);
    if (typeof parsed !== 'object' || parsed === null || !('score' in parsed)) return null;
    const score = Number(parsed.score);
    if (!Number.isFinite(score)) return null;
    const reason = 'reason' in parsed && typeof parsed.reason === 'string' ? parsed.reason : '';
    return { score: clamp01(score), reason };
  } catch {
    return null;
  }
}

export const mean = (xs: readonly number[]): number => (xs.length === 0 ? 0 : xs.reduce((a, b) => a + b, 0) / xs.length);
