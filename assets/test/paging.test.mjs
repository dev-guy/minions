import { test } from "node:test";
import assert from "node:assert/strict";
import { clampPage } from "../js/paging.ts";

test("a typed page stays within the pages there are", () => {
  assert.equal(clampPage(3, 5), 3);
  assert.equal(clampPage(0, 5), 1);
  assert.equal(clampPage(-2, 5), 1);
  assert.equal(clampPage(99, 5), 5);
  assert.equal(clampPage(2.7, 5), 2);
  assert.equal(clampPage(Number.NaN, 5), 1);
  assert.equal(clampPage(4, 0), 1);
});
