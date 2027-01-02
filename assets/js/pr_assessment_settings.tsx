import React, { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import Quill from "quill";
import { headers, rpc, unwrap } from "./api";
import { ModelPicker, modelsKey } from "./models";
import { harnessLabel, useHarnesses, type Harness } from "./harnesses";
import { promptSettingsKey, usePromptSettings } from "./prompt_settings";

// One harness's saved model and effort for one profile.
type Settings = {
  harness: string;
  profile: string;
  model: string;
  effort: string;
};

// The assessment's own row, then the harness's plain row, then the harness's
// defaults: the order the server uses.
function assessmentProfile(harness: Harness | undefined, settings: Settings[]) {
  const row = (profile: string) =>
    settings.find((s) => s.harness === harness?.key && s.profile === profile);
  const saved = row("review_check") ?? row("plain");
  return {
    model: saved?.model ?? harness?.defaultModel ?? "",
    effort: saved?.effort ?? harness?.defaultEffort ?? "",
  };
}

// The PR Assessments tab: what runs assessments, and the prompt it follows.
export function PrAssessmentSettings({
  settings,
  savedHarness,
}: {
  settings: Settings[];
  savedHarness: string | null;
}) {
  const cache = useQueryClient();
  const harnesses = useHarnesses();
  const prompts = usePromptSettings();

  return (
    <div className="settings-grid">
      {harnesses.isPending && <p role="status">Loading harnesses…</p>}
      {harnesses.error && (
        <p role="alert" className="error">
          {harnesses.error.message}
        </p>
      )}
      {harnesses.data && (
        <AssessmentAgent
          harnesses={harnesses.data}
          settings={settings}
          savedHarness={savedHarness}
        />
      )}
      {prompts.isPending && <p role="status">Loading prompt…</p>}
      {prompts.isError && (
        <div role="alert">
          Could not load the prompt.{" "}
          <button onClick={() => void prompts.refetch()}>Retry</button>
        </div>
      )}
      {prompts.data && (
        <AssessmentPromptEditor
          initialPrompt={prompts.data.pr_assessment_prompt}
          defaultPrompt={prompts.data.pr_assessment_default}
          onSaved={(prompt) =>
            cache.setQueryData(promptSettingsKey, {
              ...prompts.data,
              pr_assessment_prompt: prompt,
            })
          }
        />
      )}
    </div>
  );
}

// Which harness runs pull request assessments, and the model and effort it uses
// for them. Each harness keeps its own model and effort.
function AssessmentAgent({
  harnesses,
  settings,
  savedHarness,
}: {
  harnesses: Harness[];
  settings: Settings[];
  // The harness chosen now, or null when none is.
  savedHarness: string | null;
}) {
  const cache = useQueryClient();
  const choices = harnesses.filter(
    (h) => h.enabled && h.capabilities.prAssessment,
  );
  // Unsaved edits; null shows the saved value.
  const [chosen, setChosen] = useState<string | null>(null);
  const [editedModel, setModel] = useState<string | null>(null);
  const [editedEffort, setEffort] = useState<string | null>(null);
  // Remounts the model picker, which leaves "Other…" when edits are cleared.
  const [formVersion, setFormVersion] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  const harness = choices.find((h) => h.key === (chosen ?? savedHarness));
  const saved = assessmentProfile(harness, settings);
  const model = editedModel ?? saved.model;
  const effort = editedEffort ?? saved.effort;
  const dirty =
    !!harness &&
    (harness.key !== savedHarness ||
      model.trim() !== saved.model ||
      effort !== saved.effort);

  const clearEdits = () => {
    setChosen(null);
    setModel(null);
    setEffort(null);
    setFormVersion((version) => version + 1);
  };

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!harness) return;
    setSaving(true);
    setError("");
    setDone(false);
    try {
      // The model first, so the harness never runs assessments without one.
      await unwrap(
        rpc.configureReviewAgent({
          headers: headers(),
          input: {
            harness: harness.key,
            profile: "review_check",
            model: model.trim(),
            effort,
          },
        }),
      );
      if (harness.key !== savedHarness)
        await unwrap(
          rpc.setReviewCheckHarness({
            headers: headers(),
            input: { harness: harness.key },
          }),
        );
      await Promise.all([
        cache.invalidateQueries({ queryKey: ["dashboard"] }),
        // A newly entered model joins the list.
        cache.invalidateQueries({ queryKey: modelsKey }),
      ]);
      clearEdits();
      setDone(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save settings");
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="panel settings-note" id="pr-assessment-agent">
      <h2>Harness and model</h2>
      <p className="muted">
        What runs Assess PR. Changes apply to new assessments.
      </p>
      <form
        id="pr-assessment-agent-form"
        className="agent-form"
        onSubmit={save}
        aria-busy={saving}
      >
        <fieldset
          className="agent-run-settings agent-run-settings-plain"
          disabled={saving}
        >
          <fieldset className="agent-harness-group">
            <legend>Harness</legend>
            <div className="agent-review-mode agent-choice">
              {choices.map((choice) => (
                <label key={choice.key}>
                  <input
                    type="radio"
                    id={`pr-assessment-harness-${choice.key}`}
                    name="pr-assessment-harness"
                    value={choice.key}
                    checked={harness?.key === choice.key}
                    onChange={() => {
                      // Each harness has its own model and effort.
                      setChosen(choice.key);
                      setModel(null);
                      setEffort(null);
                      setError("");
                      setDone(false);
                    }}
                  />{" "}
                  {choice.label}
                </label>
              ))}
            </div>
            {choices.length === 0 && (
              <p className="muted">
                No enabled harness can assess pull requests. Turn one on in
                Settings → Harnesses.
              </p>
            )}
            {!harness && savedHarness && choices.length > 0 && (
              <p className="muted" role="status">
                {harnessLabel(harnesses, savedHarness)} runs them now, but it is
                turned off or can&apos;t assess pull requests. Choose another.
              </p>
            )}
          </fieldset>
          {harness && (
            <>
              <label>
                Model
                <ModelPicker
                  // A harness switch resets "Other…" along with the model.
                  key={`${harness.key}-${formVersion}`}
                  id="pr-assessment-model"
                  harnessKey={harness.key}
                  value={model}
                  onChange={(value) => {
                    setModel(value);
                    setDone(false);
                  }}
                />
              </label>
              <label>
                Reasoning effort
                <select
                  id="pr-assessment-effort"
                  value={effort}
                  onChange={(event) => {
                    setEffort(event.target.value);
                    setDone(false);
                  }}
                >
                  {harness.efforts.map((value) => (
                    <option key={value} value={value}>
                      {value}
                    </option>
                  ))}
                </select>
              </label>
            </>
          )}
        </fieldset>
        <div className="agent-profile-actions pr-assessment-actions">
          {done && !dirty && (
            <span className="muted" role="status">
              Saved
            </span>
          )}
          {error && (
            <span className="error" role="alert">
              {error}
            </span>
          )}
          <button
            id="pr-assessment-agent-revert"
            type="button"
            className="secondary"
            title="Revert to the saved harness, model and effort"
            disabled={saving || !dirty}
            onClick={() => {
              clearEdits();
              setError("");
            }}
          >
            Revert
          </button>
          <button
            id="pr-assessment-agent-save"
            type="submit"
            disabled={saving || !dirty || !model.trim()}
          >
            {saving ? "Saving…" : "Save"}
          </button>
        </div>
      </form>
    </section>
  );
}

// The instructions the PR health check's agent follows to judge review feedback.
// The app supplies the evidence, output format and safety rules around them.
function AssessmentPromptEditor({
  initialPrompt,
  defaultPrompt,
  onSaved,
}: {
  initialPrompt: string;
  defaultPrompt: string;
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
      placeholder:
        "How the agent should assess a pull request's review feedback…",
    });
    editor.current = quill;
    quill.root.setAttribute("role", "textbox");
    quill.root.setAttribute("aria-multiline", "true");
    quill.root.setAttribute("aria-labelledby", "pr-assessment-label");
    quill.root.setAttribute("aria-describedby", "pr-assessment-help");
    quill.root.id = "pr-assessment-editor";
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

  const length = prompt.trim().length;
  const invalid = length === 0 || length > 10_000;
  return (
    <section className="panel prompt-settings" id="pr-assessment-prompt">
      <h2 id="pr-assessment-label">Prompt</h2>
      <p id="pr-assessment-help" className="muted">
        How the PR health check's agent judges review feedback: what counts as
        accounted for, uncertain or outstanding, how to write the report, and
        who counts as a reviewer. The application supplies the PR evidence, the
        output format, and the read-only safety rules, so they don't belong
        here. Saving applies to checks started afterward.
      </p>
      <form
        id="pr-assessment-form"
        onSubmit={async (event) => {
          event.preventDefault();
          if (invalid || saving) return;
          setSaving(true);
          setNotice("");
          setError("");
          try {
            const result = await unwrap(
              rpc.updatePrAssessmentPrompt({
                headers: headers(),
                input: { prompt },
              }),
            );
            setSaved(result.pr_assessment_prompt);
            onSaved(result.pr_assessment_prompt);
            setPrompt(result.pr_assessment_prompt);
            editor.current?.setText(result.pr_assessment_prompt);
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
          {length.toLocaleString()} / 10,000 characters
          {prompt !== saved ? " · Unsaved changes" : ""}
        </p>
        <div className="actions">
          <button
            id="restore-default-pr-assessment"
            type="button"
            className="secondary"
            disabled={saving || prompt.trim() === defaultPrompt.trim()}
            title="Load the built-in prompt into the editor; Save keeps it"
            onClick={() => editor.current?.setText(defaultPrompt.trim())}
          >
            Restore default
          </button>
          <button
            id="revert-pr-assessment"
            type="button"
            className="secondary"
            aria-busy={saving}
            disabled={saving || prompt === saved}
            onClick={() => editor.current?.setText(saved)}
          >
            Revert
          </button>
          <button
            id="save-pr-assessment"
            type="submit"
            aria-busy={saving}
            disabled={saving || invalid || prompt === saved}
          >
            {saving ? "Saving…" : "Save"}
          </button>
        </div>
        {invalid && (
          <p role="alert">
            Enter a prompt of 1 to 10,000 characters. An empty prompt can't
            assess anything.
          </p>
        )}
        {error && <p role="alert">{error}</p>}
        {notice && <p role="status">{notice}</p>}
      </form>
    </section>
  );
}
