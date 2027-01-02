import { useEffect, useState } from "react";
import { formatDistanceStrict } from "date-fns";
import { formatDateTime } from "./dates";

// "5 seconds ago" for `since`, kept current every second.
export function useElapsed(since: number | null) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    setNow(Date.now());
    if (since === null) return;
    const interval = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(interval);
  }, [since]);

  return since === null
    ? null
    : formatDistanceStrict(Math.min(since, now), now, {
        addSuffix: true,
        roundingMethod: "floor",
      });
}

export function ElapsedTime({ since }: { since: number }) {
  const elapsed = useElapsed(since);
  return (
    <span role="timer" aria-live="off" title={formatDateTime(since)}>
      {elapsed}
    </span>
  );
}
