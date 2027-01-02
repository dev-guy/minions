# Scenario review

For `review-pr`. Reading code line by line misses what happens when operations repeat, overlap, or stop
halfway. The `review-changes` worker does this first, before judging quality.

## Describe the behavior

Write down who or what starts the changed behavior, the state it starts from, what it reads and writes, what
other systems it calls, and what people see at the end. Then list what must always be true, such as "an
order is charged once". Take this from the code and contracts, and mark what you assumed.

## Walk through the risky cases

Pick the ones that could really happen here. Follow real values from start to finish.

- The normal case
- The same request twice, or a retry after a timeout that had actually worked
- A failure after some of the work is saved
- Two people or jobs at once, or replies that arrive in the wrong order
- Old records, missing values, and records deleted along the way
- Old and new versions of the code running together during a deploy
- Permission taken away between looking and acting

## Follow what changed outward

- **A changed contract** (a signature, message, stored format, setting, or default): find everyone who relies
  on it, including by text search for names used as strings.
- **A new caller of code that writes:** find out what earlier callers checked first, and whether this one
  does too.
- **A shared record:** find everything else that writes it. A lock or condition helps only if every writer
  uses it, with the same key.
- **One thing that became many:** recheck filters, joins, counts, and screens that expected one.

## Migrations

Read how the migration tool orders work, uses transactions, and records progress. On tables that already hold
data, check:

1. applying it
2. undoing it, and what is lost
3. applying it again after undoing it
4. undoing it after the new code has written data
5. stopping halfway, then trying again

A migration may be one-way on purpose. Then look for the recovery plan instead of an undo.

## Record the evidence

For each case give the starting state, the steps, what should happen, what does happen, and how you know:

- **Ran it:** the command, the setup, and the result
- **Read it:** the exact lines that decide the outcome
- **Not checked:** what is missing

To call a case safe, name the code that prevents the problem. "There's a guard nearby" isn't enough.

Run things only where they can't do harm: outside the checkout, on throwaway data, never on a shared or
production system. Keep the effort in line with the risk. Don't build a test framework to check one
condition.
