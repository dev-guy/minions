---
name: frontend-architecture-guide
description: "Structural guidance and review criteria for frontend code: where state lives, how data flows, what effects are for, and where module boundaries go. Use when designing or reviewing frontend structure rather than styling."
---

# Frontend architecture guide

Use this to design or review the structure of frontend code. The repository's own patterns come
first: find how it handles state, server data, and routing before judging a change. The examples are
React; the questions apply to any component framework.

## Give every piece of state one owner

For each value the change adds, ask where the truth lives:

| The value | Belongs in |
|---|---|
| Can be computed from other values | Nowhere. Compute it while rendering |
| Comes from the server | The repository's query cache, not a second copy |
| Should survive a reload or be shareable | The URL |
| Matters to one component | That component |
| Matters to a few nearby components | Their closest common parent |
| Matters across distant screens | A shared store or context |

Two copies of one fact will disagree eventually. Copying a prop or query result into local state
needs a reason, such as an unsaved edit, and a rule for what happens when the source changes.

When several values only make sense together, model them as one. A single `status` can't be both
loading and failed; two booleans can.

## Use effects to reach outside the framework

An effect should connect to something external: a subscription, a timer, the DOM, the network. Look
hard at an effect that only sets state from other state. Usually the value can be computed, or the work
belongs in the event handler that caused it.

For the effects that remain:
- Does cleanup undo everything setup did?
- What happens if inputs change while work is in flight? An older response must not replace a newer one.
- Does one effect trigger another? Fold the chain into one transition.

## Keep server data honest

- Fetch through the repository's existing client and cache.
- After a write, say which cached reads are now stale, and refresh them.
- Design loading, empty, error, and stale states. An empty list and a failed request must look different.
- Polling needs an end condition, and shouldn't stack requests when one is slow.

## Draw boundaries where change happens

- Split a component when its parts change for different reasons, not because it reached a line count.
- A component that displays data shouldn't also decide where the data comes from, once either is reused.
- Pass what a child needs. When props travel through layers that ignore them, try composition before a
  global store.
- Extract a shared hook or component when the copies must stay the same. Two pieces of code that happen
  to match today may be free to differ.
- Depend inward: features on shared code, never shared code on a feature.

## When reviewing

Trace one user action from event to screen and back, including the failure. Report a structural
finding only with its cost: the bug it allows, the copies that must be kept in step, or the change it
makes hard. "I'd have done it differently" isn't a finding.
