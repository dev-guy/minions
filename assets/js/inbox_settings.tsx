import { NumberStepper } from "./number_stepper";
import React, { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { headers, rpc, unwrap } from "./api";

type InboxPreferences = {
  purge_interval_hours: number;
  retention_days: number;
  last_purged_at: string | null;
};

const key = ["inbox-settings"];

// How long the inbox keeps items, and how often the purge runs. Applies to
// everyone's inbox.
export function InboxSettings() {
  const settings = useQuery({
    queryKey: key,
    queryFn: async () =>
      (await unwrap(
        rpc.inboxSettings({ headers: headers() }),
      )) as InboxPreferences,
  });
  const cache = useQueryClient();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  return (
    <section
      id="inbox-settings"
      className="panel terminal-settings"
      aria-labelledby="inbox-settings-title"
    >
      <h2 id="inbox-settings-title">Purging</h2>
      <p className="muted">
        Applies to everyone using this application. A background purge deletes
        inbox items, open or in History, whose event happened longer ago than
        the retention period. It runs on its schedule even while nobody is
        signed in, and a new schedule takes effect within a minute.
      </p>
      {settings.isPending ? (
        <p role="status">Loading inbox settings…</p>
      ) : settings.isError ? (
        <div role="alert">
          <p>Could not load inbox settings.</p>
          <button type="button" onClick={() => void settings.refetch()}>
            Retry
          </button>
        </div>
      ) : (
        <form
          id="inbox-settings-form"
          className="agent-form refresh-settings-form"
          key={`${settings.data.purge_interval_hours}-${settings.data.retention_days}`}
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
              const saved = await unwrap(
                rpc.updateInboxSettings({
                  headers: headers(),
                  input: {
                    purgeIntervalHours: Number(
                      values.get("purge_interval_hours"),
                    ),
                    retentionDays: Number(values.get("retention_days")),
                  },
                }),
              );
              cache.setQueryData(key, saved);
              setNotice("Inbox settings saved");
            } catch (error) {
              setError(
                error instanceof Error
                  ? error.message
                  : "Could not save inbox settings",
              );
            } finally {
              setSaving(false);
            }
          }}
        >
          {(
            [
              ["retention_days", "Keep items for (days)", 1, 3650],
              ["purge_interval_hours", "Run the purge every (hours)", 1, 168],
            ] as const
          ).map(([name, label, min, max]) => (
            <div key={name} className="number-stepper-field">
              <label htmlFor={`inbox-${name}`}>{label}</label>
              <NumberStepper
                id={`inbox-${name}`}
                name={name}
                stepLabel={label}
                aria-describedby={`inbox-${name}-hint`}
                required
                min={min}
                max={max}
                step={1}
                defaultValue={settings.data[name]}
                disabled={saving}
              />
              <small id={`inbox-${name}-hint`}>
                {min}–{max.toLocaleString()}
              </small>
            </div>
          ))}
          <div className="settings-form-actions">
            <button
              id="revert-inbox-settings"
              type="reset"
              className="secondary"
              title="Revert to the saved purging settings"
              disabled={saving}
            >
              Revert
            </button>
            <button
              id="save-inbox-settings"
              aria-busy={saving}
              disabled={saving}
            >
              {saving ? "Saving…" : "Save"}
            </button>
          </div>
        </form>
      )}
      {settings.data && (
        <small id="inbox-last-purge" className="muted">
          Last purge:{" "}
          {settings.data.last_purged_at
            ? new Date(settings.data.last_purged_at).toLocaleString()
            : "not yet"}
        </small>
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
