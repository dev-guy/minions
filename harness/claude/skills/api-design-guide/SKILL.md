---
name: api-design-guide
description: "Guidance and review criteria for HTTP APIs: contracts, access control, failures, lists, data changes, and migrations. Use when designing, changing, or reviewing endpoints and the queries behind them."
---

# API design guide

An API is a promise to code you can't see. Judge a change by what its callers will experience. Follow
the repository's own conventions for naming, status codes, and layout; consistency beats preference.

## Before adding an endpoint

Check whether an existing one already serves the need or could with a small addition. Decide who will
call it, how often, and what they'll do when it fails.

## The contract

- Name things after what callers know, not after tables or internal services.
- Adding an optional field is safe. Removing or renaming one, tightening validation, or changing a
  default or an ordering can break callers. Find them before changing it, and plan the overlap.
- Distinguish absent, empty, and null, and mean it.
- Keep the published schema and any generated client in step with the code.
- Return only fields someone needs. Every extra one is another promise.

## Access

Answer three questions for every route, separately:

1. Who is calling?
2. May they perform this kind of action?
3. May they do it to *this* record?

The third is the one that gets missed. An ID from the request proves nothing about ownership, so put the
check in the query or right next to it. Decide whether a refusal reveals that the record exists. Routes
that are public on purpose should say so in the code.

## Input and failure

- Check input where it enters, and reject what you don't understand rather than guessing.
- Give callers a stable error code to act on and a message a person can read. Keep stack traces, SQL,
  and internal names in the server's logs.
- Tell the caller's mistake apart from the server's failure. Never report success for work that didn't
  happen, or turn an outage into an empty result.
- Calls to other systems need a time limit and a decision about what happens when it runs out.

## Writes

Networks repeat requests. Ask what happens if this one arrives twice, or if two people send it at once.
Use a unique constraint, an idempotency key, or a version check, not a hopeful read followed by a write.
Keep changes that must succeed together in one transaction, and keep slow outside calls out of it.

## Lists

Anything that can grow needs a limit the server enforces, a stable order, and a way to continue. Filter
and sort in the database. Look for a query inside a loop, and for a filter with no index on a big table.

## Schema changes

Old and new code run side by side during a deploy, so each step must work with both. Usually that means
adding first, filling in the data, moving readers and writers over, and removing last. Check how long
each statement locks a table at real size, and what going back would lose.

## Private data

Apply [private data](../../references/private-data.md) to responses, logs, errors, and addresses.

## When reviewing

Follow one request from the route to storage and back, then try it as a stranger, as the wrong
customer, twice at once, and with the database down. Report what the caller would see.
