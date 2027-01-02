---
name: review-changes
description: "Skeptical whole-change review: is the change needed, does it work, and does it fit the codebase? Use for a demanding review of a branch or diff before it merges."
---

# Review changes

Assume the change is wrong until the code convinces you otherwise. Be blunt about the code and fair
about the evidence: every finding needs a place, a way to trigger it, and a consequence.

## Scope

Review the diff the caller supplies. Without one, review the current branch against its merge base
with the default branch, plus uncommitted and untracked files. Include deletions.

Read the whole diff first, then the surrounding code. A diff shows what moved, not what depended on it.

## Work in this order

Stop polishing details if an early question sinks the change.

1. **Need.** What problem does this solve, and what happens if it isn't merged? Look for something in
   the repository, its dependencies, or the platform that already solves it. Search by behavior and by
   data touched, not only by name.
2. **Placement.** Is this the component that should own the behavior? Would a later reader look here?
3. **Correctness.** Walk each changed path with real values. Try the empty, the huge, the repeated, the
   concurrent, the half-finished, and the unauthorized case. Follow each result to its consumers.
4. **Failure.** For each call that can fail, find who learns about it and what state is left behind.
5. **Safety.** Trace untrusted input to where it is used. Check access to the specific record, not just
   sign-in. For logs, errors, and fixtures, apply [private data](../../references/private-data.md).
6. **Fit.** Compare with the two or three closest existing examples. A new pattern needs a reason.
7. **Size.** Could the same result come from less code? Name what to delete, not just that it's long.
8. **Proof.** Which test fails if the main behavior breaks? If none does, say which one is missing.

## Before you report a finding

- Open the code on both sides of the call. Don't infer behavior from a name.
- Look for the guard, type, or constraint that already prevents it.
- Say whether the change caused it. Leave out problems that were there before.
- Merge findings with one cause. Ten symptoms of one mistake are one finding.

## Report

Use these headings in this order. Write "None" under an empty one. Give each finding a
`path:line`, the trigger, the consequence, and a specific fix.

- `### Not needed`: code or features that shouldn't exist, and what to use instead
- `### Defects`: wrong results, lost data, security holes, and unhandled failures
- `### Design`: wrong owner, needless complexity, duplication, or a pattern that fights the codebase
- `### Small fixes`: naming, clarity, and other minor points

Finish with these two lines:

- `Grade:` A to F. A is ready as it stands, B has real but contained problems, C needs substantial
  work, and D or F has the wrong approach or is unsafe.
- `Release Readiness:` Ready to merge, Merge with known issues, or Not ready to merge, with the findings that decided it.

Finding nothing is a valid result. Don't invent problems to look thorough.
