import test from "node:test";
import assert from "node:assert/strict";
import {
  fuzzyMatch,
  fuzzyMatches,
  fuzzyRank,
  nameMatcher,
} from "../js/fuzzy_match.ts";

test("matches characters in order, ignoring case and spaces", () => {
  assert.ok(fuzzyMatches("minions-ex", "mnx"));
  assert.ok(fuzzyMatches("Minions-EX", "MIN ex"));
  assert.ok(fuzzyMatches("anything", ""));
  assert.ok(!fuzzyMatches("minions-ex", "xm"));
  assert.ok(!fuzzyMatches("minions", "minionsx"));
});

test("prefers a contiguous match for highlighting", () => {
  assert.deepEqual(fuzzyMatch("a-ex-ex", "ex"), [2, 3]);
  assert.deepEqual(fuzzyMatch("minions-ex", "mnx"), [0, 2, 9]);
});

test("ranks tighter, earlier matches first", () => {
  assert.deepEqual(
    fuzzyRank(["minions-ex", "ex-minions", "mx", "other"], "mx"),
    ["mx", "minions-ex"],
  );
  assert.deepEqual(fuzzyRank(["b-ex", "ex", "a-ex"], "ex"), [
    "ex",
    "a-ex",
    "b-ex",
  ]);
});

test("an exact name keeps only that name; other text matches fuzzily", () => {
  const names = ["repo", "repo-2", "my-repo-old"];
  assert.deepEqual(names.filter(nameMatcher(names, " Repo ")), ["repo"]);
  assert.deepEqual(names.filter(nameMatcher(names, "rp")), names);
  assert.deepEqual(names.filter(nameMatcher(names, "")), names);
});
