import { afterEach, test } from "node:test";
import assert from "node:assert/strict";
import {
  clampSidebarWidth,
  storedSidebarWidth,
  storeSidebarWidth,
} from "../js/sidebar_width.ts";

function useStorage(entries = {}) {
  const items = new Map(Object.entries(entries));
  globalThis.localStorage = {
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => items.set(key, value),
    removeItem: (key) => items.delete(key),
  };
}

afterEach(() => {
  delete globalThis.localStorage;
});

test("the sidebar stays between its narrowest and widest", () => {
  assert.equal(clampSidebarWidth(350.4, 1600), 350);
  assert.equal(clampSidebarWidth(20, 1600), 220);
  assert.equal(clampSidebarWidth(5000, 1600), 640);
});

test("the sidebar takes at most half of the window", () => {
  assert.equal(clampSidebarWidth(600, 1000), 500);
  assert.equal(clampSidebarWidth(600, 300), 220);
});

test("a chosen width is remembered until it is reset", () => {
  useStorage();
  assert.equal(storedSidebarWidth(), null);
  storeSidebarWidth(410);
  assert.equal(storedSidebarWidth(), 410);
  storeSidebarWidth(null);
  assert.equal(storedSidebarWidth(), null);
});

test("an unusable stored width, or no storage, gives the default", () => {
  useStorage({ "minions.sidebar-width": "wide" });
  assert.equal(storedSidebarWidth(), null);
  delete globalThis.localStorage;
  assert.equal(storedSidebarWidth(), null);
  assert.doesNotThrow(() => storeSidebarWidth(300));
});
