import React, { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import Quill from "quill";
import { headers, rpc, unwrap } from "./api";

// Both saved prompts, shared by the Prompts and PR Assessments tabs.
export const promptSettingsKey = ["prompt-settings"];

export function usePromptSettings() {
  return useQuery({
    queryKey: promptSettingsKey,
    queryFn: () => unwrap(rpc.promptSettings({ headers: headers() })),
    staleTime: Infinity,
  });
}

export function PromptSettings() {
  const cache = useQueryClient();
  const settings = usePromptSettings();

  if (settings.isPending) return <p role="status">Loading prompt…</p>;
  if (settings.isError)
    return (
      <div role="alert">
        Could not load the prompt.{" "}
        <button onClick={() => void settings.refetch()}>Retry</button>
      </div>
    );

  return (
    <PromptEditor
      initialPrompt={settings.data.prompt}
      onSaved={(prompt) =>
        cache.setQueryData(promptSettingsKey, { ...settings.data, prompt })
      }
    />
  );
}

function PromptEditor({
  initialPrompt,
  onSaved,
}: {
  initialPrompt: string;
  onSaved: (prompt: string) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const editor = useRef<Quill | null>(null);
  const [prompt, setPrompt] = useState(initialPrompt);
  const [saved, setSaved] = useState(initialPrompt);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (!host.current) return;
    const container = document.createElement("div");
    host.current.append(container);
    const quill = new Quill(container, {
      theme: "snow",
      modules: { toolbar: false },
      formats: [],
    });
    editor.current = quill;
    quill.root.setAttribute("role", "textbox");
    quill.root.setAttribute("aria-multiline", "true");
    quill.root.setAttribute("aria-labelledby", "session-prompt-label");
    quill.root.setAttribute("aria-describedby", "session-prompt-help");
    quill.root.id = "session-prompt-editor";
    quill.setText(initialPrompt);
    const changed = () => {
      setPrompt(quill.getText().slice(0, -1));
      setNotice("");
      setError("");
    };
    quill.on("text-change", changed);
    return () => {
      quill.off("text-change", changed);
      editor.current = null;
      container.remove();
    };
  }, [initialPrompt]);

  useEffect(() => {
    editor.current?.enable(!saving);
  }, [saving]);

  const invalid = Array.from(prompt.trim()).length > 10_000;
  return (
    <section className="panel prompt-settings">
      <h2 id="session-prompt-label">Session prompt</h2>
      <p id="session-prompt-help" className="muted">
        Shared instructions for every new harness session and skill execution,
        except the PR health check. The agent receives these first, then any
        skill instructions. Saving applies to future runs; active conversations
        keep their current instructions.
      </p>
      <form
        id="session-prompt-form"
        onSubmit={async (event) => {
          event.preventDefault();
          if (invalid || saving) return;
          setSaving(true);
          setNotice("");
          setError("");
          try {
            const result = await unwrap(
              rpc.updatePromptSettings({
                headers: headers(),
                input: { prompt },
              }),
            );
            setSaved(result.prompt);
            onSaved(result.prompt);
            setPrompt(result.prompt);
            editor.current?.setText(result.prompt);
            setNotice("Prompt saved");
          } catch (failure) {
            setError(
              failure instanceof Error
                ? failure.message
                : "Could not save the prompt",
            );
          } finally {
            setSaving(false);
          }
        }}
      >
        <div ref={host} className="prompt-editor-host" />
        <p className="muted">
          {Array.from(prompt.trim()).length.toLocaleString()} / 10,000
          characters{prompt !== saved ? " · Unsaved changes" : ""}
        </p>
        <div className="actions">
          <button
            id="revert-codex-prompt"
            type="button"
            className="secondary"
            aria-busy={saving}
            disabled={saving || prompt === saved}
            onClick={() => editor.current?.setText(saved)}
          >
            Revert
          </button>
          <button
            id="save-codex-prompt"
            type="submit"
            aria-busy={saving}
            disabled={saving || invalid || prompt === saved}
          >
            {saving ? "Saving…" : "Save"}
          </button>
        </div>
        {invalid && (
          <p role="alert">Enter a prompt of 10,000 characters or fewer.</p>
        )}
        {error && <p role="alert">{error}</p>}
        {notice && <p role="status">{notice}</p>}
      </form>
    </section>
  );
}
