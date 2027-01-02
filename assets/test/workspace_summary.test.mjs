import assert from "node:assert/strict";
import test from "node:test";
import {
  approvalSessionIds,
  pendingToolApprovalCheckouts,
  unreadSessionIds,
  unreadSessionItems,
  workspaceSummary,
} from "../js/workspace_summary.ts";

const approval = (sessionId, kind = "approval_requested", closedAt = null) => ({
  sessionId,
  kind,
  closedAt,
});
const run = (session_id, checkout_id, status = "running", closed = false) => ({
  session_id,
  checkout_id,
  status,
  closed,
});

test("only open tool approvals tied to a live agent count, once per checkout", () => {
  const checkouts = pendingToolApprovalCheckouts(
    [
      { ...approval("a"), seenAt: "seen" },
      approval("b"),
      approval("done", "response_finished"),
      approval("closed-item", "approval_requested", "today"),
      approval("stopped"),
      approval("closed-run"),
      approval("missing"),
    ],
    [
      run("a", "repo-one"),
      run("b", "repo-one"),
      run("done", "repo-two"),
      run("closed-item", "repo-three"),
      run("stopped", "repo-four", "stopped"),
      run("closed-run", "repo-five", "running", true),
    ],
  );
  assert.deepEqual([...checkouts], ["repo-one"]);
});

test("badge matches are scoped to filtered workspace rows and explicit statuses", () => {
  const rows = [
    { id: "testing", status: "awaiting_testing" },
    { id: "building", status: "in_development" },
    { id: "reviewing", status: "ready_for_review" },
    { id: "released" },
  ];
  const summary = workspaceSummary(rows, new Set(["building", "out-of-scope"]));
  assert.deepEqual([...summary.testing], ["testing"]);
  assert.deepEqual([...summary.approval], ["building"]);
  assert.deepEqual([...summary.development], ["building"]);
  assert.equal(workspaceSummary(rows, undefined).approval.size, 0);
});

test("read approvals stay actionable but closed and unrelated notifications do not", () => {
  assert.deepEqual(
    [
      ...approvalSessionIds([
        {
          kind: "approval_requested",
          sessionId: "a",
          seenAt: "read",
          closedAt: null,
        },
        { kind: "approval_requested", sessionId: "a", closedAt: null },
        {
          kind: "approval_requested",
          sessionId: "closed",
          closedAt: "handled",
        },
        { kind: "response_finished", sessionId: "finished", closedAt: null },
        { kind: "approval_requested", sessionId: null, closedAt: null },
      ]),
    ],
    ["a"],
  );
});

test("any unread open item marks its session, whatever its kind", () => {
  const item = (sessionId, kind, seenAt = null, closedAt = null) => ({
    sessionId,
    kind,
    seenAt,
    closedAt,
  });
  assert.deepEqual(
    [
      ...unreadSessionIds([
        item("approval", "approval_requested"),
        item("question", "question_asked"),
        item("finished", "response_finished"),
        item("read", "question_asked", "today"),
        item("closed", "response_finished", null, "today"),
        item(null, "question_asked"),
      ]),
    ],
    ["approval", "question", "finished"],
  );
});

test("selecting a session reads only its own unread open items", () => {
  const item = (id, sessionId, seenAt = null, closedAt = null) => ({
    id,
    sessionId,
    seenAt,
    closedAt,
  });
  assert.deepEqual(
    unreadSessionItems(
      [
        item("mine", "a"),
        item("read", "a", "today"),
        item("closed", "a", null, "today"),
        item("other", "b"),
        item("none", null),
      ],
      "a",
    ).map(({ id }) => id),
    ["mine"],
  );
});
