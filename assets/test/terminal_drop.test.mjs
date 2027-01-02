import test from "node:test";
import assert from "node:assert/strict";
import {
  dragHasPaths,
  droppedPaths,
  pastedPaths,
  shellQuote,
} from "../js/terminal_drop.ts";

test("only file and URI drags are accepted", () => {
  assert.ok(dragHasPaths(["Files"]));
  assert.ok(dragHasPaths(["text/uri-list", "text/plain"]));
  assert.ok(!dragHasPaths(["text/plain"]));
});

test("file URLs become local paths; comments and other URLs are skipped", () => {
  assert.deepEqual(
    droppedPaths(
      "# from an editor\r\nfile:///Users/me/My%20Notes/a.md\r\nhttps://example.com/x\nfile://localhost/tmp/b\nfile://server/share/c\nnot a url",
    ),
    ["/Users/me/My Notes/a.md", "/tmp/b"],
  );
});

test("paths are quoted for the shell", () => {
  assert.equal(shellQuote("/tmp/plain-name_1.txt"), "/tmp/plain-name_1.txt");
  assert.equal(shellQuote("/tmp/a b"), "'/tmp/a b'");
  assert.equal(shellQuote("/tmp/it's $HOME"), `'/tmp/it'\\''s $HOME'`);
  assert.equal(pastedPaths(["/a", "/b c"]), "/a '/b c' ");
  assert.equal(pastedPaths([]), "");
});
