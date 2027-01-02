import test from "node:test";
import assert from "node:assert/strict";
import { formatJson, lineBlocks } from "../js/json_format.ts";

test("indents like JSON.stringify", () => {
  const value = {
    a: [1, -2.5e3, true, null, { b: [] }, {}],
    'quote " and \\': "{[,:]}\\",
    "": "\n é",
  };
  const expected = JSON.stringify(value, null, 2);
  assert.deepEqual(formatJson(JSON.stringify(value)), { text: expected });
  assert.deepEqual(formatJson(JSON.stringify(value, null, "\t")), {
    text: expected,
  });
  assert.equal(formatJson('\uFEFF { } ').text, "{}");
  assert.equal(formatJson(' "x" ').text, '"x"');
});

test("keeps large numbers, repeated keys and key order", () => {
  assert.equal(
    formatJson('{"b":12345678901234567890,"1":1.0,"b":2}').text,
    '{\n  "b": 12345678901234567890,\n  "1": 1.0,\n  "b": 2\n}',
  );
});

test("invalid JSON comes back unchanged with the reason", () => {
  for (const source of ['{"a": 1, // note\n}', '"open', ""]) {
    const { text, error } = formatJson(source);
    assert.equal(text, source);
    assert.ok(error);
  }
});

test("deep nesting doesn't multiply the output", () => {
  const depth = 5000;
  const { text, error } = formatJson("[".repeat(depth) + "]".repeat(depth));
  assert.equal(error, undefined);
  assert.ok(text.length < depth * 2 * 210);
});

test("blocks break only at line ends", () => {
  const text = "aa\nbbbbbb\nc\n\nd";
  const blocks = lineBlocks(text, 3);
  assert.ok(blocks.length > 1);
  assert.equal(blocks.join("\n"), text);
  assert.deepEqual(lineBlocks("", 3), [""]);
});
