# Prose, names and comments

Referenced from CLAUDE.md → Coding Style. The cases behind the short rules there; read before arguing with one of them, or when a review round turns on wording.

## A stale plan or comment is not worth a review round — a wrong line of code is

The rule above is about figures. This one is about the whole surface, and it came from the same
place: **the review loop is for the code.** A plan file that describes an earlier version of the
change, a comment that names a helper since renamed, a PR body a few commits behind — none of
those breaks anything, and every round spent correcting one is a round not spent on the diff.

- **Do not let a reviewer spend rounds on prose.** Say so in the brief: report code findings;
  prose only when it would mislead someone into a WRONG CHANGE, not when it is merely behind.
- **Do not fix prose mid-loop** unless it is load-bearing — a comment that would make the next
  reader do the wrong thing, or a claim the code contradicts in a way that matters. Staleness
  that a reader would simply skip past is not that.
- **Bring the prose up to date once, at the end**, when the code has stopped moving. Correcting
  it repeatedly against a moving diff is how the same paragraph gets rewritten several times and
  is stale again by the merge.
- The exception stays what it always was: a comment that would cause a defect if believed. That
  is a code finding wearing prose, and it is worth the round.

## NEVER put a figure in prose — say what moved, not by how much

**A number written into a PR body, a commit message, a plan file or a code comment is a
liability with no upside.** It is true for one commit. The next commit — often your own, later
the same hour — makes it false, and nobody notices because nothing executes prose. Then a
reviewer checks it, finds it wrong, and a whole review round is spent on a correction that
improves no code.

Measured on one orion session: a single figure went stale THREE times in a row, each time
because the next commit added comment lines to the function being measured; a "six of eight"
was really seven; a ratchet floor was lowered by two because a comment claimed a cushion that a
previous tranche had already spent. Every one of those cost a round, and not one of them changed
what shipped.

So:

- **Write the direction and the mechanism, never the magnitude.** "The bound is clear now",
  "the entry is gone", "one warning left, and this removes it" — not "114 → 96", not
  "8,549 passed", not "seven of sixteen shapes".
- **Numbers belong where something executes them**: a constant in code, an assertion in a test,
  a threshold in a config. Those are checked by running, so they cannot rot silently. A number
  in a sentence is checked by a human who will eventually be you.
- **Say what to run instead of what it printed.** "`yarn lint` on this file is clean" beats
  "warnings 1 → 0", because the reader can reproduce the first and can only doubt the second.
- **If a magnitude is genuinely the point** — a benchmark result, a cost, a regression
  threshold — put it in a file the tooling regenerates, or pin it to a sha, and say which
  command produced it.

This does not license vagueness about WHAT was verified. "Nine timeline shapes came back
identical" is a measurement someone can re-run; "much faster" is not. The rule is against the
digit, not against the evidence: name the instrument and the outcome, and let the instrument
hold the number.

## A name you have to look up is debt

**If a reader cannot tell WHAT a value is from its name alone, the name is wrong.** Not merely
unclear — wrong, and it is debt every later reader pays. The test is not *"is this a real word"*
but **"could this be several different things in this codebase?"** If yes, the name has not done
its job.

The names that keep failing are the short conventional ones, because convention is exactly what
stops people asking:

| name | why it fails | what it should say |
|---|---|---|
| `res` | response to whom, carrying what | `sseResponse` — the Express response SSE frames are written to |
| `ctx` | context of what | `context` at minimum; better if it names the context |
| `timers` | which timers, owned by what | `pollTimers`, `turnTimeoutTimers` |
| `usage` | whose usage, of what, in what unit | `turnTokenUsage` |
| `model` | the id, the row, or the config? | `modelId`, `modelPricing` |
| `response` | **still fails** — LLM response? `fetch` response? HTTP response? | `llmResponse`, `gatewayResponse`, `sseResponse` |

`response` is the instructive row: a full English word, and still ambiguous, because a codebase
that serves HTTP *and* calls an LLM *and* uses `fetch` has three of them. **Lengthening a name
is not the fix — disambiguating it is.** NEVER rename to a longer synonym carrying the same
ambiguity (`res` → `response`, `cfg` → `config` where several configs exist).

**"Which kind" is only the first axis. The second is WHOLE or PART, and it is missed more
often.** A value that is one fragment of a stream MUST say it is a fragment; a name that reads
as the complete thing while holding a piece is how a partial gets rendered, saved or billed as
if it were final:

| holds | a name that lies | a name that says it |
|---|---|---|
| one `text-delta` off the SSE stream | `text`, `content` | `textDelta`, `deltaText` |
| one chunk being replayed | `chunk` | `cosmeticChunk`, `replayChunk` |
| one SSE frame | `event`, `data` | `sseFrame` |
| everything accumulated so far | `text` | `assistantTextSoFar`, `accumulatedText` |
| the finished turn's text | `text` | `finalAssistantText` |

The last two matter together: **"so far" and "final" must be distinguishable at a glance**,
because every bug in a streaming path is one of them being used where the other belonged.

**A rename is behaviour-preserving ONLY if nothing reads the name as data.** Source-text guards,
AST passes keyed to an identifier, and census tests all break *silently*: an
`expect(source).not.toContain('writeSseData(res, …)')` becomes **vacuously true** the moment
`res` is renamed, and stays green while checking nothing. Before renaming, `grep` the tests for
the identifier **as a string literal** and treat every hit as part of the change.

Types carry the same duty — `MessageLoopContext` is a good name because it says *which* context.
This is *include units in variable names* one level up: `timeout_ms` beats `timeout` for exactly
the reason `sseResponse` beats `res`.

## Comments

- **Default to writing none.** Lean on names, types, and argument structure. A comment restating the next line (`// Initialize counter`) MUST be deleted
- **NEVER explain WHAT the code does** — rename the identifier, tighten the type, or extract a smaller function instead
- **ONLY when the WHY is non-obvious**: a hidden constraint, a subtle invariant, a workaround for a specific bug, a library quirk, behaviour that would surprise a reader. The *reason* must be in the comment — not just the rule — so a future maintainer can judge "is this still the right call?"
- **NEVER reference the current task, fix, or callers** (`// used by X`, `// see issue #123`) — that belongs in the PR description and rots as the codebase evolves
- One short line is the cap. Multi-paragraph docstrings only where an external contract requires them (public-API JSDoc on a published package)
- When refactoring, delete WHAT comments aggressively rather than keeping them "just in case" — the source of truth is the code
- **A comment corrected TWICE is one to delete, or to replace with a command.** Explaining a WHY invites stating a rule, and a rule inferred from one measurement is almost always narrower than the real one. One orion comment cost FOUR review rounds: each replacement was a fresh guess and each was wrong in a new way. What ended it was `leave X in and run <command>: the errors land on …` — **a command the reader can run cannot be too narrow.** Prefer naming the instrument over stating the law
- **NEVER correct a comment from a measurement that changed two things at once.** Two of those four wrong sentences came from a compound mutation with the result credited to whichever half the sentence was about. One change per probe, and read back WHAT was flagged rather than how many
- **Do not keep re-explaining.** Past one short line, the next sentence is usually defending the first. Explaining a correction, then explaining the correction to the correction, is how a comment outgrows the code it sits on — cut back to the shortest true statement instead of adding a qualifier
