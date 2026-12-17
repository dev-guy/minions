import { NumberStepper } from "./number_stepper";
import React, { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { headers, rpc, unwrap } from "./api";

export type TerminalCursorStyle = "block" | "underline" | "bar";
export type TerminalPreferences = {
  font_family: string;
  font_size: number;
  cursor_style: TerminalCursorStyle;
  cursor_blink: boolean;
};
export const defaultTerminalPreferences: TerminalPreferences = {
  font_family: "MesloLGS NF",
  font_size: 13,
  cursor_style: "underline",
  cursor_blink: true,
};
export const terminalFontFamily = (family: string) =>
  family === "system"
    ? '"SFMono-Regular", Menlo, monospace'
    : `"${family}", monospace`;

// The font sizes the user's saved terminal settings accept.
export const minSavedFontSize = 10;
export const maxSavedFontSize = 32;

export async function saveTerminalSettings(preferences: TerminalPreferences) {
  return (await unwrap(
    rpc.updateTerminalSettings({
      headers: headers(),
      input: {
        terminalFontFamily: preferences.font_family,
        terminalFontSize: preferences.font_size,
        terminalCursorStyle: preferences.cursor_style,
        terminalCursorBlink: preferences.cursor_blink,
      },
    }),
  )) as TerminalPreferences;
}

// The font family choices, keeping the current one when it is not built in.
export function terminalFontFamilies(current: string) {
  return Array.from(
    new Set([
      "MesloLGS NF",
      "system",
      "Menlo",
      "Monaco",
      "Consolas",
      "Courier New",
      "JetBrainsMono Nerd Font",
      "FiraCode Nerd Font",
      current,
    ]),
  );
}
export const terminalFontFamilyLabel = (family: string) =>
  family === "MesloLGS NF"
    ? "MesloLGS NF (default)"
    : family === "system"
      ? "System monospace"
      : family;

const formPreferences = (form: HTMLFormElement): TerminalPreferences => {
  const values = new FormData(form);
  return {
    font_family: String(values.get("fontFamily")),
    font_size: Number(values.get("fontSize")),
    cursor_style: String(values.get("cursorStyle")) as TerminalCursorStyle,
    cursor_blink: values.get("cursorBlink") === "on",
  };
};

export function useTerminalSettings() {
  return useQuery({
    queryKey: ["terminal-settings"],
    queryFn: async () => {
      const session = await unwrap(rpc.userSession({ headers: headers() }));
      return session.terminal_settings as TerminalPreferences;
    },
    staleTime: Infinity,
  });
}

export function TerminalSettings({
  compact = false,
  onPreview,
  onSaved,
  idPrefix = "terminal",
}: {
  compact?: boolean;
  onPreview?: (preferences: TerminalPreferences | null) => void;
  onSaved?: () => void;
  idPrefix?: string;
}) {
  const settings = useTerminalSettings();
  const cache = useQueryClient();
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");
  return (
    <section
      className={compact ? "terminal-appearance" : "panel terminal-settings"}
      aria-label="Terminal settings"
    >
      {compact ? (
        <header className="terminal-settings-heading">
          <h3>Terminal preferences</h3>
          <p>Customize the appearance of all your terminals.</p>
        </header>
      ) : (
        <h2>Terminal settings</h2>
      )}
      {settings.isPending ? (
        <p role="status">Loading terminal settings…</p>
      ) : settings.isError ? (
        <div role="alert">
          <p>Could not load terminal settings.</p>
          <button
            type="button"
            title="Retry loading terminal settings"
            onClick={() => void settings.refetch()}
          >
            Retry
          </button>
        </div>
      ) : (
        <form
          id={`${idPrefix}-settings-form`}
          className={compact ? "terminal-appearance-form" : "agent-form"}
          key={`${settings.data.font_family}-${settings.data.font_size}-${settings.data.cursor_style}-${settings.data.cursor_blink}`}
          onReset={() => {
            onPreview?.(null);
            setNotice("Saved terminal settings restored");
          }}
          onChange={(event) => {
            if (event.currentTarget.checkValidity()) {
              onPreview?.(formPreferences(event.currentTarget));
            }
            setNotice("");
          }}
          onSubmit={async (event) => {
            event.preventDefault();
            const preferences = formPreferences(event.currentTarget);
            setSaving(true);
            setNotice("");
            try {
              const saved = await saveTerminalSettings(preferences);
              cache.setQueryData(["terminal-settings"], saved);
              onSaved?.();
              setNotice("Terminal settings saved");
            } catch (error) {
              setNotice(
                error instanceof Error
                  ? error.message
                  : "Could not save settings",
              );
            } finally {
              setSaving(false);
            }
          }}
        >
          <label htmlFor={`${idPrefix}-font-family`}>
            Font family
            <select
              id={`${idPrefix}-font-family`}
              name="fontFamily"
              defaultValue={settings.data.font_family}
              disabled={saving}
            >
              {terminalFontFamilies(settings.data.font_family).map((family) => (
                <option key={family} value={family}>
                  {terminalFontFamilyLabel(family)}
                </option>
              ))}
            </select>
          </label>
          <div className="number-stepper-field">
            <label htmlFor={`${idPrefix}-font-size`}>Font size (px)</label>
            <NumberStepper
              id={`${idPrefix}-font-size`}
              name="fontSize"
              stepLabel="font size"
              min={minSavedFontSize}
              max={maxSavedFontSize}
              step={1}
              required
              defaultValue={settings.data.font_size}
              disabled={saving}
            />
          </div>
          <label htmlFor={`${idPrefix}-cursor-style`}>
            Cursor
            <select
              id={`${idPrefix}-cursor-style`}
              name="cursorStyle"
              defaultValue={settings.data.cursor_style}
              disabled={saving}
            >
              <option value="underline">Underline (default)</option>
              <option value="block">Block</option>
              <option value="bar">Bar</option>
            </select>
          </label>
          <label
            htmlFor={`${idPrefix}-cursor-blink`}
            className="terminal-cursor-blink"
          >
            <input
              id={`${idPrefix}-cursor-blink`}
              name="cursorBlink"
              type="checkbox"
              defaultChecked={settings.data.cursor_blink}
              disabled={saving}
            />
            Blinking cursor
          </label>
          <div className="terminal-settings-actions">
            <button
              id={`${idPrefix}-revert-settings`}
              title="Revert to saved terminal settings"
              type="reset"
              className="secondary"
              aria-busy={saving}
              disabled={saving}
            >
              Revert
            </button>
            <button
              id={`${idPrefix}-save-settings`}
              title="Save terminal settings"
              type="submit"
              aria-busy={saving}
              disabled={saving}
            >
              {saving ? "Saving…" : "Save"}
            </button>
          </div>
        </form>
      )}
      {notice && <p role="status">{notice}</p>}
    </section>
  );
}
