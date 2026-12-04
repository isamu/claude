/**
 * GEPA's selection rules, with no I/O.
 *
 * Scores are per training item, so a candidate that is best on even ONE item stays a possible parent.
 * That is what keeps the search from collapsing onto whichever candidate has the best average early.
 */

export type ScoreVector = readonly number[];

/** For each candidate on the front, how many items it is (jointly) best on. */
export function paretoFront(scores: ReadonlyMap<string, ScoreVector>): Map<string, number> {
  const entries = [...scores.entries()];
  const itemCount = entries.reduce((n, [, v]) => Math.max(n, v.length), 0);
  const wins = new Map<string, number>();
  Array.from({ length: itemCount }, (_, item) => item).forEach((item) => {
    const best = entries.reduce((m, [, v]) => Math.max(m, v[item] ?? 0), Number.NEGATIVE_INFINITY);
    entries.filter(([, v]) => (v[item] ?? 0) === best).forEach(([id]) => wins.set(id, (wins.get(id) ?? 0) + 1));
  });
  return wins;
}

/** Pick a parent with probability proportional to its wins. `draw` is in [0,1). */
export function pickParent(front: ReadonlyMap<string, number>, draw: number): string {
  const entries = [...front.entries()].sort(([a], [b]) => (a < b ? -1 : 1));
  if (entries.length === 0) throw new Error('pickParent: empty front');
  const total = entries.reduce((n, [, w]) => n + w, 0);
  const target = draw * total;
  const picked = entries.reduce<{ acc: number; id: string | null }>(
    (state, [id, w]) => (state.id === null && state.acc + w > target ? { acc: state.acc + w, id } : { acc: state.acc + w, id: state.id }),
    { acc: 0, id: null },
  );
  return picked.id ?? entries[entries.length - 1][0];
}

const sum = (v: ScoreVector): number => v.reduce((a, b) => a + b, 0);

/** A child earns a full evaluation only by strictly beating its parent on the same minibatch. */
export const childImproves = (child: ScoreVector, parent: ScoreVector): boolean => sum(child) > sum(parent);

/** Ids ordered by mean score, best first; ties broken by id so a rerun picks the same ones. */
export function rankByMean(scores: ReadonlyMap<string, ScoreVector>): string[] {
  const mean = (v: ScoreVector) => (v.length === 0 ? 0 : sum(v) / v.length);
  return [...scores.entries()].sort(([a, va], [b, vb]) => mean(vb) - mean(va) || (a < b ? -1 : 1)).map(([id]) => id);
}

/** Means of a few scores carry float noise: 0.55 - 0.5 is a hair over 0.05, and a lift AT the margin is not past it. */
const MARGIN_TOLERANCE = 1e-9;

export type FinalChoice = { adopt: true; id: string; margin: number } | { adopt: false; reason: string };

/**
 * Adopt a candidate only if it beats the ORIGINAL on held-out items by more than `minMargin`.
 * A tie or a smaller lift keeps the original: on a handful of items, noise is that large.
 */
export function chooseFinal(heldOutMeans: ReadonlyMap<string, number>, baselineId: string, minMargin: number): FinalChoice {
  const baseline = heldOutMeans.get(baselineId);
  if (baseline === undefined) return { adopt: false, reason: 'the original was not scored on the held-out items' };
  const [bestId, bestMean] = [...heldOutMeans.entries()]
    .filter(([id]) => id !== baselineId)
    .sort(([a, x], [b, y]) => y - x || (a < b ? -1 : 1))[0] ?? [null, Number.NEGATIVE_INFINITY];
  if (bestId === null) return { adopt: false, reason: 'no candidate besides the original reached the held-out check' };
  const margin = bestMean - baseline;
  return margin > minMargin + MARGIN_TOLERANCE ? { adopt: true, id: bestId, margin } : { adopt: false, reason: `best candidate beat the original by ${margin.toFixed(3)}, not more than ${minMargin}` };
}

/** Deterministic [0,1) stream from a string seed (mulberry32), so a run can be repeated. */
export function seededRandom(seed: string): () => number {
  let state = [...seed].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 2654435761) >>> 0, 1779033703);
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** `size` distinct indices out of `n`, drawn from `random`. */
export function sampleIndices(n: number, size: number, random: () => number): number[] {
  const pool = Array.from({ length: n }, (_, i) => i);
  const take = Math.min(size, n);
  return Array.from({ length: take }, () => pool.splice(Math.floor(random() * pool.length), 1)[0]);
}
