export const activityTickDuration = 480;
export const activityTickInterval = 1_600;

// The channel delivers a snapshot separately. Only an output event from an
// authorized, joined, current channel can start a tick.
export function shouldTick(
  live: boolean,
  output: unknown,
  previousAt: number | undefined,
  now: number,
) {
  return (
    live &&
    typeof output === "string" &&
    output.length > 0 &&
    (previousAt === undefined || now - previousAt >= activityTickInterval)
  );
}
