# Review process

How `review-pr` and `review-and-fix` review code: fix the scope, choose reviewers, collect their findings,
have each one checked, then rank what survives.

## 1. Fix the scope

Everyone must review the same thing, so record it once. Don't move `HEAD` or clone anything.

**A pull request.** The checkout must be at the pull request's head. Compare `git rev-parse HEAD` with
`headRefOid` from `gh pr view`. If they differ, show both and stop. The change is
`git diff <baseRefOid>...<headRefOid>`.

**A local branch in `review-pr`.** Compare the working tree with the merge base of the default branch and
`HEAD`. Include staged, unstaged, and untracked files.

**The branch in `review-and-fix`.** Choose the starting point once, then keep that commit for every round:

1. Look for a branch of the same name on its remote, then on `origin`. Match the full
   `refs/heads/<name>`, since `git ls-remote` also returns names that merely end the same way. An upstream
   set to another branch, such as `main`, doesn't count.
2. If it exists, fetch it. If there are local commits or uncommitted files it doesn't have, start from it:
   what is already on the remote is background.
3. Otherwise start from the target branch: the one the user named, the pull request's base, or the
   default branch.

If a lookup or fetch fails for any reason other than "no such branch", stop. A guess here reviews the wrong
code.

## 2. Save a snapshot

In the working folder, write:

- `scope.md`: the mode, both commits and why they were chosen, the changed files, the ticket's goal and
  limits, and the instruction files that apply to each group of paths
- `diff.patch`: the whole change, untracked files included
- `reports/`: one file per reviewer
- `work/`: anything heavy, deleted when the review ends; see **Working files** in the
  [shared rules](shared-rules.md)

Leave lockfiles, generated files, build output, and translated copies out of line-by-line reading, but list
them. Read migrations and deletions like any other code.

If the code changes before the review ends, the snapshot is out of date. Make a new one and redo the
affected work.

## 3. Choose reviewers

`review-changes` always runs. `review-and-fix` uses only that. `review-pr` adds each reviewer below whose
condition the change clearly meets. A file's extension is never enough.

| Name | Agent | Add it when the change |
|---|---|---|
| `tests` | `test-reviewer` | Changes behavior a test could catch |
| `errors` | `error-handling-reviewer` | Handles a failure, falls back, retries, or calls something whose failure could go unseen |
| `api` | `api-reviewer` | Touches an endpoint, its access checks, its data, the query behind it, or a migration |
| `react` | `react-reviewer` | Changes state, refs, effects, hooks, or async handlers in React |
| `arch` | `frontend-architecture-reviewer` | Changes where frontend state lives or how data moves between modules |
| `ui` | `ui-reviewer` | Changes markup, styling, or how a control behaves |
| `standards` | `standards-reviewer` | Adds or rewrites a sizable amount of code in an area with its own conventions |
| `types` | `type-reviewer` | Adds types or schemas meant to rule something out |
| `comments` | `comment-reviewer` | Adds comments or docs that make claims about how things work |
| `code` | `code-reviewer` | Never on its own; only when the user names it |

If the user names reviewers, run those and `review-changes`. `all` means every one whose condition is met.
You may add one more for a specific risk nobody else covers; give it that question.

Tell the user who you chose and why before starting.

## 4. Collect findings

Start each reviewer in its own worker, all at once if you can. Give each the snapshot, the
[shared rules](shared-rules.md), and its own part of the change to begin from. Don't show one reviewer
another's findings.

- **`review-changes`** runs the skill and writes the report in that skill's own format. Tell it to use the
  snapshot instead of its own diff.
- **The others** write one entry per finding: location, what triggers it, what goes wrong, the evidence,
  whether this change caused it, and a fix. They end with what they couldn't check, or say "No findings".

A missing or empty report isn't a clean one. Run that reviewer once more. If it fails again, the review is
incomplete, so say which part is missing.

## 5. Check each finding

Follow [finding-verification.md](finding-verification.md). Nothing is reported or fixed before that.

## 6. Rank what is left

| Level | Means |
|---|---|
| **Critical** | Security or private-data exposure, lost data, or a likely outage, with a path that is known to exist |
| **Important** | A real bug someone will meet in normal use, short of critical |
| **Nit** | A small improvement: wording, clarity, minor speed, or a missing test with no known bug behind it |

- Rank by what would happen after release, not by how strongly a reviewer put it.
- `review-changes` uses headings instead of levels. Start its Defects as Critical or Important, Not needed
  and Design as Important, and Small fixes as Nits, then judge each one.
- A finding whose trigger nobody could establish can't be Critical.
- Several forms of one mistake are one finding.
- Accept the limits the change states, such as "only staff can reach this", unless the code shows otherwise.
