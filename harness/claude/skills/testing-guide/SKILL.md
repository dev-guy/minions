---
name: testing-guide
description: "Guidance for deciding what to test, at which level, and how to write tests that fail for the right reason. Use when writing, updating, or reviewing tests."
---

# Testing guide

A test is worth keeping if it fails when users would be hurt and stays quiet when they wouldn't. Use the
repository's framework, helpers, and file layout.

## Decide what deserves a test

Ask what could break, how likely that is, and who would notice. Spend effort on:

- rules and calculations with several outcomes
- anything that moves through states
- permission checks, both allowed and refused
- the bug you just fixed, with a test that fails without the fix
- the seams between parts: requests, stored data, messages, parsing

Skip tests that restate the code: fixed text, styling, plain pass-through, and what the framework or
type checker already guarantees.

## Pick the level

Use the cheapest level that can really catch the failure.

| To prove | Use |
|---|---|
| A rule gives the right answer | A direct test of that function |
| Parts agree with each other | A test that joins the real parts, faking only what is outside the system |
| A person can finish a task | A few tests through the real interface |

If a test needs many fakes, either the level is wrong or the code has too many jobs.

## Write it

1. Name it after the behavior: "rejects an expired invite", not "test validate 2".
2. Set up only what matters to this case. Shared builders with sensible defaults keep the rest out of view.
3. Do one thing.
4. Check what a caller can see: the return value, the stored record, the message on screen.

```ts
test("an expired invite can't be used", async () => {
  const invite = anInvite({ expiresAt: yesterday });

  const result = await accept(invite);

  expect(result).toEqual({ ok: false, reason: "expired" });
  expect(await members(invite.team)).toHaveLength(0);
});
```

That test survives a rewrite of `accept`. One that checked which internal function was called wouldn't.

**See it fail.** Break the code on purpose, or run the test before the fix. A test you've never seen fail
may not be testing anything.

## Fakes

Fake what you don't control: the network, the clock, randomness, paid services. Keep the real version of
what you own where you can. A fake that accepts anything hides mistakes, so make it as strict as the real
thing. Never fake the behavior under test.

## Keep tests steady

- Control time instead of sleeping.
- Wait for a condition, not a delay.
- Give each test its own data, and let tests run in any order.
- Fix or remove a flaky test. A failure people ignore protects nothing.
- Use made-up data that is clearly made up.

## When reviewing

For each changed behavior, name the test that would catch it breaking. Report a gap with the specific
mistake that would slip through, not a coverage percentage.
