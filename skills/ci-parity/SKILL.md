---
name: ci-parity
description: Before pushing, run locally what the repository's CI will run — the same commands, the same flags, the whole suite — and statically check the hazards of the platforms you cannot run (Windows paths, line endings, case-sensitive file names). Use before the first push of a branch, when the user says "push 前に CI と同じことを流して", "will this pass CI", or after a PR went red in CI for something a local run would have shown.
---

# Run what CI runs, before CI does

Most "passed locally, failed in CI" is not flakiness. It is one of four gaps:

1. **A narrower command locally.** Running only the touched test files misses tests that read the
   WHOLE repository: a test that lists every source file and checks each one, a snapshot of all
   routes, a check that every key in a registry is used. Those go red only in the full run.
2. **Different flags.** CI often runs a stricter or slower variant: `lint:ci` instead of `lint`, a
   frozen lockfile, a type check over the test files that the build skips.
3. **A different platform.** A test expecting `/home/me/x` passes on macOS and Linux and fails on
   Windows, where the code under test resolves it to `C:\home\me\x`.
4. **A warm machine.** Local `node_modules` still has a package that the committed lockfile no
   longer resolves.

## Steps

1. **Read the workflows.** In `.github/workflows/` (or the CI config the repo uses), find every job
   that runs on a pull request. For each, note:
   - the `run:` commands in order, and the script each one calls in `package.json` (follow it to
     the real command, flags included);
   - the matrix (OS, runtime versions) and the environment variables set;
   - which checks are required to merge, if the repo protects its default branch
     (`gh api repos/{owner}/{repo}/branches/main/protection` when available).
2. **Run the commands you can**, in CI's order, with CI's flags, and record each exit code. The
   test command runs the **whole suite**, not the files you touched.
3. **If the branch changed dependencies**, verify from a clean install, the way CI resolves them:
   remove `node_modules`, install with the frozen-lockfile flag, then run step 2 again.
4. **For each platform you cannot run**, check the diff for its hazards:

   | platform | look for |
   |---|---|
   | Windows | hard-coded `/` paths in test EXPECTATIONS compared against `path.resolve` / `path.join` output (build the expectation with the same `path` call); `\n` assumed in text read from disk (CRLF on checkout); shell syntax in `package.json` scripts (`rm -rf`, `&&` with env assignment `FOO=1 cmd`); file names differing only in case; `process.env.HOME` (use `os.homedir()`) |
   | Linux | imports whose case differs from the file name on disk (macOS's file system is case-insensitive by default); executable bits on scripts |
   | an older runtime in the matrix | APIs newer than the oldest version listed |

5. **Report** each command with its exit code, the platforms you could not run and what you checked
   for them, and anything you fixed. Push only when every command you could run is green.

## When CI still goes red

Read the first real error in the log (`gh run view <id> --log-failed`), not the summary. If it is a
gap this skill should have caught, add the check to step 4 for the repo, so the next push does
not pay for it again.
