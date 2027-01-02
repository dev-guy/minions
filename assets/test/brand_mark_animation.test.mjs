import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { animateBrandMark } from "../js/brand_mark_animation.ts";

const existing = [
  "peek",
  "wobble",
  "hop",
  "sidestep",
  "spin",
  "flip",
  "puzzle",
  "drop",
  "transporter",
];
const added = [
  "stretch",
  "shutter",
  "x-ray",
  "ripple",
  "shimmer",
  "lineup",
  "curtain",
  "doze",
  "sugar-rush",
  "salute",
  "disguise",
  "clones",
  "photo",
  "ai",
  "cheshire",
  "parachute",
  "look",
  "octocat",
];

function setup(t, reduce, options) {
  const moving = new EventTarget();
  const mark = Object.assign(new EventTarget(), {
    dataset: {},
    querySelector: () => moving,
  });
  const timers = new Map();
  let nextTimer = 0;
  t.mock.method(globalThis, "setTimeout", (callback) => {
    timers.set(++nextTimer, callback);
    return nextTimer;
  });
  t.mock.method(globalThis, "clearTimeout", (id) => timers.delete(id));
  const before = Object.getOwnPropertyDescriptor(globalThis, "window");
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: {
      setTimeout,
      clearTimeout,
      matchMedia(query) {
        assert.equal(query, "(prefers-reduced-motion: reduce)");
        return { matches: reduce };
      },
    },
  });
  const cleanup = animateBrandMark(mark, options);
  t.after(() => {
    cleanup();
    if (before) Object.defineProperty(globalThis, "window", before);
    else delete globalThis.window;
  });
  return { mark, moving, timers };
}

test("logo click supports ripple, shimmer, and other box animations and resets for the next click", (t) => {
  const { mark, moving, timers } = setup(t, false);
  // Mirrors the code's shuffle bag: the first draw skips the previous animation
  // (peek), and later draws come from what is left, peek included.
  const all = [...existing, ...added];
  let bag = all.filter((name) => name !== "peek");
  let first = true;
  const css = readFileSync(
    new URL("../css/dashboard.css", import.meta.url),
    "utf8",
  );
  let random = 0;
  t.mock.method(Math, "random", () => random);

  for (const name of added) {
    mark.dataset.lastAnimation = "peek";
    random = (bag.indexOf(name) + 0.5) / bag.length;
    bag = (first ? all : bag).filter((entry) => entry !== name);
    first = false;
    const click = new Event("click", { cancelable: true });
    mark.dispatchEvent(click);
    assert.equal(click.defaultPrevented, true);
    assert.equal(mark.dataset.animation, name);
    assert.equal(timers.size, 0);
    assert.ok(css.includes(`[data-animation="${name}"]`));
    assert.ok(css.includes(`@keyframes brand-${name}`));
    if (name === "ripple") {
      assert.match(css, /\[data-animation="ripple"\] \.brand-window::after/);
      assert.match(css, /\[data-animation="ripple"\] \.brand-window::before/);
      assert.match(css, /animation-delay: 0\.4s/);
      assert.match(css, /@keyframes brand-ripple-bob/);
    }
    if (name === "shimmer") {
      assert.match(css, /@keyframes brand-shimmer-sweep/);
    }
    moving.dispatchEvent(new Event("animationend"));
    assert.equal(mark.dataset.animation, undefined);
    assert.equal(timers.size, 1);
  }
});

test("reduced motion suppresses motion on click and on the timer", (t) => {
  const { mark, timers } = setup(t, true);
  const [entry] = timers;
  timers.delete(entry[0]);
  entry[1]();
  assert.deepEqual(mark.dataset, {});
  mark.dispatchEvent(new Event("click", { cancelable: true }));
  assert.deepEqual(mark.dataset, {});
});

test("with auto off the logo animates only when clicked", (t) => {
  const { mark, moving, timers } = setup(t, false, { auto: false });
  assert.equal(timers.size, 0);
  mark.dispatchEvent(new Event("click", { cancelable: true }));
  assert.ok(mark.dataset.animation);
  moving.dispatchEvent(new Event("animationend"));
  assert.equal(mark.dataset.animation, undefined);
  assert.equal(timers.size, 0);
});
