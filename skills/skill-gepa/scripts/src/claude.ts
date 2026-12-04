import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileP = promisify(execFile);
const MAX_BUFFER_BYTES = 64 * 1024 * 1024;

export type ClaudeReply = { text: string; costUsd: number; turns: number };

/** Total spend across every call in the run; a call that would start past the cap is refused. */
export class Budget {
  private spentUsd = 0;
  constructor(readonly capUsd: number) {}
  get spent(): number {
    return this.spentUsd;
  }
  charge(usd: number): void {
    this.spentUsd += usd;
  }
  assertRoom(): void {
    if (this.spentUsd >= this.capUsd) {
      throw new BudgetExceeded(`spend cap $${this.capUsd.toFixed(2)} reached ($${this.spentUsd.toFixed(2)} spent)`);
    }
  }
}

export class BudgetExceeded extends Error {}

const readNumber = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

function parseReply(stdout: string): ClaudeReply {
  try {
    const parsed: unknown = JSON.parse(stdout);
    if (typeof parsed !== 'object' || parsed === null) return { text: '', costUsd: 0, turns: 0 };
    const record: Record<string, unknown> = { ...parsed };
    return {
      text: typeof record.result === 'string' ? record.result : '',
      costUsd: readNumber(record.total_cost_usd),
      turns: readNumber(record.num_turns),
    };
  } catch {
    return { text: '', costUsd: 0, turns: 0 };
  }
}

/** One `claude -p` call, JSON output, charged to the budget. A failed call returns an empty reply, not a throw. */
export async function runClaude(args: readonly string[], opts: { cwd: string; timeoutMs: number; budget: Budget }): Promise<ClaudeReply> {
  opts.budget.assertRoom();
  try {
    const { stdout } = await execFileP('claude', ['-p', '--output-format', 'json', '--no-session-persistence', ...args], {
      cwd: opts.cwd,
      timeout: opts.timeoutMs,
      maxBuffer: MAX_BUFFER_BYTES,
    });
    const reply = parseReply(stdout);
    opts.budget.charge(reply.costUsd);
    return reply;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    process.stderr.write(`[skill-gepa] claude -p failed in ${opts.cwd}: ${message.slice(0, 300)}\n`);
    return { text: '', costUsd: 0, turns: 0 };
  }
}
