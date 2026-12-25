import React, { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { headers, rpc, unwrap } from "./api";

type GeneralPreferences = { animate_logo: boolean };

const key = ["general-settings"];
const defaults: GeneralPreferences = { animate_logo: true };

// The signed-in user's general settings; defaults until they load.
export function useGeneralSettings(): GeneralPreferences {
  const settings = useQuery({
    queryKey: key,
    queryFn: async () =>
      (await unwrap(
        rpc.generalSettings({ headers: headers() }),
      )) as GeneralPreferences,
  });
  return settings.data ?? defaults;
}

// Settings → Minions: the user's own preferences that fit no other tab.
export function GeneralSettings() {
  const settings = useQuery({
    queryKey: key,
    queryFn: async () =>
      (await unwrap(
        rpc.generalSettings({ headers: headers() }),
      )) as GeneralPreferences,
  });
  const cache = useQueryClient();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  return (
    <section
      id="general-settings"
      className="panel terminal-settings"
      aria-labelledby="general-settings-title"
    >
      <h2 id="general-settings-title">Minions</h2>
      {settings.isPending ? (
        <p role="status">Loading Minions settings…</p>
      ) : settings.isError ? (
        <div role="alert">
          <p>Could not load Minions settings.</p>
          <button type="button" onClick={() => void settings.refetch()}>
            Retry
          </button>
        </div>
      ) : (
        <form
          id="general-settings-form"
          className="agent-form refresh-settings-form"
          key={String(settings.data.animate_logo)}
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
                rpc.updateGeneralSettings({
                  headers: headers(),
                  input: { animateLogo: values.get("animate_logo") === "on" },
                }),
              );
              cache.setQueryData(key, saved);
              setNotice("Minions settings saved");
            } catch (error) {
              setError(
                error instanceof Error
                  ? error.message
                  : "Could not save Minions settings",
              );
            } finally {
              setSaving(false);
            }
          }}
        >
          <label className="checkbox-setting" htmlFor="general-animate-logo">
            <input
              id="general-animate-logo"
              type="checkbox"
              name="animate_logo"
              defaultChecked={settings.data.animate_logo}
              disabled={saving}
            />
            <span>Minion animations</span>
          </label>
          <div className="settings-form-actions">
            <button
              id="revert-general-settings"
              type="reset"
              className="secondary"
              title="Revert to the saved Minions settings"
              disabled={saving}
            >
              Revert
            </button>
            <button
              id="save-general-settings"
              aria-busy={saving}
              disabled={saving}
            >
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
