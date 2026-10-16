---
name: auto-drive
description: Drive one GitHub issue all the way to a merged PR — read it, ask every open question in ONE batch up front, then run without stopping through plan, implementation, verification, PR, Codex cross-review, CI and merge, and finish with the issue comment, branch cleanup and plan tidy. Works for bugs and features alike. Use when the user says "/auto-drive 3067", "issue -> pr - reviewまで全部回して", "このissue最後までやって", or pastes an issue URL asking for the whole flow. Stops before merge only when something genuinely needs a human to test or decide.
---

# Auto Drive — one issue, start to merge

The user hands over an issue and expects to be asked once, then to come back to a merged PR. Every
stop after the question batch costs them a context switch, so the skill stops later only for the
cases in *When to stop*. Everything else is decided here, written down, and shown to the reviewer.

This skill orchestrates; the depth lives in the skills it calls. Do not re-implement them:

| step | delegate to |
|---|---|
| review loop on the PR | `/codex-cross-review` |
| bot comments it did not cover | `/gh-review-loop` |
| a red CI run | `/ci-fix` |
| a refactor claiming "behaves the same" | `/refactor-safely` |
| plan file to `plans/done/` | `/pr-merge-tidy` |
| a mulmoterminal bug report that may be config or by design | `mulmoterminal-bug-report` |

The global `~/.claude/CLAUDE.md` and the repo's `CLAUDE.md` apply throughout, and win over anything
here. Reply to the user in their language.

## Input

An issue URL or number. A bare number means the repo of the current checkout
(`gh repo view --json nameWithOwner -q .nameWithOwner`).

## Phase 1 — Understand (no questions yet)

1. `gh issue view <N> --json title,body,author,state,labels,comments`. Stop and report if it is
   closed, or if `gh pr list --state all --search "<N> in:body"` shows a PR already working on it.
2. Read the repo's `CLAUDE.md` and every doc it points to for the area the issue touches.
3. **Establish the claim.** A bug: reproduce it, or trace one concrete call chain from a real
   entry point to the line, naming the caller that supplies the input. A feature: find where it
   would live, what already does half of it, and (in mulmoterminal) its counterpart in
   `../mulmoclaude`. If a bug cannot be reproduced or reached, say what was checked and stop —
   that IS the result.
4. **Widen.** Which other call sites decide the same thing, which sibling inputs take the same
   branch, and which layer the rule belongs in. Note the scope you would choose and what you would
   leave out.

## Phase 2 — Ask everything, once

Collect every question whose answer changes what gets built: direction when the issue offers
options, scope edges found in Phase 1, defaults, naming the user will see, anything irreversible.
Ask them in ONE `AskUserQuestion` round (up to four questions per call; make several calls back to
back if needed, but do not start work between them). Put the recommended option first, marked
`(Recommended)`, with the reason in its description.

Do NOT ask what the code, the docs or a sensible default already answers. A question asked here
that the user has to look up in the code is a question the skill should have answered.

**After the answers, do not stop again** except for *When to stop*. A follow-up the answers raise is
decided by the most conservative reading and recorded as an Item to Confirm in the PR.

## Phase 3 — Branch and plan

1. `git status --porcelain` and the current branch. A dirty tree or an unmerged feature branch is
   someone's work in progress: ask, do not touch it.
2. `git fetch`, check `git log HEAD..origin/<default>`, and branch from the up-to-date default:
   `fix/<N>-<slug>` for a defect, `feat/<N>-<slug>` for anything new.
3. Write `plans/{fix,feat}-<N>-<slug>.md`: the problem, the decisions from Phase 2 with the user's
   words, the approach, what is out of scope, and how it will be verified. Commit it.

## Phase 4 — Implement

- Put the decision the issue is about into a pure function in its own file and route the caller
  through it. Test it in both directions: normal inputs, and empty / malformed / boundary / thrown.
- Commit after each meaningful step, files added one by one.
- Update README, the repo's docs and guides that describe the changed behaviour, in the same PR.

## Phase 5 — Verify before the first push

