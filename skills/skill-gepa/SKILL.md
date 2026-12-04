---
name: skill-gepa
description: Improve one Claude Code skill (a SKILL.md) with GEPA reflective prompt evolution — run the skill on its test fixtures, score each output (expected text + an LLM judge), let a teacher model rewrite the skill from the low-scoring cases, keep only rewrites that beat their parent, and pick the winner on held-out fixtures it never trained on. Writes candidates and a report to a separate folder and never overwrites the skill. Use when the user asks to "GEPAで改善", tune, optimise, shorten or harden a skill, or asks whether a rewritten skill is actually better. Needs at least 4 usable fixtures; when there are fewer, run skill-fixtures first.
---

# skill-gepa — evolve a skill against its fixtures, choose on held-out ones

The engine is in `scripts/` (TypeScript, run with `tsx`). This page is how to drive it and how to
read what comes back.

## 0. Before anything costs money

1. **Find the skill and its fixtures.** The skill is a folder holding `SKILL.md`. Fixtures default to
   `<skill>/tests/fixtures/*.yaml`; `--fixtures <dir>` points elsewhere.
2. **Install once:** `cd ~/.claude/skills/skill-gepa/scripts && yarn install`.
3. **Print the plan** (spends nothing):

   ```bash
   cd ~/.claude/skills/skill-gepa/scripts && yarn -s tune --skill <path to the skill folder>
   ```

   It lists every fixture as `usable` or `skipped: <reason>`, the train / held-out split, models,
   limits and the output folder.
4. **Exit 2 = not enough usable fixtures.** Stop and run the **skill-fixtures** skill. Never pad the
   set with placeholders to get past the check — a fixture that says `TODO` scores nothing, and the
   tuner refuses it for that reason.
5. **Show the plan to the user and get a yes, including the spend cap.** Every scored case is a
   student call plus a judge call, and every teacher round is one more call.

## 1. Run

```bash
yarn -s tune --skill <skill folder> --yes [options]
```

| option | default | what it does |
|---|---|---|
| `--fixtures <dir>` | `<skill>/tests/fixtures` | where the YAML fixtures are |
| `--out <dir>` | `~/.cache/skill-gepa/<name>-<timestamp>` | everything the run writes |
| `--student` / `--judge` / `--teacher` | `sonnet` / `sonnet` / `opus` | `claude --model` aliases for each role |
| `--max-usd` | 15 | total spend cap; the search stops at 70% of it so the held-out check can still run |
| `--per-call-usd` | 2 | `--max-budget-usd` for each single call |
| `--max-metric-calls` | 40 | scored (candidate, fixture) cases during the search |
| `--max-iterations` | 20 | teacher rounds |
| `--minibatch` | 3 | fixtures shown to the teacher per round |
| `--finalists` | 3 | best training candidates re-scored on held-out fixtures |
| `--min-margin` | 0.05 | held-out lift needed to adopt a candidate over the original |
| `--seed` | skill name | fixes the split and parent sampling, so a run can be repeated |

A run takes minutes, not seconds: each case is a full `claude -p` session. Run it in the background
and read `report.md` when it ends.

## 2. What happens

1. Usable fixtures are split by a seeded hash into a **training** part (about 2/3) and a
   **held-out** part. The held-out part is never shown to the teacher.
2. The original is scored on every training fixture. The **student** gets the candidate as an
   appended system prompt (`--append-system-prompt-file`), with slash commands disabled so the
   installed copy of the same skill cannot answer instead, and runs in a scratch `sandbox/`.
3. Each case's score is in [0,1]. It is the mean of two parts: the share of expected strings found
   (case-insensitive), and the **judge's** score against the fixture's description. A string the
   fixture says must not appear makes the score 0.
4. Each round:
   - Pick a parent from the Pareto front, weighted by how many training fixtures it is best on.
   - The **teacher** sees the parent and its minibatch outputs with feedback, and writes a whole
     new SKILL.md between markers.
   - A cut-off, empty or renamed reply is refused.
   - The child is scored on the same minibatch. It joins the pool only if it strictly beats the
     parent there; it is then scored on every training fixture.
5. The search stops on any of: the metric-call limit, the iteration limit, three unusable teacher
   replies in a row, the spend share, or an error. **The pool survives an error.**
6. The original and the top `--finalists` are scored on the held-out fixtures. A candidate is
   adopted only if it beats the **original** there by more than `--min-margin`.

## 3. Read the result

`<out>/report.md` gives:
- the verdict
- why the search stopped
- the spend
- a table of held-out mean, training mean and line count per finalist

The other files in `<out>/`:

| file | what it is |
|---|---|
| `best.SKILL.md` | only when a candidate was adopted |
| `finalists/<id>.md` | every candidate that reached the held-out check, original included |
| `report.json` | every held-out case, with its output, score and feedback, plus the training scores |
| `candidates/` | every candidate the student ran |

How to report it to the user:

- **Say the verdict and the held-out numbers, then the caveat.** With a handful of held-out
  fixtures, one case moves the mean a lot. A lift is a direction, not a measurement. Before anyone
  relies on a small one, re-run it with another `--seed`.
- **A training mean far above the held-out mean is overfitting to the fixtures**, not an
  improvement. Say so.
- **Read `best.SKILL.md` before proposing it.** Check that it still does the skill's job rather than
  only gaming the fixtures. Examples: echoing expected strings verbatim, or dropping a section that
  no fixture covers.
- **"Keep the original" is a valid outcome.** Report it plainly.

## 4. Adopting a candidate

The tool never writes the skill. To adopt, show the user the diff (`diff <skill>/SKILL.md
<out>/best.SKILL.md`), and copy it over only after they say so. If the skill lives in a git
repository, that is a normal change there: a branch and a PR, following that repository's rules.

## Limits worth stating

- **Only the body is tested, not triggering.** The candidate is injected directly, so whether its
  `description` makes Claude pick the skill is not measured. The teacher is told to keep the `name`;
  treat any `description` change it made as unverified.
- **Fixtures are the ceiling.** GEPA optimises exactly what the fixtures and the judge reward. Thin
  fixtures produce a skill that is good at thin fixtures. Improve them with **skill-fixtures**.
- **The student runs with `--dangerously-skip-permissions`** in `<out>/sandbox`, because a skill
  that writes files cannot be scored otherwise. Do not tune a skill whose job is destructive outside
  its working directory (deploys, pushes, deletes) this way.
- **Cost is reported by `claude -p`** (`total_cost_usd`). On a subscription that figure is an
  equivalent, not a charge, but it is still what the caps are measured in.

## Developing the engine

```bash
cd ~/.claude/skills/skill-gepa/scripts && yarn typecheck && yarn test
```

The pure rules each have their own file and tests:
- `fixtures.ts`, `score.ts`, `split.ts`, `teacher.ts`, `selection.ts`
- `gepa.ts`, which is tested with fake scorers

The I/O sits apart:
- `claude.ts`, `evaluate.ts`, `cli.ts`
