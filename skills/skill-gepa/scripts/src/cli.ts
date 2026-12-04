import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';

import type { CliArgs } from './args.js';
import { parseArgs } from './args.js';
import { Budget, runClaude } from './claude.js';
import type { EvalSettings } from './evaluate.js';
import { candidateHash, scoreCandidate, scoreCase } from './evaluate.js';
import type { Fixture, FixtureVerdict } from './fixtures.js';
import { parseFixtureFile } from './fixtures.js';
import type { Pool } from './gepa.js';
import { runGepa } from './gepa.js';
import { mean } from './score.js';
import type { FinalChoice } from './selection.js';
import { chooseFinal, rankByMean, seededRandom } from './selection.js';
import { MIN_USABLE_FIXTURES, splitFixtures } from './split.js';
import type { ReflectionRow } from './teacher.js';
import { buildTeacherPrompt, extractCandidate, frontmatterName } from './teacher.js';

const STUDENT_TIMEOUT_MS = 600_000;
const EXIT_NOT_ENOUGH_FIXTURES = 2;
/** The search stops at this share of the spend cap, so the held-out check that decides the result can still run. */
const SEARCH_SHARE_OF_BUDGET = 0.7;
const log = (line: string): void => {
  process.stdout.write(`${line}\n`);
};

async function loadFixtures(dir: string): Promise<FixtureVerdict[]> {
  const files = (await readdir(dir).catch(() => [])).filter((f) => /\.ya?ml$/.test(f)).sort();
  const perFile = await Promise.all(files.map(async (f) => parseFixtureFile(await readFile(path.join(dir, f), 'utf8'), f.replace(/\.ya?ml$/, ''))));
  return perFile.flat();
}

const usableOf = (verdicts: readonly FixtureVerdict[]): Fixture[] => verdicts.flatMap((v) => (v.usable ? [v.fixture] : []));

function printPlan(args: CliArgs, verdicts: readonly FixtureVerdict[], split: { train: Fixture[]; validation: Fixture[] }): void {
  log(`skill:     ${args.skillFile}`);
  log(`fixtures:  ${args.fixturesDir}`);
  verdicts.forEach((v) => log(v.usable ? `  usable    ${v.fixture.id}` : `  skipped   ${v.id}: ${v.reason}`));
  log(`split:     ${split.train.length} to learn from, ${split.validation.length} held out to choose with`);
  log(`models:    student ${args.student}, judge ${args.judge}, teacher ${args.teacher}`);
  log(`limits:    ${args.maxMetricCalls} scored cases, ${args.maxIterations} teacher rounds, spend cap $${args.maxUsd} (per call $${args.perCallUsd})`);
  log(`output:    ${args.outDir}  (the original SKILL.md is never written)`);
}

function makeSettings(args: CliArgs, budget: Budget): EvalSettings {
  return {
    workDir: args.outDir,
    models: { student: args.student, judge: args.judge, teacher: args.teacher },
    budget,
    studentTimeoutMs: STUDENT_TIMEOUT_MS,
    perCallCapUsd: args.perCallUsd,
  };
}

function makePropose(settings: EvalSettings, expectedName: string | null) {
  return async (parentMd: string, rows: readonly ReflectionRow[]): Promise<string | null> => {
    const reply = await runClaude(
      ['--model', settings.models.teacher, '--disable-slash-commands', '--tools', '', '--max-budget-usd', String(settings.perCallCapUsd), buildTeacherPrompt(parentMd, rows)],
      { cwd: settings.workDir, timeoutMs: STUDENT_TIMEOUT_MS, budget: settings.budget },
    );
    const extracted = extractCandidate(reply.text, expectedName);
    if (!extracted.ok) log(`  teacher reply refused: ${extracted.reason}`);
    return extracted.ok ? extracted.markdown : null;
  };
}

type HeldOut = { means: Map<string, number>; rows: Map<string, ReflectionRow[]> };

/** Score the original and the best few candidates on the items GEPA never saw. */
async function scoreHeldOut(settings: EvalSettings, pool: Pool, originalId: string, validation: readonly Fixture[], finalists: number): Promise<HeldOut> {
  const ids = [originalId, ...rankByMean(pool.trainScores).filter((id) => id !== originalId).slice(0, finalists)];
  const means = new Map<string, number>();
  const rows = new Map<string, ReflectionRow[]>();
  for (const id of ids) {
    const scored = await scoreCandidate(settings, pool.texts.get(id) ?? '', validation).catch((err: unknown) => {
      log(`  held-out scoring of ${id} stopped: ${err instanceof Error ? err.message : String(err)}`);
      return null;
    });
    if (scored === null) break;
    rows.set(id, scored);
    means.set(id, mean(scored.map((r) => r.score)));
  }
  return { means, rows };
}

