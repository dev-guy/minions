import test from "node:test";
import assert from "node:assert/strict";
import { tabAfterClosing } from "../js/session_tab_close.ts";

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
