import test from "node:test";
import assert from "node:assert/strict";
import { loadTerminalFont } from "../js/terminal_font.ts";

const face = [{}];

test("the web font is usable once all four styles load", async () => {
  const requested = [];
  const fonts = {
    load: async (font) => {
      requested.push(font);
      return face;
    },
  };
  assert.equal(await loadTerminalFont("MesloLGS NF", fonts), true);
  assert.equal(requested.length, 4);
});

test("a style that fails or is missing rejects the whole font", async () => {
  const failing = {
    load: async (font) => {
      if (font.startsWith("italic")) throw new Error("network");
      return face;
    },
  };
  const missing = {
    load: async (font) => (font.startsWith("italic") ? [] : face),
  };
  assert.equal(await loadTerminalFont("MesloLGS NF", failing), false);
  assert.equal(await loadTerminalFont("MesloLGS NF", missing), false);
});

test("a font that takes too long is not used", async () => {
  const fonts = { load: () => new Promise(() => {}) };
  assert.equal(await loadTerminalFont("MesloLGS NF", fonts, 5), false);
});

test("installed fonts need no loading", async () => {
  const fonts = { load: () => assert.fail("should not load") };
  assert.equal(await loadTerminalFont("Menlo", fonts), true);
});
