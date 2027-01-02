import assert from "node:assert/strict";
import { beforeEach, mock, test } from "node:test";
import { localFilePath } from "../js/routes.ts";
import { registerFileLinks } from "../js/terminal_file_links.ts";
import {
  cellBesideLink,
  createLinkHover,
  createLinkMouseFilter,
  describeLink,
  linkCardPosition,
  linkHref,
} from "../js/terminal_link_hover.ts";

const url = (text) => ({ kind: "url", text });
const anchor = () => ({ x: 0, top: 0, bottom: 0 });

function setup() {
  let card = null;
  const hover = createLinkHover(
    (link) => (card = link.text),
    () => (card = null),
  );
  return { hover, card: () => card };
}

beforeEach(() => {
  mock.timers.reset();
  mock.timers.enable({ apis: ["setTimeout"] });
});

test("the card shows after a pause on the link and hides after leaving it", () => {
  const { hover, card } = setup();
  hover.enter(url("a"), anchor);
  mock.timers.tick(299);
  assert.equal(card(), null);
  mock.timers.tick(1);
  assert.equal(card(), "a");
  hover.leave();
  mock.timers.tick(299);
  assert.equal(card(), "a");
  mock.timers.tick(1);
  assert.equal(card(), null);
});

test("passing over a link shows nothing", () => {
  const { hover, card } = setup();
  hover.enter(url("a"), anchor);
  mock.timers.tick(100);
  hover.leave();
  for (let elapsed = 0; elapsed < 1000; elapsed += 10) {
    mock.timers.tick(10);
    assert.equal(card(), null);
  }
});

test("the card is placed where the pointer is when it shows", () => {
  let shownAt;
  let x = 1;
  const hover = createLinkHover(
    (_link, at) => (shownAt = at.x),
    () => {},
  );
  hover.enter(url("a"), () => ({ x, top: 0, bottom: 0 }));
  x = 50;
  mock.timers.tick(300);
  assert.equal(shownAt, 50);
});

test("a redraw under a still pointer neither delays nor hides the card", () => {
  const { hover, card } = setup();
  const redraw = () => {
    hover.leave();
    hover.enter(url("a"), anchor);
  };
  hover.enter(url("a"), anchor);
  mock.timers.tick(200);
  redraw();
  mock.timers.tick(100);
  assert.equal(card(), "a");
  redraw();
  mock.timers.tick(1000);
  assert.equal(card(), "a");
});

test("the card stays while the pointer is on it, whichever event comes first", () => {
  for (const cross of [
    (hover) => (hover.leave(), hover.hold()),
    (hover) => (hover.hold(), hover.leave()),
  ]) {
    const { hover, card } = setup();
    hover.enter(url("a"), anchor);
    mock.timers.tick(300);
    cross(hover);
    mock.timers.tick(5000);
    assert.equal(card(), "a");
    hover.release();
    mock.timers.tick(300);
    assert.equal(card(), null);
  }
});

test("moving to another link replaces the card", () => {
  const { hover, card } = setup();
  hover.enter(url("a"), anchor);
  mock.timers.tick(300);
  hover.leave();
  hover.enter(url("b"), anchor);
  assert.equal(card(), null);
  mock.timers.tick(300);
  assert.equal(card(), "b");
});

test("a dismissed card stays away until the pointer returns to the link", () => {
  const { hover, card } = setup();
  hover.enter(url("a"), anchor);
  mock.timers.tick(300);
  hover.dismiss();
  assert.equal(card(), null);
  hover.leave();
  hover.enter(url("a"), anchor);
  mock.timers.tick(1000);
  assert.equal(card(), null);
  hover.leave();
  mock.timers.tick(0);
  hover.enter(url("a"), anchor);
  mock.timers.tick(300);
  assert.equal(card(), "a");
});

test("dismissing before the card shows cancels it", () => {
  const { hover, card } = setup();
  hover.enter(url("a"), anchor);
  hover.dismiss();
  mock.timers.tick(1000);
  assert.equal(card(), null);
});

test("dismissing from the card lets the link show it again", () => {
  const { hover, card } = setup();
  hover.enter(url("a"), anchor);
  mock.timers.tick(300);
  hover.leave();
  hover.hold();
  hover.dismiss();
  hover.enter(url("a"), anchor);
  mock.timers.tick(300);
  assert.equal(card(), "a");
});

test("the card touches the pointer's row and stays inside the terminal", () => {
  const frame = { left: 100, top: 50, width: 600 };
  const card = { width: 200, height: 60 };
  const at = (x, top) =>
    linkCardPosition({ x, top, bottom: top + 18 }, frame, card);
  assert.deepEqual(at(300, 250), { left: 176, top: 140 });
  // No room above, so it hangs from the row instead.
  assert.deepEqual(at(300, 68), { left: 176, top: 36 });
  assert.equal(at(100, 250).left, 8);
  assert.equal(at(700, 250).left, 392);
});

