import { homedir } from 'node:os';
import path from 'node:path';

export type CliArgs = {
  skillFile: string;
  fixturesDir: string;
  outDir: string;
  maxMetricCalls: number;
  minibatch: number;
  maxIterations: number;
  maxUsd: number;
  perCallUsd: number;
  minMargin: number;
  finalists: number;
  student: string;
  teacher: string;
  judge: string;
  seed: string;
  yes: boolean;
};

export const DEFAULTS = {
  maxMetricCalls: 40,
  minibatch: 3,
  maxIterations: 20,
  maxUsd: 15,
  perCallUsd: 2,
  minMargin: 0.05,
  finalists: 3,
  student: 'sonnet',
  teacher: 'opus',
  judge: 'sonnet',
} as const;

const NUMERIC = new Map<string, keyof CliArgs>([
  ['--max-metric-calls', 'maxMetricCalls'],
  ['--minibatch', 'minibatch'],
  ['--max-iterations', 'maxIterations'],
  ['--max-usd', 'maxUsd'],
  ['--per-call-usd', 'perCallUsd'],
  ['--min-margin', 'minMargin'],
  ['--finalists', 'finalists'],
]);
const TEXT = new Map<string, keyof CliArgs>([
  ['--skill', 'skillFile'],
  ['--fixtures', 'fixturesDir'],
  ['--out', 'outDir'],
  ['--student', 'student'],
  ['--teacher', 'teacher'],
  ['--judge', 'judge'],
  ['--seed', 'seed'],
]);

const stamp = (now: Date): string => now.toISOString().replace(/[-:]/g, '').replace(/\..*$/, '').replace('T', '-');

/** A path to SKILL.md or to the folder holding it; both name the same skill. */
const skillFileOf = (p: string): string => (path.basename(p) === 'SKILL.md' ? path.resolve(p) : path.resolve(p, 'SKILL.md'));

function readPairs(argv: readonly string[]): { values: Map<keyof CliArgs, string>; yes: boolean } {
  const values = new Map<keyof CliArgs, string>();
  const yes = argv.includes('--yes');
  argv.forEach((flag, i) => {
    const key = NUMERIC.get(flag) ?? TEXT.get(flag);
    if (key === undefined) return;
    const value = argv[i + 1];
    if (value === undefined || value.startsWith('--')) throw new Error(`${flag} needs a value`);
    values.set(key, value);
  });
  return { values, yes };
}

function numberOf(values: Map<keyof CliArgs, string>, key: keyof CliArgs, fallback: number): number {
  const raw = values.get(key);
  if (raw === undefined) return fallback;
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) throw new Error(`--${String(key)} must be a positive number, got '${raw}'`);
  return n;
}

export function parseArgs(argv: readonly string[], now: Date): CliArgs {
  const { values, yes } = readPairs(argv);
  const skill = values.get('skillFile');
  if (skill === undefined) throw new Error('--skill <path to SKILL.md or its folder> is required');
  const skillFile = skillFileOf(skill);
  const name = path.basename(path.dirname(skillFile));
  const num = (key: keyof CliArgs, fallback: number) => numberOf(values, key, fallback);
  return {
    skillFile,
    fixturesDir: path.resolve(values.get('fixturesDir') ?? path.join(path.dirname(skillFile), 'tests', 'fixtures')),
    outDir: path.resolve(values.get('outDir') ?? path.join(homedir(), '.cache', 'skill-gepa', `${name}-${stamp(now)}`)),
    maxMetricCalls: num('maxMetricCalls', DEFAULTS.maxMetricCalls),
    minibatch: num('minibatch', DEFAULTS.minibatch),
    maxIterations: num('maxIterations', DEFAULTS.maxIterations),
    maxUsd: num('maxUsd', DEFAULTS.maxUsd),
    perCallUsd: num('perCallUsd', DEFAULTS.perCallUsd),
    minMargin: num('minMargin', DEFAULTS.minMargin),
    finalists: num('finalists', DEFAULTS.finalists),
    student: values.get('student') ?? DEFAULTS.student,
    teacher: values.get('teacher') ?? DEFAULTS.teacher,
    judge: values.get('judge') ?? DEFAULTS.judge,
    seed: values.get('seed') ?? name,
    yes,
  };
}
