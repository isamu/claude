import { createHash } from 'node:crypto';

/** Fewer than this and a held-out set cannot say anything; the CLI refuses to tune. */
export const MIN_USABLE_FIXTURES = 4;
const VALIDATION_SHARE = 1 / 3;

const rank = (id: string, seed: string): string => createHash('sha256').update(`${seed}:${id}`).digest('hex');

/**
 * Deterministic train / held-out split by id.
 *
 * Candidates are SELECTED on the held-out part, never on the part GEPA learned from — selecting on the
 * training set rewards memorising it. At least one item lands on each side once there are two.
 */
export function splitFixtures<T extends { id: string }>(items: readonly T[], seed: string): { train: T[]; validation: T[] } {
  const ordered = [...items].sort((a, b) => (rank(a.id, seed) < rank(b.id, seed) ? -1 : 1));
  if (ordered.length < 2) return { train: ordered, validation: [] };
  const validationSize = Math.min(ordered.length - 1, Math.round(ordered.length * VALIDATION_SHARE));
  return { validation: ordered.slice(0, validationSize), train: ordered.slice(validationSize) };
}
