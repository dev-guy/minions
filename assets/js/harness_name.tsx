import React from "react";
import type { Harness } from "./harnesses";
import { HarnessIcon } from "./harness_icon";

// A harness's label led by its icon, for the choices in forms and filters.
export function HarnessName({
  harness,
}: {
  harness: Pick<Harness, "icon" | "label">;
}) {
  return (
    <span className="harness-name">
      <HarnessIcon name={harness.icon} size={14} />
      {harness.label}
    </span>
  );
}
