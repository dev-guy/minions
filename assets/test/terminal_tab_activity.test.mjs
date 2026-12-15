import assert from "node:assert/strict";
import test from "node:test";
import {
  activityTickDuration,
  activityTickInterval,
  shouldTick,
} from "../js/terminal_tab_activity.ts";

test("only live output starts a bounded tick, independent of snapshots", () => {
  assert.equal(shouldTick(false, "replayed or stale", undefined, 0), false);
  assert.equal(shouldTick(true, "", undefined, 0), false);
  assert.equal(shouldTick(true, undefined, undefined, 0), false);
  assert.equal(shouldTick(true, "output", undefined, 0), true);
  assert.equal(shouldTick(true, "burst", 0, activityTickDuration), false);
  assert.equal(shouldTick(true, "next burst", 0, activityTickInterval), true);
  assert.equal(shouldTick(false, "ended", 0, activityTickInterval), false);
});