All of these, every time. Skipping the full suite is how a PR goes red in CI for something a local
run would have shown (a missing test environment pragma, a census spec, a POSIX path on Windows):

1. The repo's `format` → `lint` → `build` → `typecheck`.
2. **The full test suite**, not only the files you touched.
3. **Break each decision you added** — invert it, delete the call, drop the wiring — and confirm a
   test goes red; restore and confirm the file matches a pristine copy. A decision no test notices
   gets a test before the PR opens.
4. **Run the app** when the change sits on a path every request or caller passes through, or when
   the issue is about behaviour a user sees. Drive the happy path and the rejection against the
   process you started from this checkout, and name what you could not exercise.
5. The duplication check the repo runs in CI (jscpd or similar), locally.

## Phase 6 — PR

Body, in this order:

- **Summary** — what changed and why.
- **Items to Confirm / Review** — the risky decisions, assumptions, and anything left unverified.
  Mark each one that **only a human can settle** with `[human]` (see *When to stop*).
- **User Prompt** — the issue link plus the Phase 2 answers in the user's own words.
- Approach and key decisions, and **Verification** — what was run and what it showed, naming the
  command rather than quoting counts.
- `Closes #<N>` only when the PR resolves the whole issue; otherwise `Refs #<N>`.
- The repo's required closing lines (attribution, which clone, etc.).

Push, open the PR, and comment the PR link on the issue if the repo does not do that itself.

## Phase 7 — Review and CI

1. Run `/codex-cross-review <PR>` to its exit: one clean round on an unchanged head.
2. Then read every other bot's comments on the final head (`/gh-review-loop` rules): answer or fix
   each one. A fix pushed here sends the PR back to step 1 for its own round.
3. CI must be green on the head that will merge. A red check goes through `/ci-fix`; a failure
   that predates the branch is recorded, not ignored.
4. Before merging, sync the default branch into the feature branch (merge, never rebase) if it
   moved, and re-run CI on the result.

## Phase 8 — Merge

Merge automatically with `gh pr merge <PR> --merge` (never squash, never rebase) when ALL hold:

- the last Codex round on the current head is clean;
- every required check is green on that head;
- every bot comment is answered;
- no Item to Confirm is marked `[human]`.

Follow any repo or memory rule about merge mechanics (an env var a hook expects, a merge queue).
Confirm with `gh pr view <PR> --json state,mergedAt` — a merge is never reported from the command's
exit alone.

## Phase 9 — After the merge

1. **Issue comment**, in the reporter's language. If someone other than the user filed it, address
   them: what changed, how to try it (the command or the click path), what was verified, and any
   question still open for them — and ask them to confirm it covers their case. If the user filed
   it, a short note with the PR link is enough. Close the issue only if the merge did not.
2. `git checkout <default> && git pull`, then delete the local branch (`git branch -d`) and the
   remote one if GitHub kept it.
3. `/pr-merge-tidy <PR>` to move the plan to `plans/done/`. Skip its issue comment, since step 1
   already posted one. Its chore PR is docs-only and merges under the same Phase 8 rule.
4. Do not release. Say whether the change is worth a release and let the user ask for `/publish`.

## When to stop and ask

Only these, and each stop says exactly what is needed:

- **`[human]` items at merge time.** Behaviour only the user can judge or reach: how a UI looks or
  feels, a real device or their own environment, an external account or service, a product choice
  Phase 2 did not settle. Also anything destructive or irreversible, and any change to auth,
  permissions, secrets or billing. Stop with the PR green and reviewed, and list what to test and
  how.
- **The claim does not hold** (Phase 1, step 3).
- **The review concludes the PR should not merge as is** — a split, a different approach, or a
  close. Present the reasoning; the user decides.
- **CI stays red for a reason outside the change** (infrastructure, secrets, a flaky check that
  re-runs do not clear).
- **A conflict with the default branch whose resolution is a judgement call**, not a mechanical
  merge.

## Report

One report at the end, not per phase: the PR and merge state (checked with `gh`), what was
verified and how, the review outcome, the issue comment link, and anything left open with the
reason.
