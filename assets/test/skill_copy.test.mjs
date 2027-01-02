import assert from "node:assert/strict";
import { test } from "node:test";
import { skillCopy } from "../js/skill_copy.ts";

const skill = {
  id: "1",
  key: "review",
  label: "Review PR",
  template: "{{pr.url}}",
  enabled: true,
};

test("a copy is disabled and keeps everything else but the ID, name and key", () => {
  assert.deepEqual(skillCopy(skill, ["review"]), {
    key: "copy_of_review_pr",
    label: "Copy of Review PR",
    template: "{{pr.url}}",
    enabled: false,
  });
});

test("a second copy gets a key of its own", () => {
  const taken = ["copy_of_review_pr", "copy_of_review_pr_2"];
  assert.equal(skillCopy(skill, taken).key, "copy_of_review_pr_3");
});

test("a long name's copies fit the name and key limits", () => {
  const long = { ...skill, label: "a".repeat(80) };
  const first = skillCopy(long, []);
  const second = skillCopy(long, [first.key]);
  assert.equal(first.label.length, 80);
  assert.equal(first.key.length, 40);
  assert.equal(second.key.length, 40);
  assert.notEqual(second.key, first.key);
});