test("file links report events with the file's path", () => {
  const row = "see /a/b.md";
  const line = {
    isWrapped: false,
    length: row.length,
    getCell: (x) => ({ getChars: () => row[x], getWidth: () => 1 }),
  };
  let provider;
  const terminal = {
    cols: row.length,
    buffer: { active: { length: 1, getLine: () => line } },
    registerLinkProvider: (added) => (provider = added),
  };
  const events = [];
  const record = (name) => (_event, path) => events.push([name, path]);
  registerFileLinks(terminal, {
    activate: record("activate"),
    hover: record("hover"),
    leave: () => events.push(["leave"]),
  });
  provider.provideLinks(1, ([link]) => {
    link.hover({}, link.text);
    link.activate({}, link.text);
    link.leave({}, link.text);
  });
  assert.deepEqual(events, [
    ["hover", "/a/b.md"],
    ["activate", "/a/b.md"],
    ["leave"],
  ]);
});

test("only web pages and files the viewer shows open", () => {
  assert.deepEqual(describeLink("https://example.com/a?b=1"), {
    kind: "url",
    text: "https://example.com/a?b=1",
    action: "Click to open",
  });
  assert.deepEqual(describeLink("file:///a/my%20notes.md"), {
    kind: "file",
    text: "/a/my notes.md",
    action: "Click to open in the file viewer",
  });
  assert.deepEqual(describeLink("file:///a/main.ts#L3"), {
    kind: "file",
    text: "/a/main.ts",
  });
  for (const text of ["javascript:alert(1)", "vscode://x", "file:///%", "x"])
    assert.deepEqual(describeLink(text), { kind: "url", text });
});

test("the cell beside a link is after it, or before it at the edge", () => {
  const beside = (start, end, scrolled = 0) =>
    cellBesideLink({ start, end }, 80, scrolled);
  assert.deepEqual(beside({ x: 5, y: 3 }, { x: 9, y: 3 }), { x: 10, y: 3 });
  assert.deepEqual(beside({ x: 5, y: 13 }, { x: 78, y: 14 }, 10), {
    x: 79,
    y: 4,
  });
  assert.deepEqual(beside({ x: 5, y: 3 }, { x: 79, y: 3 }), { x: 4, y: 3 });
  assert.equal(beside({ x: 1, y: 3 }, { x: 80, y: 3 }), null);
});

test("programs hear the pointer beside a link once, and nothing on it", () => {
  const { enter, leave, filter } = createLinkMouseFilter();
  assert.equal(filter("\x1b[<35;4;2M"), "\x1b[<35;4;2M");
  enter({ x: 20, y: 2 }, true);
  assert.equal(filter("\x1b[<35;5;2M"), "\x1b[<35;20;2M");
  assert.equal(filter("\x1b[<35;6;2M"), "");
  // Scrolling and typing still reach the program.
  assert.equal(filter("\x1b[<65;6;2M"), "\x1b[<65;6;2M");
  assert.equal(filter("x"), "x");
  leave();
  assert.equal(filter("\x1b[<35;21;2M"), "\x1b[<35;21;2M");
  enter(null, true);
  assert.equal(filter("\x1b[<35;5;2M"), "");
});

test("a click that opens a link stays from the program, but a drag doesn't", () => {
  const { enter, leave, filter } = createLinkMouseFilter();
  const press = "\x1b[<0;5;2M";
  const release = "\x1b[<0;5;2m";
  assert.equal(filter(press) + filter(release), press + release);
  enter({ x: 20, y: 2 }, true);
  assert.equal(filter(press) + filter(release), "");
  assert.equal(filter("\x1b[<2;5;2M"), "\x1b[<2;5;2M");

  const drag = "\x1b[<32;9;2M";
  assert.equal(filter(press), "");
  assert.equal(filter(drag), press + drag);
  assert.equal(filter(release), release);

  assert.equal(filter(press), "");
  leave();
  assert.equal(filter(release), press + release);

  enter({ x: 20, y: 2 }, false);
  assert.equal(filter(press) + filter(release), press + release);
});

test("a card links to the address or the file viewer, if a click opens it", () => {
  assert.equal(
    linkHref(describeLink("https://example.com/a?b=1")),
    "https://example.com/a?b=1",
  );
  assert.equal(
    linkHref(describeLink("file:///a/my%20notes.md")),
    localFilePath("/a/my notes.md"),
  );
  assert.equal(linkHref(describeLink("file:///a/main.ts")), null);
  assert.equal(linkHref(describeLink("javascript:alert(1)")), null);
});
