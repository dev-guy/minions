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

// The font family choices sorted by label, keeping the current one when it is
// not built in.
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
  ).sort((a, b) =>
    terminalFontFamilyLabel(a).localeCompare(terminalFontFamilyLabel(b)),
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

export function TerminalSettings() {
  const settings = useTerminalSettings();
  const cache = useQueryClient();
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");
  return (
    <section className="panel terminal-settings" aria-label="Terminal settings">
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
          id="terminal-settings-form"
          className="agent-form"
          key={`${settings.data.font_family}-${settings.data.font_size}-${settings.data.cursor_style}-${settings.data.cursor_blink}`}
          onReset={() => {
            setNotice("Saved terminal settings restored");
          }}
          onChange={() => setNotice("")}
          onSubmit={async (event) => {
            event.preventDefault();
            const preferences = formPreferences(event.currentTarget);
            setSaving(true);
            setNotice("");
            try {
              const saved = await saveTerminalSettings(preferences);
              cache.setQueryData(["terminal-settings"], saved);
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
          <label htmlFor="terminal-font-family">
            Font family
            <select
              id="terminal-font-family"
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
            <label htmlFor="terminal-font-size">Font size (px)</label>
            <NumberStepper
              id="terminal-font-size"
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
          <label htmlFor="terminal-cursor-style">
            Cursor
            <select
              id="terminal-cursor-style"
              name="cursorStyle"
              defaultValue={settings.data.cursor_style}
              disabled={saving}
            >
              <option value="underline">Underline (default)</option>
              <option value="block">Block</option>
              <option value="bar">Bar</option>
            </select>
          </label>
          <label htmlFor="terminal-cursor-blink">
            <input
              id="terminal-cursor-blink"
              name="cursorBlink"
              type="checkbox"
              defaultChecked={settings.data.cursor_blink}
              disabled={saving}
            />
            Blinking cursor
          </label>
          <div className="terminal-settings-actions">
            <button
              id="terminal-revert-settings"
              title="Revert to saved terminal settings"
              type="reset"
              className="secondary"
              aria-busy={saving}
              disabled={saving}
            >
              Revert
            </button>
            <button
              id="terminal-save-settings"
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
