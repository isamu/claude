---
name: mac-dev-exclude
description: Keep regenerable developer folders (node_modules, virtualenvs, build caches, git worktree roots) out of Time Machine on macOS, without sudo, and show what was excluded and how to undo it. Use when the user says Time Machine backups are slow or huge, "node_modules をバックアップから外したい", "exclude build folders from Time Machine", or after setting up a directory where worktrees or dependency folders are created over and over.
---

# Keep developer folders out of Time Machine

A JavaScript project's `node_modules` holds tens of thousands of files, and a machine with many
checkouts and worktrees can hold millions. Time Machine backs up every one of them, and every
reinstall makes it do so again. None of it is worth backing up: it all comes back from a lockfile.

This skill finds those folders, shows them with their sizes, and excludes the ones the user agrees
to. macOS only.

## The two kinds of exclusion — use the sticky one

| | `tmutil addexclusion <dir>` | `tmutil addexclusion -p <dir>` |
|---|---|---|
| needs sudo | **no** | yes |
| stored as | an extended attribute on the folder itself | a path in Time Machine's settings |
| follows a move or rename | yes | no |
| after the folder is deleted and recreated | **included again** | still excluded |

Use the sticky form (no `-p`). It needs no password, and it leaves nothing behind in the system
settings when the folder goes away. The price is the last row: a folder that is deleted and
recreated loses it. So:

- **A folder recreated as a whole** (`rm -rf node_modules && yarn install`) has to be excluded
  again. Re-running this skill is safe; excluding an excluded folder is a no-op.
- **A folder whose CHILDREN come and go** (a directory holding git worktrees) is the ideal case:
  exclude the parent once, and everything created inside it later is covered.

Check any folder with `tmutil isexcluded <dir>` (prints `[Excluded]` or `[Included]`). Undo with
`tmutil removeexclusion <dir>`.

## Steps

1. **Ask where to look.** The roots that hold the user's checkouts, e.g. `~/src`, `~/work`,
   `~/projects`. Do not scan all of `$HOME`; Library and cloud-synced folders are slow and hold
   nothing of this kind except the Xcode case below.
2. **Find candidates.** Only names that are regenerable by convention, and only where the marker
   that proves it sits beside them, because `build` or `target` can be someone's real data:

   | folder | only when its parent has |
   |---|---|
   | `node_modules` | `package.json` |
   | `.venv`, `venv` | `pyvenv.cfg` inside the folder itself |
   | `target` | `Cargo.toml` or `pom.xml` |
   | `.next`, `.nuxt`, `.turbo`, `.svelte-kit`, `.parcel-cache` | `package.json` |
   | `.gradle`, `build` | `build.gradle` or `build.gradle.kts` |
   | `Pods` | `Podfile` |
   | `~/Library/Developer/Xcode/DerivedData` | (always regenerable) |

   Prune at the first match so nested `node_modules` are not listed separately:

   ```bash
   find "$ROOT" -type d \( -name node_modules -o -name .venv -o -name venv -o -name target \
     -o -name .next -o -name .nuxt -o -name .turbo -o -name .svelte-kit -o -name .parcel-cache \
     -o -name .gradle -o -name build -o -name Pods \) -prune -print 2>/dev/null
   ```

   Then keep only the ones whose marker check passes.
3. **Ask about worktree roots.** If the user keeps git worktrees under one directory (a tool's
   managed root, or their own convention), offer to exclude that directory as a whole. Do NOT
   exclude a checkout's root: that holds the source.
4. **Show the list before changing anything**: path, `du -sh` size, and current
   `tmutil isexcluded` state. Skip the ones already excluded. Let the user drop any.
5. **Exclude**, one folder at a time, always with an absolute path (a relative path starting with
   `-` would be read as an option):

   ```bash
   tmutil addexclusion "$(cd "$dir" && pwd -P)"
   ```

   A non-zero exit is reported with the path and the message, and the rest continue.
6. **Verify** every folder with `tmutil isexcluded` and report the ones that did not change.
7. **Report**: what was excluded, the total size, the undo command, and the reminder that a
   recreated folder needs this again.

## Spotlight

Spotlight indexing is a separate setting. An empty file named `.metadata_never_index` in a folder
is the traditional marker for "do not index this", but whether current macOS versions honour it
is not reliably documented, so do not promise an effect. System Settings → Spotlight → Search
Privacy is the supported way to exclude a folder, and it is a manual step.

## Do not

- Use `sudo` or `-p`. Nothing here needs either.
- Exclude anything without its marker, or any folder the user did not confirm.
- Treat `/private/tmp` or `$TMPDIR` as needing it: they are excluded by the system already.
