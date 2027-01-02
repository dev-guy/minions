---
name: coordinate-plan
description: "Move one ticket of a Minions plan forward, one approved step at a time: read the plan's queue, claim the item, start the right skill, check the result, and hand over for testing. Use when asked to run or coordinate a Minions plan."
argument-hint: "<plan ID or name> [ticket]"
---

# Coordinate a plan

Minions holds the plan and starts the work. You choose the next step, get it approved, start it in Minions, and
check what happened. Other sessions write the code.

Read [shared-rules.md](../../references/shared-rules.md) and [host.md](../../references/host.md) first. Use these
as you need them:

- [queue.md](references/queue.md): what the queue shows, and what to do about it
- [plan-api.md](references/plan-api.md): reading, claiming, and recording evidence
- [starting-work.md](references/starting-work.md): starting skills and watching them

Minions is at `http://localhost:4107` unless the user says otherwise. With `MINIONS_TOKEN` set, use the API.
If it's missing or refused, say so first, with the fix from [plan-api.md](references/plan-api.md), then use the
signed-in page. If neither works, stop and say so.

## Rules

- **One ticket and one new step per turn.** If the user names a ticket that's blocked, report that. Don't
  switch to another.
- **Never use subagents.** The user wants to watch the work, and a subagent hides it. Start reviews, fixes,
  investigations, and other ticket work as a skill in the ticket's checkout, so it runs in a Minions session they can
  open. If no skill fits, say so and ask how they want it done. A request for a fresh context means a new session in
  that checkout.
- **Database changes must be backward compatible.** Deployed code must keep working against the new schema. Add tables
  or nullable columns; never drop, rename, retype, or tighten something deployed code still uses in the same release.
- **Look first.** Until the user tells you to act, only report the next step, its checkout, and what's in
  the way. A plan or a "Ready" row isn't permission.
- **Approval comes from the chat.** Once told to act, do the steps the user named, and ask about any others.
  - An OK to push or to request reviews works once, and covers the ticket's own branch, never a merge.
  - Production always needs its own OK.
- **Some things only a person does:** clear or add prerequisites, confirm a deployment, and mark
  work done. The page would let you. Don't.
- **Claim before you act.** Claim each item the step touches, then read the queue again, since it may have changed.
  If someone else has it, stop and say who. Without the API you can't claim, so ask the user to confirm that no
  other coordinator is working on the ticket.
- **Don't repeat a step whose result you don't know.** Find out what happened first.

## 1. Find the work

Open the plan by ID, or by a name that matches exactly one. Read the queue in order. A ticket that changes
several repositories has a row for each, so read all of its rows.

Prefer work that has already started. Report prerequisites nobody has checked, and tickets that look like they
block this one, even on a Ready row.

## 2. Do the next step

Every ticket goes in this order: reserve the checkout, build, test, review locally, ask the bots for reviews and fix
what they find, test again, ask a person to review, then deploy to beta. Work out where the ticket is and suggest the
next step. Don't skip or reorder steps unless the user says to, and report any that were skipped. The order isn't
approval.

| Step | How | Before you start |
|---|---|---|
| Build | `implement-ticket` | A free, clean checkout of the right repository, reserved for this ticket. If it depends on another branch, start from that one, and check that its work is committed. Ask the user which agent, model, and effort to use, fill in the form, and let them click **Start** or **YOLO** |
| Test what you can | A shell in that checkout | The user's and the repository's rules on which tests may run |
| **Hand over** | See below | The build and your checks are finished |
| Review it locally | `review-and-fix` | The user says the first test passed, and no other session is changing the checkout. Ask which agent, model, and effort to use, and let the user start it, as for a build. The user picks the fixes. If they don't want this review, skip it and say so. Afterwards, list what it changed and ask once before pushing |
| Ask for reviews | `run-bot-reviews` | The first test passed, the local review is finished or skipped, and the user approved the push. There's a pull request with that code. Ask which agent, model, and effort to use, and let the user start it, as for a build |
| Act on reviews | `run-bot-reviews` again; it finds the same thread | Reviews have arrived. Don't ask for new ones. Ask which agent, model, and effort to use, and let the user start it |
| **Test and hand over again** | See below | The bots' reviews and their fixes are finished. This test covers the changes from both reviews |
| Ask a person to review | A message to the reviewer | The second test passed, and the tested commit is pushed. Confirm the person and the message with the user first |
| Release candidate | `create-release-candidate` | A person has reviewed each ticket; report any that nobody approved. The user's exact list of branches and name |
| Deploy to beta | `manage-release` | That exact candidate, permission to deploy, and a beta nobody else is using |
| Deploy to production | `manage-release` | The user asked for that exact version. Let them answer its question |

When you test, use the change the way a person would. Passing unit tests isn't that. Record each finished test
as evidence for the exact commit. If something needs a person or an environment you don't have, say what's left.

## 3. Hand over for testing

At both test steps, **stop** once your checks are finished. The user tests before the ticket moves on. Set the item to
**Awaiting testing**, record the commit and a hash of any uncommitted changes, release the claim, and tell the user:

- what changed, with a link to the ticket's diagrams
- how to try it: where, which settings, and what they should see
- what has been checked, and what hasn't
- the checkout, the branch, and whether anything is uncommitted

Go on only after one of these, given **after** the handover:

| The user | Then |
|---|---|
| Says it's tested and to go ahead | After the first test, start on the local review. After the second, commit and push once, then ask a person to review |
| Moves it to **Ready for review** | The same, but ask once before pushing |
| Reports a problem, or moves it to **In development** | Send it back to be fixed, then hand over again |

Silence, passing tests, and a finished review aren't answers. Before pushing, compare the checkout with what you
recorded. If it differs, ask whether those files were part of the test. If neither review changed any
code, say so at the second test and ask whether they want to test again. Any change after that test needs a new handover.

## 4. Keep the status right

Change the item's status in the page once a step is confirmed, and read it back. The step's permission covers it.

| Confirmed | From | To |
|---|---|---|
| The build is running | New, Ready | In development |
| The build, or the bots' reviews and their fixes, and your checks are finished | In development, Reviews returned, Addressing reviews | Awaiting testing |
| The user says testing passed | Awaiting testing | Ready for review |
| The user reports a problem | Awaiting testing | In development |
| Reviews were requested | Ready for review | Awaiting review |
| Every expected review is in | Awaiting review | Reviews returned |
| Someone is fixing that feedback, or a person's | Reviews returned, Awaiting human approval | Addressing reviews |
| The second test passed, nothing is left to fix, and a person was asked to approve | Ready for review | Awaiting human approval |

The user sometimes wants reviews before testing. "Ready for review" in chat is then an OK to ask for reviews, not proof
of testing. Go ahead, leave the status alone, and list what's still untested.

If the item isn't at **From**, leave it and report that; the user may have moved it. Your own tests never count as
the user's. **Awaiting human approval** means someone was asked, not that they approved; set it as soon as the
message is sent. The user sets every other status, including **Approved**, and **On beta** after a deployment.

## 5. Finish the turn

Stay with a step until it's done or needs the user. Release the claim then. If you don't know how the step ended,
keep the claim, let it run out, and say so.

Report the ticket, the step, links and evidence, any claim you still hold, and one next action.

Don't release checkouts. If a ticket looks completely finished, in production, with nothing uncommitted, unpushed,
or running, say that its checkout could be released.

To change a rule here, change the Claude, Codex, and Antigravity copies of this skill, and any other coordinator skill the user keeps.
Put new rules in the skill, not in an agent's memory.
