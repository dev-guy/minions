---
name: review-and-fix
description: "Review the current branch's local work, fix the findings the user picks, prove each fix, and repeat until nothing worth fixing is left. Never commits, pushes, or posts. Use to clean up a branch before testing or opening a pull request."
argument-hint: "[PR number]"
---

# Review and fix

A loop: review, check, propose, let the user choose, fix, prove. It runs in the terminal and touches only the
working tree.

Read [shared-rules.md](../../references/shared-rules.md), [host.md](../../references/host.md),
[review-process.md](../../references/review-process.md), and
[finding-verification.md](../../references/finding-verification.md) first.

A pull request number only confirms that the right branch is checked out and which branch it targets. If the
branch doesn't match, stop. Don't pass the number to reviewers; they'd read the pushed code, not yours. This
loop uses `review-changes` alone, so say so if the user names other reviewers.

## Stay in scope

The branch exists for one ticket. If there isn't one, work out the purpose from the branch and say what you
assumed. A real problem outside it becomes a suggested follow-up, not a fix. Removing something that never
belonged in the branch is in scope; say that you removed it.

## Keep this session small

Make one working folder, with a folder in it for each round. Workers write full reports there and return a
summary. You keep only a list of findings: ID, location, level, what the user chose, and how it ended. Don't
review, investigate, or edit code yourself while the loop runs.

At the start of each round, record the whole working tree, new files included, without touching the user's
index:

```sh
cp "$(git rev-parse --git-path index)" "$round/index"
GIT_INDEX_FILE="$round/index" git add -A
GIT_INDEX_FILE="$round/index" git write-tree
```

`git diff <earlier tree> <later tree>` then shows exactly what a round changed.

## Each round

1. **Snapshot.** The first round covers everything since the starting point. Later rounds cover what the last
   fixes changed, plus the findings still open.
2. **Review.** One worker runs `minions:review-changes` on the snapshot. After the first round it also says
   whether each open finding is resolved. If it brings back something already settled, it must say what's new.
3. **Check** every finding, including any the caller handed you.
4. **Propose.** Give the confirmed findings to a new worker that writes `proposed.md`: for each one worth
   fixing, the consequence, the smallest change, and how to tell it worked.
   - Judge by consequence, not by level. A nit that will mislead the next person is worth fixing.
   - A comment that states something false is a defect. Better wording is not.
   - Record why anything was left out. Never drop a finding silently.
5. **Ask.** Show a numbered list with ID, level, location, consequence, and change. Mark the ones you
   recommend, and any that depend on each other. Offer all, recommended, or none; the user can also name IDs.
   Starting this loop isn't permission to fix anything. What they don't pick is deferred, and isn't offered
   again unless something new comes up.
6. **Fix.** First check that the tree hasn't changed since the snapshot. Give a new worker only the chosen
   items. It:
   - runs the relevant tests first, so old failures aren't blamed on the fix
   - makes the smallest change that removes the cause
   - adds or updates a test, then **breaks the fix on purpose** to see that test fail, and puts the fix back
     by hand
   - runs the tests and type checks again
   - reports each item as fixed, disputed with evidence, or blocked, with the commands and results

   When breaking the fix isn't possible, it says what proves the fix instead. If it can't put something back,
   it stops at once and names the file.
7. **Compare.** Diff the tree with the start of the round. Point out any edit that no chosen finding explains.
   A finding is fixed only once its proof passed.

## When to stop

- nothing is worth proposing
- the user picks nothing, or asks to stop
- a round finds only wording and comment problems; fix the false statements and finish
- the same finding has survived two fixes; it needs a person
- four rounds are done and real defects are still turning up; say that the change needs a rethink
- a reviewer or worker can't do its job, or a finding that matters can't be settled

## Final report

- each finding: fixed (where), rejected (why), deferred, or still open
- fixes from the last round that no later review looked at
- suggested follow-ups, one line each with a location
- edits outside the chosen fixes
- how many rounds ran and why it stopped
- the working folder's path
