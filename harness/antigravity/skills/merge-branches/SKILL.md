---
name: merge-branches
description: "Merge one or more named branches into the current branch, settling conflicts and asking before each commit. Never pushes. Use only when the user asks for it."
argument-hint: "<branch> [branch...] [--skip-confirmation]"
disable-model-invocation: true
---

# Merge branches

Merge each named branch into the one you're on, in the order given. If none is named, ask. Accept spaces or
commas between names, ignore a leading `origin/`, and skip the current branch.

`--skip-confirmation`, or the user saying the same thing, skips the question before each commit. It skips
nothing else.

Read [shared-rules.md](../../references/shared-rules.md), [host.md](../../references/host.md), and
[merge-process.md](../../references/merge-process.md) first.

## Start

1. Do the checks in **Before the first merge**. Stop if no branch is checked out, or if it's `main`; changes
   reach `main` through a pull request.
2. `git fetch --prune origin`. Check that **every** named branch exists on `origin` before merging any. If some
   don't, list them and stop.
3. Update the current branch.

## For each branch

1. Switch to it, creating it from `origin` if needed. Run `git pull --ff-only origin <branch>` by name, since it
   may be set to follow something else. Note the commit, and any commits that aren't on `origin`.
2. Switch back. Check that you're on the right branch, at the commit you expect, with nothing pending.
3. Merge it, following the merge process.

Update each branch just before merging it, so a long run still gets the latest. Stop at the first problem; later
branches may depend on it.

## Finish

For each branch, report the commit merged, the merge commit, how conflicts were settled, and what was
regenerated. List any that weren't reached. Say that nothing was pushed.
