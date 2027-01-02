import assert from "node:assert/strict";
import test from "node:test";
import { animateBrandMark } from "../js/brand_mark_animation.ts";

test("the mascot shares one shuffle bag between clicks and timers", (t) => {
  const animations = [
    "peek",
    "wobble",
    "hop",
    "sidestep",
    "spin",
    "flip",
    "puzzle",
    "drop",
    "transporter",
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
  const moving = new EventTarget();
  const mark = Object.assign(new EventTarget(), {
    dataset: {},
    querySelector: () => moving,
  });
  let timer;
  t.mock.method(Math, "random", () => 0);
  const oldWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: {
      matchMedia: () => ({ matches: false }),
      setTimeout(callback, delay) {
        assert.ok(delay >= 8_000 && delay <= 30_000);
        timer = callback;
        return 1;
      },
      clearTimeout() {
        timer = undefined;
      },
    },
  });
  const dispose = animateBrandMark(mark);
  t.after(() => {
    dispose();
    if (oldWindow) Object.defineProperty(globalThis, "window", oldWindow);
    else delete globalThis.window;
  });
  const click = () =>
    mark.dispatchEvent(new Event("click", { cancelable: true }));
  const play = (index) => {
    assert.equal(typeof timer, "function");
    if (index % 2) {
      const fire = timer;
      timer = undefined;
      fire();
    } else click();
    const animation = mark.dataset.animation;
    assert.ok(animation);
    click();
    assert.equal(mark.dataset.animation, animation);
    assert.equal(timer, undefined);
    moving.dispatchEvent(new Event("animationend"));
    return animation;
  };

  // Exercise the boundary with a first round that ends at the last catalog entry.
  mark.dataset.lastAnimation = "peek";
  const first = animations.map((_, index) => play(index));
  assert.deepEqual(new Set(first), new Set(animations));
  assert.equal(first.at(-1), "octocat");
  // Force the RNG toward the previous last entry on the next draw.
  Math.random.mock.mockImplementation(() => 0.999);
  const second = animations.map((_, index) => play(index));
  assert.notEqual(first.at(-1), second[0]);
  assert.deepEqual(new Set(second), new Set(animations));
});
