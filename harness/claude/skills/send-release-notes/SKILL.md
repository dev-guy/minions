---
name: send-release-notes
description: "Send yourself a Slack message listing a release's Linear tickets, with links to each ticket and its pull requests. Use when asked for release notes for a set of tickets."
argument-hint: "<release name> <TICKET-ID> [TICKET-ID...]"
---

# Send release notes

Send the user a short Slack message they can forward.

Read [shared-rules.md](../../references/shared-rules.md) and [host.md](../../references/host.md) first.

## 1. Read the request

`Beta release 1.0.780 ABC-101 ABC-102` is a name followed by ticket IDs. The name is everything before the first
ID, kept as written. If it's in quotes, use what's inside. Put IDs in capitals, drop repeats, and keep the
order. Ask if either part is missing.

## 2. Look up the tickets

Get each ticket's title and link from Linear, and use the title as written. If one doesn't exist, ask whether to
leave it out.

## 3. Find the pull requests

1. Use the GitHub pull requests attached to the ticket.
2. If there are none, search, and keep only those with the ID in the **title**:

   ```sh
   gh search prs "<ID>" --owner <owner> --match title --json number,title,url,state
   ```

   Take the owner from the other tickets' pull requests, or from this repository. Otherwise ask.
3. Drop any that were closed without merging. A ticket can have several. If none are left, write
   `no PR found`.

## 4. Send it

```
**🚀 Beta release 1.0.780**

- **[ABC-101](ticket link)** Title · [PR #12](link), [PR #15](link)
- **[ABC-102](ticket link)** Title · _no PR found_
```

If the pull requests come from more than one repository, write `web#12` instead of `PR #12`.

Send it to the user's own Slack account and nowhere else. Turn link previews off if the tool lets you. If you
aren't sure which account is theirs, ask.

Reply with the message's link and any tickets that had no pull request.
