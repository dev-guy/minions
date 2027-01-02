import assert from "node:assert/strict";
import test from "node:test";
import { skillFitsFolder } from "../js/skill_git.ts";

test("skills that need Git are left out of folders without .git", () => {
  for (const requires of [["git"], ["pr"], ["ticket"], ["git", "pr"]]) {
    assert.equal(skillFitsFolder({ requires }, false), false);
    assert.equal(skillFitsFolder({ requires }, true), true);
  }
  assert.equal(skillFitsFolder({ requires: [] }, false), true);
});
