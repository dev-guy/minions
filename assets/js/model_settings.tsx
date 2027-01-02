import React, { useState } from "react";
import { ModelLibrary } from "./models";
import { useHarnesses } from "./harnesses";

const lastHarnessKey = "minions.models-harness";

export function ModelSettings() {
  const harnesses = useHarnesses();
  const enabled = (harnesses.data ?? []).filter((h) => h.enabled);
  const [chosen, setChosen] = useState<string | null>(() => {
    try {
      return localStorage.getItem(lastHarnessKey);
    } catch {
      return null;
    }
  });
  const harness = enabled.find((h) => h.key === chosen) ?? enabled[0];

  return (
    <section
      id="model-settings"
      className="panel settings-note"
      aria-label="Models"
    >
      <p className="muted">
        The models offered for each harness, in this order: any name its CLI
        accepts. A model you enter with Other… elsewhere is added at the end.
      </p>
      {harnesses.isPending && <p role="status">Loading harnesses…</p>}
      {harnesses.error && (
        <p role="alert" className="error">
          {harnesses.error.message}
        </p>
      )}
      {harness && (
        <>
          <label className="agent-profile-select" htmlFor="models-harness">
            Harness
            <select
              id="models-harness"
              value={harness.key}
              onChange={(event) => {
                setChosen(event.target.value);
                try {
                  localStorage.setItem(lastHarnessKey, event.target.value);
                } catch {
                  /* The page opens on the first harness next time. */
                }
              }}
            >
              {enabled.map((h) => (
                <option key={h.key} value={h.key}>
                  {h.label}
                </option>
              ))}
            </select>
          </label>
          {/* Remount per harness so its errors and draft don't carry over. */}
          <ModelLibrary key={harness.key} harness={harness} />
        </>
      )}
    </section>
  );
}
