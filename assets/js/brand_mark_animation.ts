const ANIMATIONS = [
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
] as const;
const MIN_DELAY_MS = 8_000;
const MAX_DELAY_MS = 30_000;

// Now and then, and whenever it is clicked, makes a .brand-mark's minion duck, wobble, hop, sidestep,
// spin, flip, drop, beam away, shuffle like a sliding-tile puzzle, stretch, hide behind a shutter,
// show an X-ray silhouette, ripple, shimmer, stand in a police line-up, appear from behind
// stage curtains, nod off, go on a sugar rush, salute, put on a disguise,
// stack up with its clones, take a photo, boot up in AI mode,
// fade away until only its eye is left, parachute in, look from side to side, or turn into
// GitHub's Octocat. data-animation clears when the moving copy stops.
// A click on the minion plays an animation instead of following the surrounding link.
// With auto false only clicks play them. Returns a cleanup function.
export function animateBrandMark(
  mark: HTMLElement,
  { auto = true }: { auto?: boolean } = {},
): () => void {
  const moving = mark.querySelector(".brand-window img");
  let timer: number | undefined;
  let bag: (typeof ANIMATIONS)[number][] = [];
  const draw = () => {
    if (bag.length === 0) {
      bag = [...ANIMATIONS];
      // Keep the previous round's last animation in the new bag, but not as its first draw.
      const previous = bag.findIndex(
        (animation) => animation === mark.dataset.lastAnimation,
      );
      if (previous >= 0) {
        const index = Math.floor(Math.random() * (bag.length - 1));
        return bag.splice(index >= previous ? index + 1 : index, 1)[0];
      }
    }
    return bag.splice(Math.floor(Math.random() * bag.length), 1)[0];
  };
  const play = () => {
    // The CSS turns the animations off then, so animationend would never clear data-animation.
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const animation = draw();
    mark.dataset.animation = mark.dataset.lastAnimation = animation;
  };
  const schedule = () => {
    if (!auto) return;
    timer = window.setTimeout(
      play,
      MIN_DELAY_MS + Math.random() * (MAX_DELAY_MS - MIN_DELAY_MS),
    );
  };
  const onClick = (event: MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    if (mark.dataset.animation) return;
    window.clearTimeout(timer);
    play();
  };
  const onAnimationEnd = () => {
    delete mark.dataset.animation;
    schedule();
  };
  moving?.addEventListener("animationend", onAnimationEnd);
  mark.addEventListener("click", onClick);
  schedule();
  return () => {
    window.clearTimeout(timer);
    moving?.removeEventListener("animationend", onAnimationEnd);
    mark.removeEventListener("click", onClick);
    delete mark.dataset.animation;
  };
}

export const BrandMarkHook = {
  mounted(this: { el: HTMLElement; stop?: () => void }) {
    this.stop = animateBrandMark(this.el);
  },
  destroyed(this: { stop?: () => void }) {
    this.stop?.();
  },
};
