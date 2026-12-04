import type { Fixture } from './fixtures.js';
import { candidateHash } from './evaluate.js';
import { childImproves, paretoFront, pickParent, sampleIndices } from './selection.js';
import type { ReflectionRow } from './teacher.js';

export type GepaDeps = {
  /** Score one candidate on one fixture. Called at most once per (candidate, fixture): results are cached. */
  scoreCase: (candidateMd: string, fixture: Fixture) => Promise<ReflectionRow>;
  /** Ask the teacher for a child; null when the reply was unusable (cut off, renamed, empty). */
  propose: (parentMd: string, rows: readonly ReflectionRow[]) => Promise<string | null>;
  random: () => number;
  log: (line: string) => void;
  /** Checked before every iteration; true stops the loop (spend cap reached). */
  outOfBudget: () => boolean;
};

export type GepaSettings = { maxMetricCalls: number; minibatchSize: number; maxIterations: number };

/** Consecutive unusable teacher replies before the run stops: the teacher is not going to recover. */
export const MAX_CONSECUTIVE_UNUSABLE = 3;

export type Pool = { texts: Map<string, string>; trainScores: Map<string, number[]>; metricCalls: number; stoppedBecause: string };

const cacheKey = (id: string, fixture: Fixture) => `${id}::${fixture.id}`;

function makeScorer(deps: GepaDeps, pool: Pool) {
  const cache = new Map<string, ReflectionRow>();
  return async (id: string, fixture: Fixture): Promise<ReflectionRow> => {
    const key = cacheKey(id, fixture);
    const hit = cache.get(key);
    if (hit) return hit;
    const row = await deps.scoreCase(pool.texts.get(id) ?? '', fixture);
    pool.metricCalls += 1;
    cache.set(key, row);
    return row;
  };
}

async function scoreAll(score: (id: string, f: Fixture) => Promise<ReflectionRow>, id: string, fixtures: readonly Fixture[]): Promise<ReflectionRow[]> {
  const rows: ReflectionRow[] = [];
  for (const fixture of fixtures) rows.push(await score(id, fixture));
  return rows;
}

/** One GEPA step: parent from the front, reflect on a minibatch, keep the child only if it beats it there. False = unusable reply. */
async function step(deps: GepaDeps, settings: GepaSettings, pool: Pool, train: readonly Fixture[], score: (id: string, f: Fixture) => Promise<ReflectionRow>): Promise<boolean> {
  const parentId = pickParent(paretoFront(pool.trainScores), deps.random());
  const batch = sampleIndices(train.length, settings.minibatchSize, deps.random).map((i) => train[i]);
  const parentRows = await scoreAll(score, parentId, batch);
  const childMd = await deps.propose(pool.texts.get(parentId) ?? '', parentRows);
  if (childMd === null) {
    deps.log(`  parent ${parentId}: teacher reply unusable, skipped`);
    return false;
  }
  const childId = candidateHash(childMd);
  if (pool.texts.has(childId)) {
    deps.log(`  parent ${parentId}: child ${childId} already in the pool`);
    return true;
  }
  pool.texts.set(childId, childMd);
  const childRows = await scoreAll(score, childId, batch);
  const better = childImproves(childRows.map((r) => r.score), parentRows.map((r) => r.score));
  deps.log(`  parent ${parentId} -> child ${childId} on minibatch: ${better ? 'better, scoring on all training items' : 'not better, dropped'}`);
  if (!better) {
    pool.texts.delete(childId);
    return true;
  }
  pool.trainScores.set(childId, (await scoreAll(score, childId, train)).map((r) => r.score));
  return true;
}

function stopReason(deps: GepaDeps, settings: GepaSettings, pool: Pool, iteration: number, unusableRun: number): string | null {
  if (pool.metricCalls >= settings.maxMetricCalls) return 'metric-call budget used';
  if (iteration >= settings.maxIterations) return 'iteration cap reached';
  if (unusableRun >= MAX_CONSECUTIVE_UNUSABLE) return 'teacher replies kept coming back unusable';
  if (deps.outOfBudget()) return 'spend cap reached';
  return null;
}

/** Run GEPA from the original skill until the metric-call budget or the spend cap runs out. */
export async function runGepa(deps: GepaDeps, settings: GepaSettings, originalMd: string, train: readonly Fixture[]): Promise<Pool> {
  const originalId = candidateHash(originalMd);
  const pool: Pool = { texts: new Map([[originalId, originalMd]]), trainScores: new Map(), metricCalls: 0, stoppedBecause: '' };
  const score = makeScorer(deps, pool);
  pool.trainScores.set(originalId, (await scoreAll(score, originalId, train)).map((r) => r.score));
  const loop = async (iteration: number, unusableRun: number): Promise<Pool> => {
    const reason = stopReason(deps, settings, pool, iteration, unusableRun);
    if (reason !== null) return { ...pool, stoppedBecause: reason };
    // A failure mid-step (the spend cap tripping inside a call, most often) ends the run but keeps the pool.
    const outcome = await step(deps, settings, pool, train, score).catch((err: unknown) => (err instanceof Error ? err : new Error(String(err))));
    if (outcome instanceof Error) return { ...pool, stoppedBecause: `stopped by an error: ${outcome.message}` };
    return loop(iteration + 1, outcome ? 0 : unusableRun + 1);
  };
  return loop(0, 0);
}
