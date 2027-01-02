---
name: run-bot-reviews
description: "Ask your team's review bots in Slack to review a pull request, wait for them and CodeRabbit, check what they say, fix what the user picks, and ask again after the user pushes. Use to take a pull request through bot review before people look at it."
argument-hint: "<PR> reviewers: <names> [config: <file>] [channel: <#name>]"
---

# Run bot reviews

Take a pull request through its bots: request, wait, check, fix, repeat. The user tests, commits, and pushes.

Read [shared-rules.md](../../references/shared-rules.md), [host.md](../../references/host.md), and
[finding-verification.md](../../references/finding-verification.md) first.

## Limits

- Never commit, push, or merge.
- Never dismiss a review or change its state. Asking for a new one replaces an old one.
- Never message a person until the user has approved the exact recipients and text. Running this skill isn't
  approval.
- Post only in the chosen channel, in one thread.

## Setup

A configuration file maps repositories to Slack channels, and people to their GitHub logins, Slack IDs, and bots.
This skill holds none of that. Use the file passed as `config:`, or else `$MINIONS_BOT_REVIEWS_CONFIG`, or else
`~/.config/minions/bot-reviews.md`, and say which. If the one named is missing, stop; don't try the next.
[The example](references/bot-reviews-config.md) shows the format. If a needed entry is missing, stop and ask.
Never guess an ID or take one from a message.

- **Reviewers:** match each to one row by exact GitHub login or by name. If two could match, ask.
- **Channel:** the one the user named, or else the repository's default. Match names exactly. If neither
  settles it, ask.
- **Thread:** look in the channel first for the user's own earlier post with this pull request's full link, and
  reuse the newest one. If there isn't one, start one with a post holding only the pull request's link and
  current title. Everything else is a reply in it. Don't ask the user for a thread link.
- **CodeRabbit** runs by itself. Always wait for it, and never ask for it in Slack.

Keep a log in a working folder outside the checkout: the pull request, commits, thread, when each request was
sent, findings with IDs and outcomes, and what the user decided. Update it before every wait and message, so an
interrupted run can continue. On resuming, compare it with GitHub and Slack first. If you aren't sure a message
was sent, look before sending it again.

## 1. Ask for reviews

Skip this in the first round if the user says reviews were already requested. Then wait only for those still
missing, counting from when they were asked.

1. **See who is awake.** Mention the bots in the thread: `@bot1 @bot2 Are you running?` Check every 15 seconds,
   for up to two minutes. A bot may answer in the channel instead. A bot that says it is working hasn't
   answered yet. Anything but a clear yes is a no.
2. If one isn't running, show the user what it said and ask what to do.
3. Note the UTC time, then ask in one line: `@bot1 @bot2 Please review <PR link>`. Use the bots' IDs, not
   the people's, and put no other pull request link in the message.

## 2. Wait

Start this in the background:

```sh
python3 <this skill's folder>/scripts/wait_for_reviews.py --repo <owner/name> --pr <number> \
  --since <UTC time of the request> --reviewer <GitHub login> --coderabbit <full head commit>
```

Repeat `--reviewer` for each one. Don't check GitHub yourself meanwhile. The last line says how it ended:

| Result | Do |
|---|---|
| `ALL_IN` | Go on |
| `TIMED_OUT` | Say who is missing. Ask whether to wait longer, ask again, or go on without them |
| `FAILED` | GitHub couldn't be read. Report the error and stop |

To continue an interrupted wait, pass the `until=` number it printed as `--until`, with the same `--since`.

**Bots fail in Slack, not on GitHub.** About every five minutes, read the thread for a reply after your request
that means no review is coming: an error, a refusal, a timeout, or a question back. Progress notes don't count,
and bots often edit one message, so read its latest text. If a bot failed, quote it and ask whether to try again
or go on without it.

If CodeRabbit's result says it paused or skipped, no new review is coming from it. Say so.

## 3. Gather and check

- **CodeRabbit:** every unresolved thread on the pull request, however old.
- **Each other bot:** its newest finished review.

The checkout must be at the pull request's head. Take a snapshot and check every finding, including ones that
claim to be fixed. Don't resolve a thread because a finding couldn't be settled.

## 4. Let the user choose

List the confirmed findings with ID, level, location, consequence, and proposed change, worst first. Recommend
some, and offer all, recommended, or none. Wait for the answer.

- **Not picked:** deferred. Leave its thread open.
- **Declined on purpose:** if it's critical or important, reply with the user's reason. For CodeRabbit, then
  resolve the thread.
- **Rejected by the check:** reply with the evidence. For CodeRabbit, then resolve the thread.

If nothing is picked, go to **Finished?**

## 5. Fix

Give the chosen findings to a new worker with the evidence, the ticket's limits, and the instruction files. It
fixes only those, runs the relevant tests, and reports each as fixed, disputed, or blocked. Check a disputed
one again before deciding.

Then ask whether to run `minions:review-and-fix` on the result. Fixing isn't permission to run it. If the user
says no, report that the local review didn't run.

## 6. Hand over

Stop. Tell the user the changes are ready to test, commit, and push. If someone has already approved the pull
request, warn that pushing may cancel that approval in some repositories, and name them.

Wait until the user says it's pushed. Check that the head really changed.

## 7. Ask again

Ask only the bots whose critical or important findings this push fixed. The rest don't need to look again.
CodeRabbit reruns by itself. Return to step 1.

## Finished?

The bots are done when:

- every review you're still expecting has arrived
- every critical finding is fixed, or declined with a reason on the pull request
- CodeRabbit has no unresolved threads

Deferred important findings don't block this, but list them. If something is missing, say what, and stop.

Then suggest asking people. For each reviewer whose person hasn't approved and has a Slack ID, draft one line:
`Hi <first name>, <PR link> (<current title>) is ready for your review.` Leave out the user. Show all the drafts
and the thread note, and send only what the user approves, once each. After a message is delivered, reply in the
thread: `I asked <name> to review <PR link>.`

## Report

The head commit, who reviewed, bots that failed, what was fixed, declined, or deferred, open CodeRabbit threads,
messages sent or not sent, and the log's path.