function reportMarkdown(args: CliArgs, pool: Pool, originalId: string, heldOut: HeldOut, choice: FinalChoice, spentUsd: number): string {
  const lines = [
    `# skill-gepa report: ${path.basename(path.dirname(args.skillFile))}`,
    '',
    `- Stopped because: ${pool.stoppedBecause || 'finished'}`,
    `- Scored cases: ${pool.metricCalls}; spend: $${spentUsd.toFixed(2)} of $${args.maxUsd}`,
    `- Verdict: ${choice.adopt ? `ADOPT ${choice.id} (held-out lift ${choice.margin.toFixed(3)})` : `KEEP THE ORIGINAL — ${choice.reason}`}`,
    '',
    '| candidate | held-out mean | training mean | lines |',
    '|---|---:|---:|---:|',
    ...[...heldOut.means.entries()].map(([id, m]) => {
      const text = pool.texts.get(id) ?? '';
      return `| ${id}${id === originalId ? ' (original)' : ''} | ${m.toFixed(3)} | ${mean(pool.trainScores.get(id) ?? []).toFixed(3)} | ${text.split('\n').length} |`;
    }),
    '',
    'Held-out cases are few: read the lift as a direction, not a measurement, and re-run before trusting a small one.',
  ];
  return `${lines.join('\n')}\n`;
}

async function writeResults(args: CliArgs, pool: Pool, originalId: string, heldOut: HeldOut, choice: FinalChoice, spentUsd: number): Promise<void> {
  const finalistDir = path.join(args.outDir, 'finalists');
  await mkdir(finalistDir, { recursive: true });
  await Promise.all([...heldOut.means.keys()].map((id) => writeFile(path.join(finalistDir, `${id}.md`), pool.texts.get(id) ?? '', 'utf8')));
  if (choice.adopt) await writeFile(path.join(args.outDir, 'best.SKILL.md'), pool.texts.get(choice.id) ?? '', 'utf8');
  const json = { args, stoppedBecause: pool.stoppedBecause, metricCalls: pool.metricCalls, spentUsd, choice, heldOut: Object.fromEntries(heldOut.rows), trainScores: Object.fromEntries(pool.trainScores) };
  await writeFile(path.join(args.outDir, 'report.json'), `${JSON.stringify(json, null, 2)}\n`, 'utf8');
  await writeFile(path.join(args.outDir, 'report.md'), reportMarkdown(args, pool, originalId, heldOut, choice, spentUsd), 'utf8');
}

async function tune(args: CliArgs, originalMd: string, split: { train: Fixture[]; validation: Fixture[] }): Promise<void> {
  await mkdir(args.outDir, { recursive: true });
  const budget = new Budget(args.maxUsd);
  const settings = makeSettings(args, budget);
  const originalId = candidateHash(originalMd);
  const deps = {
    scoreCase: (md: string, fixture: Fixture) => scoreCase(settings, md, fixture),
    propose: makePropose(settings, frontmatterName(originalMd)),
    random: seededRandom(args.seed),
    log,
    outOfBudget: () => budget.spent >= budget.capUsd * SEARCH_SHARE_OF_BUDGET,
  };
  const pool = await runGepa(deps, { maxMetricCalls: args.maxMetricCalls, minibatchSize: args.minibatch, maxIterations: args.maxIterations }, originalMd, split.train);
  log(`search stopped: ${pool.stoppedBecause}`);
  const heldOut = await scoreHeldOut(settings, pool, originalId, split.validation, args.finalists);
  const choice = chooseFinal(heldOut.means, originalId, args.minMargin);
  await writeResults(args, pool, originalId, heldOut, choice, budget.spent);
  log(`report: ${path.join(args.outDir, 'report.md')}`);
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2), new Date());
  const originalMd = await readFile(args.skillFile, 'utf8');
  const verdicts = await loadFixtures(args.fixturesDir);
  const usable = usableOf(verdicts);
  const split = splitFixtures(usable, args.seed);
  printPlan(args, verdicts, split);
  if (usable.length < MIN_USABLE_FIXTURES) {
    log(`\nNOT ENOUGH FIXTURES: ${usable.length} usable, ${MIN_USABLE_FIXTURES} needed. Write more with the skill-fixtures skill first.`);
    process.exit(EXIT_NOT_ENOUGH_FIXTURES);
  }
  if (!args.yes) return log('\nPlan only. Re-run with --yes to spend money on it.');
  await tune(args, originalMd, split);
}

main().catch((err: unknown) => {
  process.stderr.write(`[skill-gepa] ${err instanceof Error ? err.message : String(err)}\n`);
  process.exit(1);
});
