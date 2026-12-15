import assert from "node:assert/strict";
import test from "node:test";
import {
  consumeResumedTerminal,
  expectResumedTerminal,
  newlyArrived,
  repoHandoff,
} from "../js/workflow_motion.ts";

test("inbox baselines existing items; each new arrival nudges only once", () => {
  const old = { id: "old" };
  const fresh = { id: "new" };
  const baseline = newlyArrived(undefined, undefined);
  assert.equal(baseline.known, undefined);
  const initial = newlyArrived(baseline.known, [old]);
  assert.deepEqual(initial.arrived, []);
  const next = newlyArrived(initial.known, [old, fresh]);
  assert.deepEqual(next.arrived, [fresh]);
  assert.deepEqual(newlyArrived(next.known, [old, { ...fresh }]).arrived, []);
  assert.deepEqual(newlyArrived(next.known, [old]).arrived, []);
  assert.deepEqual(newlyArrived(next.known, [old, fresh]).arrived, []);
});

const row = (id, status, ticketId = "A", checkoutId = id) => ({
  id,
  ticketId,
  repositoryId: id,
  repository: id,
  identifier: ticketId,
  workItem: { status, checkoutId },
});
test("baton requires an observed start and stop across repos of the same ticket", () => {
  const before = [row("from", "in_development"), row("to", "ready")];
  const after = [row("from", "awaiting_testing"), row("to", "in_development")];
  assert.deepEqual(repoHandoff(before, after), {
    from: after[0],
    to: after[1],
  });
  assert.equal(repoHandoff(after, after), undefined);
  assert.equal(repoHandoff(before, [before[0], after[1]]), undefined);
  assert.equal(
    repoHandoff(before, [after[0], row("to", "in_development", "B")]),
    undefined,
  );
  assert.equal(
    repoHandoff(before, [after[0], row("to", "in_development", "A", null)]),
    undefined,
  );
});

test("a later poll can observe the handoff, but ambiguous and stale sources are skipped", () => {
  const history = new Map();
  const before = [row("from", "in_development"), row("to", "ready")];
  const stopped = [row("from", "awaiting_testing"), row("to", "ready")];
  const after = [stopped[0], row("to", "in_development")];
  assert.equal(repoHandoff(before, stopped, history, 0), undefined);
  assert.deepEqual(repoHandoff(stopped, after, history, 15_000), {
    from: after[0],
    to: after[1],
  });
  assert.equal(repoHandoff(stopped, after, history, 15_001), undefined);
  repoHandoff(before, stopped, history, 0);
  assert.equal(repoHandoff(stopped, after, history, 120_000), undefined);
  assert.equal(
    repoHandoff(
      [...before, row("another", "in_development")],
      [...after, row("another", "awaiting_testing")],
    ),
    undefined,
  );
});

test("a resume marker is scoped to one terminal attachment and expires", () => {
  expectResumedTerminal("resumed", 1000);
  assert.equal(consumeResumedTerminal("fresh", 1001), false);
  assert.equal(consumeResumedTerminal("resumed", 1001), true);
  assert.equal(consumeResumedTerminal("resumed", 1002), false);
  expectResumedTerminal("expired", 1000);
  assert.equal(consumeResumedTerminal("expired", 31_000), false);
});
