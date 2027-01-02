import { useEffect, useRef, useState } from "react";

// Showing or leaving a terminal resizes its pane, and the program in it redraws.
// tmux counts that redraw as output, so a tab just left looks busy. The server
// calls output recent for 6 seconds and the snapshot is polled every 5, so a
// left tab's flag is ignored for that long.
export const settleMs = 11_000;

// The session keys left within the last settleMs.
export function useRecentlyLeft(current: string | null) {
  const [left, setLeft] = useState<ReadonlySet<string>>(() => new Set());
  const previous = useRef(current);
  // One timer per left tab, so switching again doesn't cancel an earlier one.
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  useEffect(() => {
    const key = previous.current;
    previous.current = current;
    if (!key || key === current) return;
    clearTimeout(timers.current.get(key));
    setLeft((keys) => new Set([...keys, key]));
    timers.current.set(
      key,
      setTimeout(() => {
        timers.current.delete(key);
        setLeft((keys) => {
          const next = new Set(keys);
          next.delete(key);
          return next;
        });
      }, settleMs),
    );
  }, [current]);
  useEffect(() => {
    const pending = timers.current;
    return () => pending.forEach(clearTimeout);
  }, []);
  return left;
}
