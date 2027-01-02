import test from "node:test";
import assert from "node:assert/strict";
import { findFileLinks } from "../js/terminal_file_links.ts";

const columns = 40;

// Rows are strings; a leading "↩" marks a row the terminal wrapped.
function buffer(rows) {
  const lines = rows.map((row) => {
    const isWrapped = row.startsWith("↩");
    const cells = [];
    for (const char of isWrapped ? row.slice(1) : row) {
      const width = char === "❌" ? 2 : 1;
      cells.push([char, width]);
      if (width === 2) cells.push(["", 0]);
    }
    while (cells.length < columns) cells.push(["", 1]);
    return {
      isWrapped,
      length: cells.length,
      getCell: (x) => ({
        getChars: () => cells[x][0],
        getWidth: () => cells[x][1],
      }),
    };
  });
  return { length: lines.length, getLine: (y) => lines[y] };
}

const paths = (rows, row = 1) =>
  findFileLinks(buffer(rows), row, columns).map((link) => link.path);

test("finds absolute Markdown paths and leaves out what surrounds them", () => {
  assert.deepEqual(paths(["Read(/a/b.md), `/c/D.MD`. /e/f.md:12"]), [
    "/a/b.md",
    "/c/D.MD",
    "/e/f.md",
  ]);
  assert.deepEqual(paths(["file:///a/my%20notes.md"]), ["/a/my notes.md"]);
});

test("finds absolute JSON paths", () => {
  assert.deepEqual(paths(["Wrote /a/b.json, (/c/D.JSON)"]), [
    "/a/b.json",
    "/c/D.JSON",
  ]);
  assert.deepEqual(paths(["/a/notes.md.json"]), ["/a/notes.md.json"]);
  assert.deepEqual(paths(["/a/b.jsonl /a/b.json5 b.json"]), []);
});

test("ignores web addresses, relative paths and other extensions", () => {
  assert.deepEqual(paths(["https://x.com/a.md docs/a.md ~/b.md"]), []);
  assert.deepEqual(paths(["/a/b.mdx /a/b.md.bak /a/b.txt"]), []);
});

test("the range covers the path's cells, counting wide characters", () => {
  const [link] = findFileLinks(buffer(["❌ /a/b.md ok"]), 1, columns);
  assert.deepEqual(link.range, {
    start: { x: 4, y: 1 },
    end: { x: 10, y: 1 },
  });
});

test("a path the terminal wrapped is one link from either row", () => {
  const start = `/${"a".repeat(columns - 1)}`;
  for (const row of [1, 2])
    assert.deepEqual(paths([start, "↩/b.md done"], row), [`${start}/b.md`]);
});

test("a path broken at the right edge and indented is joined", () => {
  const start = `  /${"a".repeat(columns - 5)}`;
  const rows = [start, "  bc/d.md", "  next"];
  for (const row of [1, 2])
    assert.deepEqual(paths(rows, row), [`${start.trim()}bc/d.md`]);
  assert.deepEqual(paths(rows, 3), []);
});

test("rows that end early, or with a whole path, stay separate", () => {
  assert.deepEqual(paths(["/short", "x/b.md"], 2), []);
  const whole = `/${"a".repeat(columns - 4)}.md`;
  assert.deepEqual(paths([whole, "more.md"], 1), [whole]);
});
