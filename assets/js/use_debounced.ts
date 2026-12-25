import { useEffect, useState } from "react";

export const SEARCH_DELAY_MS = 250;

// `value` once it has stopped changing for `delay` ms.
export function useDebounced(value: string, delay: number) {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setSettled(value), delay);
    return () => window.clearTimeout(timer);
  }, [value, delay]);
  return settled;
}
