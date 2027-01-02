---
name: implement-ticket
description: "Take a ticket from its link to working, checked code on its own branch: understand it, agree on an approach, add design diagrams to the ticket, build it, and offer a review. Asks before pushing. Use when given a ticket to implement."
argument-hint: "<ticket URL or key> [pr]"
---

# Implement a ticket

You need a ticket link or key, such as `ABC-123`. If there isn't one, ask; don't guess it from the branch. With
`pr`, finish by opening a draft pull request.

Read [shared-rules.md](../../references/shared-rules.md) and [host.md](../../references/host.md) first.

This skill may create the branch and edit code. It commits only for a pull request, and it always asks before
pushing. Never work directly on the default branch.

## 1. Prepare the branch

The branch is named exactly after the ticket key, in capitals. Before anything else, ask:

> Pull the latest `main` and create `ABC-123` from it?

- **Yes (recommended):** `git switch main`, `git pull --ff-only`, `git switch -c ABC-123`
- **No:** create it from where you are, or stay if you're already on it

Use the repository's default branch if it isn't `main`. Before switching, the checkout must be completely
clean, untracked files included. If it isn't, list what's there and let the user deal with it. If the branch
already exists, ask whether to use it. Stop if any step fails.

## 2. Understand the ticket

Read all of it: description, acceptance criteria, comments, linked tickets, attachments. Comments often change
the request. When they disagree with the description, follow the newest word from whoever asked, and say so.

If you can't open it, ask the user to reconnect the tool or paste the text. Never reconstruct a ticket you
couldn't read.

Then read the code it affects. Find where the behavior lives, whether some of it already exists, and the closest
existing feature to follow. Read the repository's instructions for those paths, and `minions:ui-guide` for
interface work.

Summarize in a few lines: the goal, the acceptance criteria as a checklist, and what's out of scope. If the code
contradicts the ticket, say so.

## 3. Agree on the approach

Tell the user how big this is, what it touches, what's risky or undefined, and whether you'd design it first.
Then ask:

- **Build it**
- **Design it first:** write a short design covering the approach and what you rejected, changes by area, data
  and API changes, tests for each criterion, and open questions. Wait for approval.

In the same question, ask about anything that would lead to a really different result. Decide the small things
yourself.

## 4. Add diagrams to the ticket

Follow [design-diagrams.md](references/design-diagrams.md). Do this before writing code. No extra approval is
needed; share the link and go on.

## 5. Build

Check that the branch is right and still clean. Then give the work to one new worker, so this session keeps
its context for review. Give it the ticket, checklist, limits, approach, diagrams, patterns to follow, and
instruction files. It:

- works through the checklist and stays inside the ticket
- writes tests along with the code, following `minions:testing-guide`
- keeps database changes backward compatible: adds tables or nullable columns, and never drops, renames, retypes, or
  tightens something deployed code still uses in the same release
- regenerates API specs and clients, writes migrations the way the repository does, and adds new text to every
  language file, where those apply
- runs the repository's own checks on what it touched, then rereads the diff, because some tools rewrite files
  they weren't asked to
- confirms that each criterion is met by code it can point to
- tells failures it caused apart from ones that were already there
- returns decisions it can't make instead of guessing

If something is unfinished, settle it and use a new worker.

## 6. Offer a review

Ask whether to run `minions:review-and-fix`. Approving the design or the build isn't approval for this. Pass on
the ticket's limits, the checklist, known failures, and any feedback that came with the ticket.

Afterward, run the repository's checks again across everything the branch touched. If the user says no, report
that no review was run.

## 7. Report

- each criterion: met or not, and why
- what changed, by area
- the diagrams' link; update them first if the result differs
- the checks you ran and their real results
- review findings and what happened to each
- anything left undone

## 8. Pull request, if asked

Commit in the repository's style. Ask before pushing. Then open a **draft** using the repository's template, with
the ticket link and test steps someone else could follow. Tick only what's true.
