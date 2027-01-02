---
name: create-ticket
description: "Turn rough notes into a Linear ticket that is quick to scan: the problem, possible solutions, and acceptance criteria. Asks for what's missing. Use when asked to write or file a ticket or story."
argument-hint: "[notes, context, or links]"
---

# Create a ticket

Write one ticket that someone can understand in a minute and act on without asking you anything.

Read [shared-rules.md](../../references/shared-rules.md) and [host.md](../../references/host.md) first.

## 1. Find out what's needed

Start with what the user said and what the conversation and links already show. Then ask for the rest, at most
three short questions at a time. Rough answers are fine.

| Needed | Ask |
|---|---|
| Team | Which Linear team owns it? Look the teams up. Don't assume from the repository |
| Problem | What happens now, where, and to whom? For a bug, how do you make it happen? |
| Impact | What does it block, slow down, or get wrong? |
| Result | What should happen instead? |
| Proof | How will someone check that it's done? Suggest checks from what you know, and ask about gaps |

Ask once whether there are ideas, limits, or links to include, and whether to set a project, assignee, priority,
labels, or due date. "No" is a fine answer.

Never fill a gap with a guess. That includes targets, deadlines, and product decisions.

## 2. Write it

Title: short and specific, taken from the problem or the result.

```markdown
## Problem Description

One sentence that says what's wrong.

- **Where and who:** ...
- **Now:** ...
- **Impact:** ...
- **Instead:** ...

## Optional Solutions

Ideas, clearly marked as ideas. Or "None proposed yet." State a real limit as a limit.

## Acceptance Criteria

- [ ] One result someone can check
- [ ] Another
```

Make it easy on the reader:

- main point first, short sentences, everyday words
- one idea per bullet, no nested lists, little bold
- what happens, not "improve the experience"
- enough detail to do the work without opening the links

Drop bullets that add nothing, and add steps to reproduce when they help. Every criterion comes from something
you were told, and holds whichever solution is chosen.

## 3. Create it

Show the title, text, team, and settings. If the user asked you to create it, go ahead. If they asked for a
draft, wait.

Create it once, then read it back and check it. Fix mistakes on that ticket. If you can't tell whether it was
created, search before trying again; two tickets are worse than none.

Reply with a link and the title. If it couldn't be created, say why and give the finished text.
