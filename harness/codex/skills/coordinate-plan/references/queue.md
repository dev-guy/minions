# The queue

Each plan's page, `/plans/<id>`, opens on its **Queue** tab. A row is one ticket's change in one repository. It
shows the checkout, whether the row is Ready, Waiting, or Done and why, and the work item's status, branch, and next
step. Clear a table's filters before you search it.

## What rows say

| Row | Do |
|---|---|
| Ready, **Choose a checkout** | Look for work already under way. Otherwise suggest a free checkout of the right repository |
| Ready, **Reserve its checkout** | Check that it's free, clean, and the right repository, then suggest reserving it |
| Ready, **Next step available** | Open the work item and read its recommended next step |
| Waiting on a prerequisite | Say what it waits for and what clears it. If that has happened, show the user the evidence |
| Waiting, checkout reserved for other work | Say which ticket has it. Leave it reserved |
| Waiting, merged but production not confirmed | Report it |
| **Claimed by** someone | Say who, and until when |
| Status is **Awaiting testing** | The user is testing. Look for an answer given after the handover; repeat the handover if they need it |

## Prerequisites

Each one says what clears it: *branch ready*, *PR merged*, *on beta*, *in production*, or *marked Done*. Minions sees
merges by itself. A person confirms beta and production. Done in Linear clears nothing here.

- **Prerequisites not checked** isn't the same as **No prerequisites**. Report it.
- A dependency warning means that Linear, or the ticket's text, names another ticket in the plan. Read both. If it
  looks real, treat it as a blocker until the user decides.

**Done** means that someone marked it. It doesn't prove that anything is running in production.

## After an interruption

Find the exact ticket, checkout, branch, commit, pull request, and session or run before doing anything again. Match
them with what Minions and GitHub show now. The newest terminal in the same folder may belong to something else.

If you can't tell "never started" from "started, result unknown", don't try again. Report what you found.
