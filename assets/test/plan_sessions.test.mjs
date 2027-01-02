import assert from "node:assert/strict";
import test from "node:test";
import {
  checkoutSessions,
  headerPlan,
  planProgress,
  readPlanChoice,
  savePlanChoice,
} from "../js/plan_sessions.ts";

const session = (session_id, day, extra = {}) => ({
  session_id,
  checkout_id: "a",
  closed: false,
  inserted_at: `2026-12-${day}T00:00:00Z`,
  ...extra,
});

test("a checkout's open sessions list agents first, newest first", () => {
  const snapshot = {
    occupied_checkouts: [],
    runs: [
      session("old", "01"),
      session("new", "03"),
      session("shown", "04"),
      session("closed", "05", { closed: true }),
      session("elsewhere", "06", { checkout_id: "b" }),
    ],
    terminals: [session("shell", "07")],
  };
  assert.deepEqual(
    checkoutSessions(snapshot, "a", "shown").map(({ kind, session }) => [
      kind,
      session.session_id,
    ]),
    [
      ["agent", "new"],
      ["agent", "old"],
      ["shell", "shell"],
    ],
  );
  assert.deepEqual(checkoutSessions(undefined, "a", "shown"), []);
});

test("progress counts the items that are done", () => {
  assert.equal(
    planProgress([{ state: "done" }, { state: "ready" }, { state: "waiting" }]),
    "1 of 3 done",
  );
  assert.equal(planProgress([]), "0 of 0 done");
});

const [alpha, beta, gone] = ["alpha", "beta", "gone"].map((id) => ({
  id,
  name: id,
}));

test("a session's ticket offers its plans without choosing one", () => {
  const options = [alpha, beta];
  assert.deepEqual(headerPlan(undefined, [], undefined), {
    planId: "",
    options: [],
  });
  assert.deepEqual(headerPlan(undefined, options, undefined), {
    planId: "",
    options,
  });
  assert.equal(headerPlan(undefined, options, "beta").planId, "beta");
  assert.equal(headerPlan(undefined, options, gone.id).planId, "");
});

test("a session started for a plan shows it until another is chosen", () => {
  assert.deepEqual(headerPlan(alpha, [alpha], ""), {
    planId: "alpha",
    options: [],
  });
  assert.deepEqual(headerPlan(alpha, [beta, alpha], undefined), {
    planId: "alpha",
    options: [alpha, beta],
  });
  assert.equal(headerPlan(alpha, [beta], "beta").planId, "beta");
  assert.equal(headerPlan(alpha, [beta], "").planId, "");
  assert.equal(headerPlan(alpha, [beta], gone.id).planId, "alpha");
});

test("each session keeps its own chosen plan, up to a limit", (t) => {
  const saved = new Map();
  globalThis.localStorage = {
    getItem: (key) => saved.get(key) ?? null,
    setItem: (key, value) => saved.set(key, value),
  };
  t.after(() => delete globalThis.localStorage);
  assert.equal(readPlanChoice("one"), undefined);
  savePlanChoice("one", "alpha");
  savePlanChoice("two", "");
  savePlanChoice("one", "beta");
  assert.equal(readPlanChoice("one"), "beta");
  assert.equal(readPlanChoice("two"), "");
  for (let i = 0; i < 99; i++) savePlanChoice(`more-${i}`, "alpha");
  assert.equal(readPlanChoice("one"), "beta");
  assert.equal(readPlanChoice("two"), undefined);
  saved.set("minions.session-plans", "{broken");
  assert.equal(readPlanChoice("one"), undefined);
});
