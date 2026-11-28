---
name: js-worktree-setup
description: Create a git worktree for a JavaScript/TypeScript repository that is ready to build and test in seconds, by cloning node_modules with copy-on-write instead of reinstalling or symlinking, then clean it up afterwards. Use when running several agents or branches of one repo in parallel, when the user says "worktree を作って", "parallel worktrees", or when a worktree with symlinked node_modules fails with Vite "Denied ID" / "outside of Vite serving allow list" or an EPERM on node_modules/.vite-temp.
---

# A JavaScript worktree that works on the first run

Running several branches of one repository side by side means several working trees. A fresh git
worktree has no `node_modules`, and the two quick fixes both go wrong:

- **`yarn install` / `npm install` in each one** takes minutes and a full copy of disk each time.
- **A symlink to the main checkout's `node_modules`** breaks tools that resolve real paths:
  - Vite refuses to serve a file whose real path is outside its allowed root, so the dev server or a
    browser test fails with `Denied ID` or "outside of Vite serving allow list".
  - vitest writes its bundled config under `node_modules/.vite-temp`. Through a symlink it writes
    into the OTHER checkout, and in a sandbox it fails with `EPERM` before collecting a single
    test. `--configLoader runner` avoids that write, if a symlink cannot be avoided.
  - Tools that walk the tree (`eslint .`, `knip`, coverage) may follow a symlink placed inside the
    tree and lint or count a whole second copy of the repository.

**Clone the directory instead.** On APFS (macOS), `cp -c` makes a copy-on-write clone: it is near
instant, uses no extra disk until a file is changed, and every path in it is real.

## Steps

1. **Check the load first.** `uptime`. Each worktree adds a build, a test run and often a dev
   server. Do not add one while the load average is already above the core count.
2. **Start from an up-to-date base.**

   ```bash
   git fetch origin
   git worktree add -b "$BRANCH" "$WT_DIR" origin/main
   ```

   Put worktrees outside the main checkout (a sibling directory), never inside it.
3. **Clone `node_modules`.** From the main checkout's root:

   ```bash
   cp -cR node_modules "$WT_DIR/node_modules"        # macOS (APFS)
   cp -a --reflink=auto node_modules "$WT_DIR/"       # Linux (btrfs/xfs reflink, else a plain copy)
   ```

   In a monorepo with workspaces, repeat for every package that has its own `node_modules`
   (`git ls-files '*package.json'` gives the list; clone the folder beside each one that exists).
4. **Reconcile if the branch changed dependencies.** If `git diff origin/main -- '*package.json' '*.lock' 'package-lock.json' 'pnpm-lock.yaml'`
   in the worktree is non-empty, run the repo's frozen install there (`yarn install --frozen-lockfile`,
   `npm ci`, `pnpm install --frozen-lockfile`). It only fetches the difference.
5. **Give it its own ports.** A dev server or a test server that binds a fixed port will collide
   with the main checkout's. Use the repo's port variable (`PORT`, `VITE_PORT`, …) with a free
   port per worktree.
6. **Smoke it**: the repo's typecheck and one test file. If both pass, the worktree is ready.

## Cleanup

Do it before the work is reported finished, not later:

```bash
git worktree remove "$WT_DIR"     # node_modules is ignored, so this does not need --force
git worktree prune
git branch -d "$BRANCH"           # once merged; -d refuses an unmerged branch, which is the point
```

If `git worktree remove` refuses, read why: an untracked or modified file is somebody's work. Do
not reach for `--force` without looking at it.

## Do not

- Run commands that write SHARED state from a worktree (a generated client written into a shared
  path, a global cache rebuild). With cloned folders each tree has its own copy, but anything
  outside the tree is still shared.
- Treat a timeout in a worktree under heavy load as a test failure. Re-run that file alone with a
  longer timeout before concluding anything.
