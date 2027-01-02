import React from "react";
import { harnessLabel, useHarnesses } from "./harnesses";
import { HarnessIcon } from "./harness_icon";
import { harnessIcon } from "./harness_label";

// The harness icon that leads an agent session's name, labeled with its harness.
export function SessionHarnessIcon({
  harnessKey,
  size = 14,
}: {
  harnessKey: string;
  size?: number;
}) {
  const harnesses = useHarnesses().data;
  const label = harnessLabel(harnesses, harnessKey);
  return (
    <span
      className="session-harness-icon"
      role="img"
      aria-label={label}
      title={label}
    >
      <HarnessIcon name={harnessIcon(harnesses, harnessKey)} size={size} />
    </span>
  );
}
