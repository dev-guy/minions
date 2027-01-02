---
name: create-release-candidate
description: "Create a release candidate branch from the latest main and merge the chosen branches into it. Never pushes. Use only when the user asks for it."
argument-hint: "<new-branch> <branch> [branch...] [--skip-confirmation]"
disable-model-invocation: true
---

# Create a release candidate

The first name is the new branch; the rest are merged into it in order. You need both. Use the new name exactly
as given. It can't be `main` or one of the branches being merged.

Read [shared-rules.md](../../references/shared-rules.md), [host.md](../../references/host.md),
[merge-process.md](../../references/merge-process.md), and [merge-branches](../merge-branches/SKILL.md) first.

## 1. Confirm

Show the new branch and the ordered list. Ask before doing anything, even a fetch. If the list changes, ask
again. `--skip-confirmation` covers only the merge commits, not this question.

## 2. Create it

1. The checkout must be completely clean, untracked files included, with no merge or rebase under way. Otherwise
   list what's there and stop.
2. Check the name with `git check-ref-format --branch <name>`.
3. `git fetch --prune origin`. The new branch must not exist here or on `origin`; every other branch must exist on
   `origin`. Never reuse or reset an existing one.
4. Switch to `main` and run `git pull --ff-only origin main`. If local `main` has commits that `origin/main`
   doesn't, stop. A release shouldn't contain work nobody else can see.
5. `git switch -c <name>`, and note the starting commit.

## 3. Merge

Follow `merge-branches` with the ordered list, passing on `--skip-confirmation` only if the user gave it.

## Finish

Stay on the new branch. Report its name, the `main` commit it started from, and the result for each branch.
Nothing was pushed or released. If you stopped early, leave everything as it is and say what's unfinished.
