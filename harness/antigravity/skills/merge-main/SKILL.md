---
name: merge-main
description: "Bring one or more branches up to date by merging main into each, settling conflicts, and asking before every commit and push. Use only when the user asks for it."
argument-hint: "<branch> [branch...]"
disable-model-invocation: true
---

# Merge main

Merge `main` into each named branch, one after another, in this checkout. If no branch is named, ask. Accept
spaces or commas between names, ignore a leading `origin/`, and skip `main` itself.

Read [shared-rules.md](../../references/shared-rules.md), [host.md](../../references/host.md), and
[merge-process.md](../../references/merge-process.md) first.

## Start

1. Do the checks in **Before the first merge**, and remember the current branch.
2. `git fetch origin`, then switch to `main` and update it. Use this same `main` for every branch.

## For each branch

1. Switch to it and update it. Stop if it doesn't exist or is checked out in another folder.
2. Merge `main` into it, following the merge process.
3. Ask whether to push. Committing was a separate question.
   - **Yes:** `git push`, or `git push -u origin <branch>` if it was only local. Never force. If it's refused, stop
     and say so.
   - **No:** leave the merge committed locally.

## Finish

Go back to the first branch. For each branch, report the merge commit, whether it was pushed, how conflicts were
settled, and what was regenerated. If you stopped early, say where, why, and which branches are left.
