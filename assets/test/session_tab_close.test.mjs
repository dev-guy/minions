import test from "node:test";
import assert from "node:assert/strict";
import { dialogUnderTab, tabAfterClosing } from "../js/session_tab_close.ts";

const key = (tab) => `${tab.kind}:${tab.sessionId}`;
const tab = (kind, sessionId) => ({ kind, sessionId });

test("selects the right neighbour, else the left", () => {
  const tabs = [tab("agent", "a"), tab("shell", "b"), tab("agent", "c")];
  assert.equal(tabAfterClosing(tabs, "shell:b", key), tabs[2]);
  assert.equal(tabAfterClosing(tabs, "agent:c", key), tabs[1]);
});

test("never selects the closed tab when it comes from an earlier render", () => {
  const tabs = [tab("agent", "a"), tab("agent", "m")];
  // A copy of the first tab, as the stop dialog holds it.
  const stale = { ...tabs[0] };
  assert.equal(tabAfterClosing(tabs, key(stale), key), tabs[1]);
});

test("selects nothing for the last tab or an unknown one", () => {
  assert.equal(tabAfterClosing([tab("shell", "a")], "shell:a", key), undefined);
  assert.equal(tabAfterClosing([tab("shell", "a")], "shell:z", key), undefined);
});

test("puts the stop dialog under its tab, inside the panel", () => {
  const panel = { left: 100, right: 900 };
  const size = { width: 400, height: 200 };
  const at = (left, windowHeight = 1000) =>
    dialogUnderTab({ left, bottom: 50 }, panel, size, windowHeight);
  assert.deepEqual(at(200), { left: 200, top: 56 });
  // Too close to the right edge, so it moves left.
  assert.equal(at(800).left, 500);
  // A tab scrolled partly out of the strip.
  assert.equal(at(40).left, 100);
  // A window too short to fit it below the tab.
  assert.equal(at(200, 240).top, 24);
});
