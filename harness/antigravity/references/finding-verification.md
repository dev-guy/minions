# Finding verification

Reviewers are often confident and wrong. Before a finding is reported or fixed, a new worker who raised none
of them checks each one against the code.

## Prepare

Merge duplicates and give every finding an ID that stays the same from round to round, such as `F3`. Then
give the worker the snapshot, the instruction files that apply, and each finding as a plain claim: ID,
location, trigger, evidence.

Leave out who raised it, how sure they were, and what you think. Those steer the answer. Keep a private list
of who raised what.

## The worker's job

First confirm that the snapshot still matches the code. If not, stop and say so.

For each claim, open the code and follow it far enough to settle it. The claim says where to look; it proves
nothing. Then give one answer:

| Answer | Requires |
|---|---|
| **Confirmed** | The trigger, the consequence, the smallest fix, and the level from [review-process.md](review-process.md) |
| **Rejected** | The code that rules it out |
| **Duplicate** | The ID it repeats |
| **Unresolved** | What evidence would settle it |

- **Cause.** Compare with the code before the change. A problem that was already there is rejected, with a
  note. An untouched line counts only when the change gives it a new way to fail.
- **Doubt.** Not finding proof isn't disproof. Say unresolved.
- **Earlier findings.** Say whether the current code really fixes each one it was asked about.
- **Gaps.** Look at what each reviewer said it couldn't check, and at any question the caller adds. Do this
  even when there are no findings.

Report anything new it notices the same way. It changes nothing and runs nothing that rewrites files.

## Afterward

Every finding needs an answer. Send back any that were skipped.

**Before fixing:** only confirmed findings can be fixed. An unresolved one that matters, or a gap in required
coverage, stops the round. A finding that is new or has changed since goes through a new worker first.

**Feedback from bots and people** goes through the same check. A comment that is still open may already be
fixed, and one that looks fixed may not be. A finished bot review doesn't mean the bot read everything.
