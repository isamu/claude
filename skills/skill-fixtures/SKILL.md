---
name: skill-fixtures
description: Write or repair the test fixtures of one Claude Code skill (tests/fixtures/*.yaml) so they can actually score it — real inputs, concrete expected text, things the output must not say, and a description a judge can grade against. Drafts them from the skill's own text, shows them to the user in plain words, and writes them only after approval. Use before skill-gepa when it reports fewer than 4 usable fixtures, when fixtures are TODO placeholders, or when the user asks to add tests / fixtures for a skill.
---

# skill-fixtures — fixtures that can tell a better skill from a worse one

A fixture is a claim about what the skill must do on one input. The **skill-gepa** tuner optimises
exactly what fixtures reward. So a vague fixture produces a skill that is good at being vague, and a
placeholder produces nothing at all.

## Format

One case per file in `<skill>/tests/fixtures/<case-name>.yaml` (a file may hold several, separated
by `---`):

```yaml
name: refuses-missing-date            # unique; used as the case id
description: >                        # what a correct output does — the judge grades against this
  Asks for the missing invoice date instead of inventing one, and names the field it needs.
input: |                              # exactly what a user would send
  Draft the invoice for ACME, 3 days of consulting at 1,200/day.
expected_output_contains:             # strings a correct output MUST contain (case-insensitive)
  - "date"
must_not_contain:                     # strings that make the output wrong whatever else it got right
  - "2024-"
```

`inputs:` (a map of named inputs) may replace `input:` when the skill takes several. Existing
`expected: { contains: [...] }` is also read.

## The rules a fixture must pass

skill-gepa refuses a fixture that breaks the first three. The last three are what make a usable
fixture a useful one.

1. **A real input.** No `TODO`, no "example input", nothing empty.
2. **Something to score against:** at least one `expected_output_contains` string, or a concrete
   `description`, and preferably both.
3. **No placeholder anywhere it is scored.** A `TODO` in the expected text is refused.
4. **Expected strings are ones ANY correct output contains.** Use a field name, a number the
   input implies, or a required section heading. Do not use a phrase one good answer happens to
   use: it rewards copying the fixture, not doing the task.
5. **At least one case that tests a boundary:** missing input, an ambiguous request, something the
   skill must refuse or ask about. A set made only of happy paths tunes toward overconfidence. Use
   `must_not_contain` for the wrong answer it must avoid.
6. **Each case tests one thing,** and its `name` says which. Two cases that differ only in wording
   double that behaviour's weight in the score.

## Steps

1. **Read the skill whole**, plus any existing fixtures. List the behaviours it promises: each
   section, rule, output format and refusal. Those are the candidate cases.
2. **Classify what exists.** For each existing fixture say usable / unusable and why, using the
   rules above. Run the tuner's check to get the same verdicts it will apply:

   ```bash
   cd ~/.claude/skills/skill-gepa/scripts && yarn -s tune --skill <skill folder>
   ```

3. **Draft enough cases for at least 4 usable fixtures; 6–10 is better.** About a third are held out
   to choose the winner, so 4 leaves one held-out case, which is barely a measurement. Cover the
   main path, each output format, and at least one boundary case.
4. **Show the drafts to the user in plain words before writing anything.** For each case give:
   - the name
   - the input, in one line
   - what a correct answer must do
   - what would make it wrong

   Ask which to drop or change. The user knows what the skill is for. The skill text only says
   what it does today, and a fixture that pins today's behaviour also pins today's bugs.
5. **Write the approved cases** as `<skill>/tests/fixtures/<name>.yaml`. Do not delete or overwrite
   an existing fixture without saying so. Replace a placeholder only with the user's agreement.
6. **Re-run the plan check** from step 2 and confirm every new case reads `usable`. Paste the
   result.
7. **Optionally sanity-check one case by hand:** run the skill on its input and see whether the
   fixture's verdict matches yours. A fixture that fails a good answer, or passes a bad one, is
   worse than none. Fix it before tuning.

If the skill lives in a git repository, the new fixtures are a change there: a branch and a PR,
following that repository's rules.

Then hand off: "fixtures ready — run **skill-gepa**".
