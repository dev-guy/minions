import { NumberStepper } from "./number_stepper";
import React, { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { headers, rpc, unwrap } from "./api";

type RefreshPreferences = {
  git_active_seconds: number;
  git_idle_seconds: number;
  github_minutes: number;
  ticket_minutes: number;
  checkout_scan_minutes: number;
  harness_usage_minutes: number;
};
type RefreshField = keyof RefreshPreferences;

// Each interval's label and allowed range; the server enforces the same range.
const FIELDS: Record<RefreshField, [label: string, min: number, max: number]> =
  {
    git_active_seconds: [
      "Git state during active sessions (seconds)",
      10,
      3600,
    ],
    git_idle_seconds: ["Git state while idle (seconds)", 10, 3600],
    github_minutes: ["GitHub checks (minutes)", 1, 1440],
    ticket_minutes: ["Incomplete tracked tickets (minutes)", 1, 1440],
    checkout_scan_minutes: ["Full checkout scans (minutes)", 1, 1440],
    harness_usage_minutes: ["Harness usage (minutes)", 5, 1440],
  };

// The RPC's input names for each interval.
const INPUT_NAMES: Record<RefreshField, string> = {
  git_active_seconds: "gitActiveSeconds",
  git_idle_seconds: "gitIdleSeconds",
  github_minutes: "githubMinutes",
  ticket_minutes: "ticketMinutes",
  checkout_scan_minutes: "checkoutScanMinutes",
  harness_usage_minutes: "harnessUsageMinutes",
};

export function useRefreshSettings() {
  return useQuery({
    queryKey: ["refresh-settings"],
    queryFn: async () =>
      (await unwrap(
        rpc.refreshSettings({ headers: headers() }),
      )) as RefreshPreferences,
    staleTime: 60_000,
    refetchInterval: 60_000,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: "always",
  });
}

// Some of the installation's refresh intervals, shown in the settings tab they
// belong to. Saving changes only these; the other tabs' intervals keep theirs.
export function RefreshIntervals({
  id,
  title,
  fields,
  status,
  children,
}: {
  id: string;
  title: string;
  fields: readonly RefreshField[];
  // A line under the description, such as when the refresh last ran.
  status?: React.ReactNode;
  children: React.ReactNode;
}) {
  const settings = useRefreshSettings();
  const cache = useQueryClient();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const current = settings.data
    ? fields.map((field) => settings.data[field])
    : [];

  return (
    <section
      id={id}
      className="panel terminal-settings"
      aria-labelledby={`${id}-title`}
    >
      <h2 id={`${id}-title`}>{title}</h2>
      <p className="muted">{children}</p>
      {status}
      {settings.isPending ? (
        <p role="status">Loading refresh settings…</p>
      ) : settings.isError ? (
        <div role="alert">
          <p>Could not load refresh settings.</p>
          <button type="button" onClick={() => void settings.refetch()}>
            Retry
          </button>
        </div>
      ) : (
        <form
          id={`${id}-form`}
          className={[
            "agent-form",
            fields.length > 1 && "refresh-settings-form",
          ]
            .filter(Boolean)
            .join(" ")}
          key={JSON.stringify(current)}
          onChange={() => {
            setError("");
            setNotice("");
          }}
          onReset={() => {
            setError("");
            setNotice("");
          }}
          onSubmit={async (event) => {
            event.preventDefault();
            const values = new FormData(event.currentTarget);
            setSaving(true);
            setError("");
            setNotice("");
            try {
              const saved = (await unwrap(
                rpc.updateRefreshSettings({
                  headers: headers(),
                  input: Object.fromEntries(
                    fields.map((field) => [
                      INPUT_NAMES[field],
                      Number(values.get(field)),
                    ]),
                  ),
                }),
              )) as RefreshPreferences;
              cache.setQueryData(["refresh-settings"], saved);
              setNotice(
                fields.length > 1 ? "Intervals saved" : "Interval saved",
              );
            } catch (error) {
              setError(
                error instanceof Error
                  ? error.message
                  : "Could not save refresh settings",
              );
            } finally {
              setSaving(false);
            }
          }}
        >
          {fields.map((name) => {
            const [label, min, max] = FIELDS[name];
            return (
              <div key={name} className="number-stepper-field">
                <label htmlFor={`${id}-${name}`}>{label}</label>
                <NumberStepper
                  id={`${id}-${name}`}
                  name={name}
                  stepLabel={label}
                  aria-describedby={`${id}-${name}-hint`}
                  required
                  min={min}
                  max={max}
                  step={1}
                  defaultValue={settings.data[name]}
                  disabled={saving}
                />
                <small id={`${id}-${name}-hint`}>
                  {min}–{max.toLocaleString()}
                </small>
              </div>
            );
          })}
          <div className="settings-form-actions">
            <button
              id={`${id}-revert`}
              type="reset"
              className="secondary"
              title="Revert to the saved intervals"
              disabled={saving}
            >
              Revert
            </button>
            <button id={`${id}-save`} aria-busy={saving} disabled={saving}>
              {saving ? "Saving…" : "Save"}
            </button>
          </div>
        </form>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {notice && <p role="status">{notice}</p>}
    </section>
  );
}
