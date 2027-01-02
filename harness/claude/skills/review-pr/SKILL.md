---
name: review-pr
description: "Review a pull request or the current branch with several independent reviewers, check every finding against the code, and write one report. Posts to GitHub only when asked. Use for a full review of a change before it merges, or to review it again after the author responds."
argument-hint: "[PR number, URL, or owner/repo#number] [post] [force] [reviewers...]"
---

# Review PR

Several reviewers look at the change separately, another agent tests what they claim, and you write one
report. Nothing here edits code.

Read [shared-rules.md](../../references/shared-rules.md), [host.md](../../references/host.md),
[review-process.md](../../references/review-process.md), and
[scenario-review.md](../../references/scenario-review.md) first.

## What the user can ask for

| Input | Meaning |
|---|---|
| A pull request | Review that. Otherwise review the current branch |
| `post` | Put the report on the pull request. Never post without it |
| `force` | Review even if the change is too large, or hasn't changed since your last review |
| Reviewer names | Use these instead of choosing: `tests`, `errors`, `api`, `react`, `arch`, `ui`, `standards`, `types`, `comments`, `code`, `all` |

## 1. Prepare

1. Fix the scope as the review process says. For a pull request, the checkout must be at its head.
2. If you've reviewed this pull request before, do **Second reviews** below now.
3. Run `minions:check-change-size` on the range. If it says stop and `force` wasn't given, pass on the count
   and the suggested split, and end there.
4. Save the snapshot. For a pull request, add its description as `description.md` and the full diff as
   `pr.patch`; the description is a claim to check, not a fact.
5. Match every changed path to the instruction files that apply, and list them in `scope.md`. Follow "also
   read" pointers. If a required file can't be read, note it; the review can't be complete without it.

## 2. Review

Choose the reviewers and start them. Ask each to list the instruction files it applied and any rule it
couldn't check.

`review-changes` has two extra jobs, reported under their own headings after its normal report:

- **Behavior and scenarios:** the work in `scenario-review.md`
- **Description check** (pull requests only): does the description match the code? Flag statements the
  diff contradicts, with a corrected sentence. Leaving something out isn't a contradiction, and a missing
  test log doesn't prove the tests weren't run.

## 3. Check the findings

Follow [finding-verification.md](../../references/finding-verification.md). Do this even when nobody found
anything. Also ask the checker:

- Does each new entry point check who is calling and what they may touch?
- Can private data get out by any route in [private-data.md](../../references/private-data.md)?
- When something fails, does the user find out, and does trying again work?
- If displayed text changed, did every language file get it?
- Is each new package needed?
- Which risky scenarios did the map leave out? Trace the ones that matter.
- Did every applicable instruction file get applied? Do the proposed fixes follow them?

If a needed answer is missing, get it before writing the report. If you can't, the review is
**incomplete**: say what is missing, and give no grade.

## 4. Report

Grade what would be released now, not how many findings there were.

| Worst confirmed finding | Verdict | Grade |
|---|---|---|
| None | Ready to merge | A |
| Nit | Ready to merge | A− |
| Important | Merge with known issues | B range |
| Critical | Not ready to merge | C or lower |

Checks nobody ran are worth mentioning but don't lower the grade.

```markdown
> [!TIP]
> **Ready to merge.** <one-line reason>

| 🔴 Critical | 🟡 Important | ⚪ Nits | Grade |
|:-:|:-:|:-:|:-:|
| 0 | 0 | 1 | **A−** |

**Reviewed by:** review-changes (3), test-reviewer (0). **Findings:** 3 checked, 1 confirmed, 2 rejected.

### 🟡 Important (N)

- [`file.ts:70`](link to the line at the reviewed commit) **F2: One-line summary**

  What triggers it and what happens.

  **Fix:** what to do.

<details><summary>⚪ Nits (N)</summary>

- ...

</details>

### What was checked

Scenarios and how each was checked (ran it, read it, or not checked), the description check, and limits.

---

**Grade:** A−
**Release Readiness:** Ready to merge
```

- Use `[!WARNING]` for Merge with known issues and `[!CAUTION]` for Not ready to merge.
- Leave out empty levels and rejected findings. List unresolved ones separately, as questions.
- The number beside a reviewer is how many findings it raised. Name any reviewer that failed. Otherwise don't
  say who found what.
- Put related work that isn't part of this change under **Follow-up notes**. It doesn't affect the grade.
- Use a plain `path:line` for code that isn't on GitHub yet.
- If the user says which model and effort this ran with, add one line saying so. Don't guess.

## 5. Post, if asked

Just before posting, check that the head hasn't moved, collect the feedback again, and reread the
description. If anything changed, redo the affected part first.

Post one review with `gh pr review --comment`. Use `--request-changes` only for a serious risk to security
or private data. Never approve, and never dismiss a review.

## Second reviews

The author has already answered you. Read the answers before deciding anything.

1. Collect the feedback and list what needs an answer:

   ```sh
   python3 <plugin folder>/skills/check-pr-feedback/scripts/collect_feedback.py <PR URL> feedback.json
   python3 <plugin folder>/skills/review-pr/scripts/author_replies.py start feedback.json replies.json
   ```

2. Fill in `replies.json`. For each reply, write a `note` saying what it means, and set `findings` to the
   findings it is about, each with an outcome:

   | Outcome | What to do |
   |---|---|
   | `fixed` | Check the code. Report it as resolved, not as a new finding |
   | `declined` | Accept a reasoned no. Raise it again only with new evidence, as a follow-up note |
   | `moved` | Check that the other ticket or pull request exists, and link it |
   | `question` | Answer it in the report |
   | `disputed` | Check the claim against the code |

   Leave `findings` empty only when the reply has nothing to do with yours.

3. Run the same script with `check` in place of `start`. Don't go on until it passes. If either script fails,
   the review is incomplete.

4. Decide the range. `start` prints the commit you last reviewed.
   - The head is that commit: report how the replies were settled and stop, unless `force` was given.
   - The head is newer: review what changed since, and follow it through the code it affects. If that commit
     is no longer in the history, review everything and say so.

Reviews should settle down. From the third one on, report only problems introduced since your last review,
unless the user asks for a full one. List earlier findings as resolved or still open; don't count them
again. Add `### ✅ Resolved since last review` to the report, and say how many replies were accounted for.

Have the finding checker look at `replies.json` too: does each note match what the author actually said?
