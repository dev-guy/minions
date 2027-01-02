import { navigate, routePath } from "./routes";
import { SKILL_SETTINGS_PATH, sessionTypes } from "./new_session_menu";
import {
  useSessionSnapshot as useRuns,
  workspaceSessionsKey,
} from "./workspace_sessions";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { WorkspaceContextHeader } from "./workspace_context";
import {
  missingFields,
  skillKeyOf,
  useSkillDefinitions,
  type ActionKind,
  type SkillOption,
  type SkillValue,
  type SkillValues,
} from "./skills";
import { SkillFields } from "./skill_fields";
import { createPortal } from "react-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { rpc, headers, unwrap, type Dashboard } from "./api";

type CheckoutLabel = Pick<
  Dashboard["checkouts"][number],
  "id" | "title" | "path" | "prUrl" | "hasGit"
> &
  Partial<
    Pick<Dashboard["checkouts"][number], "branch" | "repositoryId" | "kind">
  >;
type TicketLabel = Pick<Dashboard["tickets"][number], "identifier" | "url"> & {
  title?: string | null;
};
import { AdditionalInstructions } from "./additional_instructions";
import { SamplePrompts } from "./sample_prompts";
import { WorkspaceTerminals } from "./workspace_terminals";
import { formatDate } from "./dates";
import { ModelPicker } from "./models";
import {
  harnessesKey,
  harnessLabel,
  useHarnesses,
  type Harness,
} from "./harnesses";
import { HarnessName } from "./harness_name";

type LaunchDetails = {
  // A harness with no default model has none until the user picks one.
  profile: { model: string | null; effort: string };
  // The user's last fullscreen choice for this harness.
  fullscreen: boolean;
  // The user's last fast mode choice for this harness.
  fast: boolean;
  // The same for auto mode.
  auto: boolean;
  // Plain agents: the shared prompt they start with.
  prompt?: string;
  // Skills: workspace values and the form's starting values.
  context?: Record<string, string | null>;
  defaults?: SkillValues;
  // Options of fields that read them from the checkout; null when unreadable.
  options?: Record<string, SkillOption[] | null>;
  // Skills that need an agent access token: the user's, and the one preselected.
  tokens?: { id: string; name: string; expires_at: string }[];
  token_id?: string | null;
  // Workspace values or options that could not be read.
  warnings?: string[];
};
export type Run = {
  id: string;
  session_id: string;
  work_item_id: string | null;
  checkout_id: string;
  // The plan its skill was started for.
  plan_id: string | null;
  ticket: TicketLabel | null;
  reservation_id: string | null;
  name?: string | null;
  color?: string | null;
  status: string;
  skill: string;
  // The harness key.
  agent: string;
  model: string;
  effort: string;
  auto: boolean;
  yolo: boolean;
  closed: boolean;
  error?: string;
  inserted_at: string;
  attach_command: string;
  tmux_name: string;
  // tmux saw pane output within the last few seconds.
  output_active?: boolean;
  tmux_socket: string;
  inputs: {
    additional_prompt?: string;
    pr_url?: string;
    branch: string;
    // Skill runs, and the label older runs lack.
    skill_key?: string;
    label?: string;
    values?: SkillValues;
    arguments?: string;
  };
};
async function action<T>(
  operation:
    | "skill_details"
    | "preview_skill"
    | "preview_command"
    | "start_skill"
    | "harness_details"
    | "start_harness"
    | "list"
    | "attach"
    | "stop",
  params: Record<string, unknown> = {},
): Promise<T> {
  return (await unwrap(
    rpc.agentAction({ headers: headers(), input: { operation, params } }),
  )) as T;
}

export function AgentActions({
  workItemId,
  ticket,
  repository,
  checkout,
  disabled = false,
  onReserve,
  onUnreserve,
}: {
  workItemId?: string | null;
  ticket?: TicketLabel;
  repository: string;
  checkout: CheckoutLabel;
  disabled?: boolean;
  // A Reserve button, when the checkout has no ticket and can take one.
  onReserve?: () => void;
  // An Unreserve button, when the checkout is reserved for a ticket.
  onUnreserve?: () => void;
}) {
  const runs = useRuns();
  const skills = useSkillDefinitions();
  const harnesses = useHarnesses();
  const [launch, setLaunch] = useState<{
    kind: ActionKind;
    sequence: number;
  } | null>(null);
  const [terminalsOpen, setTerminalsOpen] = useState(false);
  const agentUnavailable = disabled || runs.isPending || runs.isError;
  return (
    <>
      {/* Reserve, then the Sessions button, sit above the New session menu;
          Unreserve sits below it. */}
      {onReserve && !onUnreserve && (
        <button
          id={`reserve-${checkout.id}`}
          type="button"
          className="secondary small"
          onClick={onReserve}
        >
          Reserve
        </button>
      )}
      {runs.isError && <small role="status">Agent sessions unavailable</small>}
      <WorkspaceTerminals
        workItemId={workItemId}
        repository={repository}
        checkout={checkout}
        ticket={ticket}
        openNew={terminalsOpen}
        launch={launch}
        onClose={() => setTerminalsOpen(false)}
        disabled={disabled}
      />
      <select
        id={`agent-actions-${workItemId || checkout.id}`}
        aria-label={`New session for ${checkout.title || checkout.path}`}
        value=""
        disabled={disabled}
        onChange={(event) => {
          if (event.target.value === "skill-settings") {
            navigate(SKILL_SETTINGS_PATH);
            return;
          }
          if (event.target.value === "shell") {
            setTerminalsOpen(true);
            return;
          }
          const kind = event.target.value as ActionKind;
          setLaunch((previous) => ({
            kind,
            sequence: (previous?.sequence || 0) + 1,
          }));
        }}
      >
        <option value="" hidden>
          New session
        </option>
        <option value="skill-settings">Skill settings…</option>
        <hr />
        {sessionTypes({
          harnesses: harnesses.data,
          skills: skills.data,
          hasGit: checkout.hasGit,
        }).map((type) => (
          <option
            key={type.id}
            value={type.id}
            title={type.disabledReason}
            disabled={
              type.id === "shell"
                ? disabled
                : !!type.disabledReason || agentUnavailable
            }
          >
            {type.label}
          </option>
        ))}
      </select>
      {onUnreserve && (
        <button
          id={`unreserve-${workItemId || checkout.id}`}
          type="button"
          className="secondary small"
          onClick={onUnreserve}
        >
          Unreserve
        </button>
      )}
    </>
  );
}

type AgentDialogProps = {
  workItemId?: string | null;
  ticket?: TicketLabel;
  repository: string;
  checkout: CheckoutLabel;
  kind: ActionKind;
  close: () => void;
  // The started session opens in the terminal panel.
  onStarted: (run: Run) => void;
};

// The last run error of an agent session, as a warning icon beside the
// terminal panel's tabs that opens the error. Shows nothing without one.
export function AgentRunError({ sessionId }: { sessionId: string }) {
  const runs = useRuns();
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const popover = useRef<HTMLDivElement>(null);
  const run = runs.data?.runs.find((r) => r.session_id === sessionId);
  const message = run && !run.closed ? run.error : null;
  useEffect(() => {
    if (!open) return;
    const dismiss = (event: MouseEvent) => {
      if (
        !popover.current?.contains(event.target as Node) &&
        !button.current?.contains(event.target as Node)
      )
        setOpen(false);
    };
    document.addEventListener("mousedown", dismiss);
    return () => document.removeEventListener("mousedown", dismiss);
  }, [open]);
  useEffect(() => {
    if (!message) setOpen(false);
  }, [message]);
  if (!message) return null;
  const popoverId = `run-error-${sessionId}`;
  return (
    <span className="run-error">
      <button
        ref={button}
        id={`${popoverId}-button`}
        type="button"
        className="run-error-button"
        aria-label="Session error"
        title="Session error"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? popoverId : undefined}
        onClick={() => setOpen(!open)}
      >
        <span className="hero-exclamation-triangle size-4" aria-hidden="true" />
      </button>
      {open && (
        <div
          ref={popover}
          id={popoverId}
          className="run-error-popover"
          role="dialog"
          aria-label="Session error"
          tabIndex={-1}
          onKeyDown={(event) => {
            if (event.key !== "Escape") return;
            event.preventDefault();
            event.stopPropagation();
            setOpen(false);
            button.current?.focus();
          }}
        >
          <p className="agent-error">{message}</p>
        </div>
      )}
    </span>
  );
}

// The harnesses a skill can run on: enabled, able to run skills, and on its
// "Runs on" list when it has one.
const skillHarnesses = (
  harnesses: Harness[] | undefined,
  allowed: string[] = [],
) =>
  (harnesses ?? []).filter(
    (h) =>
      h.enabled &&
      h.capabilities.skills &&
      (allowed.length === 0 || allowed.includes(h.key)),
  );

// Where the last harness used is kept: per skill, and once for plain sessions.
const lastHarnessKey = (skillKey: string | null) =>
  skillKey ? `minions.skill-harness.${skillKey}` : "minions.session-harness";

function storedHarness(skillKey: string | null): string | null {
  try {
    return localStorage.getItem(lastHarnessKey(skillKey));
  } catch {
    return null;
  }
}

// Launch form for a plain harness session and for skills, which run on any harness
// that can run skills.
export function AgentDialog({
  workItemId,
  ticket,
  checkout,
  kind,
  close,
  onStarted,
}: AgentDialogProps) {
  const cache = useQueryClient();
  const skillKey = skillKeyOf(kind);
  const skills = useSkillDefinitions();
  const definition = skillKey
    ? skills.data?.find((skill) => skill.key === skillKey)
    : undefined;
  const harnesses = useHarnesses();
  // A plain session runs on any enabled harness whose CLI is installed.
  const choices = skillKey
    ? skillHarnesses(harnesses.data, definition?.harnesses)
    : (harnesses.data ?? []).filter((h) => h.enabled && h.installed);
  // The last harness used here, else the first by position.
  const [chosenAgent, setChosenAgent] = useState<string | null>(() =>
    storedHarness(skillKey),
  );
  const agent: string =
    (choices.find((h) => h.key === chosenAgent) ?? choices[0])?.key ?? "";
  const harness = harnesses.data?.find((h) => h.key === agent);
  const agentName = harnessLabel(harnesses.data, agent);
  const title = skillKey ? (definition?.label ?? "Skill") : "Harness";
  // Each harness has its own configured model, effort, fullscreen and fast choice.
  const chooseAgent = (key: string) => {
    setChosenAgent(key);
    setModel(null);
    setEffort(null);
    setFullscreen(null);
    setFast(null);
    setAuto(null);
  };
  // Plain agents start in the checkout itself, not on its reserved work item.
  const target =
    skillKey && workItemId
      ? { work_item_id: workItemId }
      : { checkout_id: checkout.id };
  const details = useQuery({
    queryKey: ["agent-launch", kind, agent, workItemId, checkout.id],
    queryFn: () =>
      action<LaunchDetails>(skillKey ? "skill_details" : "harness_details", {
        ...target,
        key: skillKey,
        harness: agent,
      }),
    enabled: !!agent,
  });
  const [edited, setEdited] = useState<SkillValues>({});
  const values: SkillValues = { ...(details.data?.defaults ?? {}), ...edited };
  const setValue = (name: string, value: SkillValue) =>
    setEdited((previous) => ({ ...previous, [name]: value }));
  const dynamicOptions = details.data?.options;
  const fields = useMemo(
    () =>
      (definition?.fields ?? []).map((field) =>
        field.optionsFrom
          ? { ...field, options: dynamicOptions?.[field.name] ?? [] }
          : field,
      ),
    [definition, dynamicOptions],
  );
  const missing = missingFields(fields, values);
  const [model, setModel] = useState<string | null>(null);
  const [effort, setEffort] = useState<string | null>(null);
  const [yolo, setYolo] = useState(false);
  // Each agent remembers its own choice, so a harness switch resets it.
  const [fullscreen, setFullscreen] = useState<boolean | null>(null);
  const [fast, setFast] = useState<boolean | null>(null);
  const [auto, setAuto] = useState<boolean | null>(null);
  const [chosenToken, setChosenToken] = useState<string | null>(null);
  const tokens = details.data?.tokens ?? [];
  // A token revoked since it was chosen gives way to the preselected one.
  const tokenId = tokens.some((token) => token.id === chosenToken)
    ? chosenToken
    : details.data?.token_id;
  const instructionsKey = `minions.skill-instructions.${skillKey}.${workItemId || checkout.id}`;
  const [additionalPrompt, setAdditionalPrompt] = useState<string | null>(
    () => {
      if (!skillKey) return null;
      try {
        return localStorage.getItem(instructionsKey);
      } catch {
        return null;
      }
    },
  );
  useEffect(() => {
    if (!skillKey || additionalPrompt === null) return;
    try {
      if (additionalPrompt)
        localStorage.setItem(instructionsKey, additionalPrompt);
      else localStorage.removeItem(instructionsKey);
    } catch {
      /* Instructions remain editable if browser storage is unavailable. */
    }
  }, [skillKey, instructionsKey, additionalPrompt]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const errorRef = useRef<HTMLParagraphElement>(null);
  const loadError =
    (skillKey && skills.isSuccess && !definition
      ? "This skill no longer exists. Close this panel and choose another."
      : "") ||
    (skillKey && definition && harnesses.isSuccess && choices.length === 0
      ? "No enabled harness runs this skill. Check its Runs on list in Settings → Skills."
      : "") ||
    (!skillKey && harnesses.isSuccess && choices.length === 0
      ? "No enabled harness is installed. Check Settings → Harnesses."
      : "") ||
    (details.isError
      ? details.error.message ||
        `Could not load ${agentName} launch options. Close and reopen this panel to try again.`
      : "");
  const visibleError = error || loadError;
  useEffect(() => {
    if (!visibleError) return;
    errorRef.current?.focus();
    errorRef.current?.scrollIntoView({ block: "nearest" });
  }, [visibleError]);
  const dialog = useRef<HTMLDivElement>(null);
  // The Preview button asks for the command the form's current settings would
  // run, then shows it.
  const previewDialog = useRef<HTMLDialogElement>(null);
  const preview = useMutation({
    mutationFn: () =>
      action<{ command: string; typed: string }>(
        "preview_command",
        launchParams(),
      ),
  });
  const showPreview = () => {
    preview.mutate();
    previewDialog.current?.showModal();
  };
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    dialog.current?.focus();
    const handle = (event: KeyboardEvent) => {
      // The open preview handles its own Escape and focus.
      if (previewDialog.current?.open) return;
      if (event.key === "Escape") close();
      if (event.key === "Tab" && dialog.current) {
        const elements = Array.from(
          dialog.current.querySelectorAll<HTMLElement>(
            'summary:not([aria-disabled="true"]), button:not(:disabled), select:not(:disabled), input:not(:disabled), a[href], textarea, [tabindex="0"]',
          ),
        ).filter((el) => el.getClientRects().length > 0);
        const first = elements[0],
          last = elements[elements.length - 1];
        if (
          event.shiftKey &&
          (document.activeElement === first ||
            document.activeElement === dialog.current)
        ) {
          event.preventDefault();
          last?.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first?.focus();
        }
      }
    };
    document.addEventListener("keydown", handle);
    return () => {
      document.removeEventListener("keydown", handle);
      previous?.focus();
    };
  }, []);
  const ready = !!details.data && !!harness && (!skillKey || !!definition);
  // A harness that can't run inline always runs fullscreen.
  const inline = harness?.capabilities.inline ?? true;
  const fastAvailable = harness?.capabilities.fast ?? false;
  // What Start sends, and what Preview describes.
  const launchParams = () => ({
    ...target,
    ...(skillKey ? { key: skillKey, values } : {}),
    ...(tokenId ? { token_id: tokenId } : {}),
    harness: agent,
    model: (model ?? details.data?.profile.model)?.trim(),
    effort: effort ?? details.data?.profile.effort,
    auto: auto ?? details.data?.auto ?? false,
    yolo,
    fullscreen: fullscreen ?? details.data?.fullscreen ?? false,
    fast: fastAvailable && (fast ?? details.data?.fast ?? false),
    additional_prompt: additionalPrompt || "",
  });
  async function start(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const result = await action<Run>(
        skillKey ? "start_skill" : "start_harness",
        launchParams(),
      );
      void cache.invalidateQueries({ queryKey: workspaceSessionsKey });
      // The next launch prefills the auto, fullscreen and fast choices just saved.
      void cache.invalidateQueries({ queryKey: ["agent-launch"] });
      // A newly entered model joins the list.
      void cache.invalidateQueries({ queryKey: harnessesKey });
      try {
        localStorage.setItem(lastHarnessKey(skillKey), agent);
      } catch {
        /* The dialog then opens on the first harness next time. */
      }
      onStarted(result);
    } catch (e) {
      // A refused token leaves the list.
      if (tokenId) void cache.invalidateQueries({ queryKey: ["agent-launch"] });
      setError(
        e instanceof Error && e.message
          ? e.message
          : `Could not complete the ${agentName} action. Try again.`,
      );
    } finally {
      setBusy(false);
    }
  }
  const formId = `${skillKey ?? kind}-form-${workItemId || checkout.id}`;
  return createPortal(
    <div className="app-shell agent-overlay">
      <div
        ref={dialog}
        role="dialog"
        aria-modal="true"
        aria-labelledby="agent-dialog-title"
        tabIndex={-1}
        className="agent-dialog agent-dialog-launch"
      >
        <header className="agent-heading">
          <div>
            <h2 id="agent-dialog-title">{title}</h2>
            <WorkspaceContextHeader
              showPath={false}
              checkout={checkout}
              ticket={ticket}
              prUrl={checkout.prUrl}
            />
          </div>
          <div className="agent-heading-actions">
            <button
              className="close-x"
              onClick={close}
              aria-label="Close agent panel"
              title="Close agent panel"
            >
              ×
            </button>
          </div>
        </header>
        <form id={formId} onSubmit={start} className="agent-form">
          {definition?.description && <p>{definition.description}</p>}
          {details.data?.warnings?.map((warning) => (
            <p key={warning} className="skill-warning" role="status">
              {warning}
            </p>
          ))}
          {definition && details.data && (
            <SkillFields
              idPrefix={`skill-field-${definition.key}`}
              fields={fields}
              values={values}
              onChange={setValue}
              disabled={busy}
            />
          )}
          <fieldset
            className="agent-run-settings agent-run-settings-plain"
            disabled={busy || !ready}
          >
            {/* The harness last started here is chosen next time. */}
            <fieldset className="agent-harness-group">
              <legend>Harness (Saved)</legend>
              {choices.length === 1 && (
                <p id={`agent-harness-${formId}`}>
                  Runs on{" "}
                  <strong>
                    <HarnessName harness={choices[0]} />
                  </strong>
                </p>
              )}
              {choices.length > 1 && (
                <div className="agent-review-mode agent-choice">
                  {choices.map((choice) => (
                    <label key={choice.key}>
                      <input
                        type="radio"
                        id={`agent-${choice.key}-${formId}`}
                        name={`agent-${formId}`}
                        checked={agent === choice.key}
                        onChange={() => chooseAgent(choice.key)}
                      />{" "}
                      <HarnessName harness={choice} />
                    </label>
                  ))}
                </div>
              )}
            </fieldset>
            <label>
              Model (Saved)
              <ModelPicker
                // A harness switch resets "Other…" along with the model.
                key={agent}
                id={`agent-model-${formId}`}
                harnessKey={agent}
                value={(model ?? details.data?.profile.model) || ""}
                onChange={setModel}
              />
            </label>
            <label>
              Reasoning effort (Saved)
              <select
                aria-label="Reasoning effort"
                value={(effort ?? details.data?.profile.effort) || ""}
                onChange={(event) => setEffort(event.target.value)}
              >
                {(harness?.efforts ?? []).map((value) => (
                  <option key={value}>{value}</option>
                ))}
              </select>
            </label>
            {tokens.length > 0 && (
              <label>
                Agent access token (Saved)
                <select
                  id={`agent-token-${formId}`}
                  value={tokenId ?? ""}
                  onChange={(event) => setChosenToken(event.target.value)}
                >
                  {/* Names can repeat; the expiry tells them apart. */}
                  {tokens.map((token) => (
                    <option key={token.id} value={token.id}>
                      {token.name} (expires {formatDate(token.expires_at)})
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label className="agent-yolo-toggle">
              <input
                type="checkbox"
                id={`agent-auto-${formId}`}
                checked={auto ?? details.data?.auto ?? false}
                onChange={(event) => {
                  setAuto(event.target.checked);
                  if (event.target.checked) setYolo(false);
                }}
              />{" "}
              Auto mode (Saved)
            </label>
            <small>
              {agentName} approves many actions without asking you, and asks
              about risky ones. With this and YOLO both off, it asks for your
              approval.
            </small>
            <label className={`agent-yolo-toggle ${yolo ? "yolo-on" : ""}`}>
              <input
                type="checkbox"
                checked={yolo}
                onChange={(event) => {
                  setYolo(event.target.checked);
                  if (event.target.checked) setAuto(false);
                }}
              />{" "}
              YOLO
            </label>
            <small>
              YOLO disables approval prompts and sandbox restrictions for this
              run.
            </small>
            {fastAvailable && (
              <>
                <label className="agent-yolo-toggle">
                  <input
                    type="checkbox"
                    id={`agent-fast-${formId}`}
                    checked={fast ?? details.data?.fast ?? false}
                    onChange={(event) => setFast(event.target.checked)}
                  />{" "}
                  Fast (Saved)
                </label>
                <small>
                  Faster replies on models that support it, but it can use up
                  your {agentName} usage limits or credits sooner.
                </small>
              </>
            )}
            {inline && (
              <>
                <label
                  className="agent-yolo-toggle"
                  title={`Fullscreen: ${agentName} takes over the whole terminal and handles the mouse itself, so you can click its menus and question options. Its conversation stays out of the terminal's scrollback, so you scroll inside ${agentName} instead.\n\nOff (inline): ${agentName}'s output flows into the terminal's scrollback, so the history menu and text selection work, but clicks don't reach its menus.`}
                >
                  <input
                    type="checkbox"
                    id={`agent-fullscreen-${formId}`}
                    checked={fullscreen ?? details.data?.fullscreen ?? false}
                    onChange={(event) => setFullscreen(event.target.checked)}
                  />{" "}
                  Fullscreen (Saved)
                </label>
                <small>
                  Clickable question options; scroll inside {agentName} instead
                  of the terminal&apos;s history.
                </small>
              </>
            )}
          </fieldset>
          {details.isPending && <p role="status">Loading harness settings…</p>}
          <SamplePrompts
            id={`sample-prompts-${formId}`}
            prompts={definition?.samplePrompts ?? []}
            instructions={additionalPrompt || ""}
            onAdd={setAdditionalPrompt}
            disabled={busy}
          />
          <AdditionalInstructions
            id={`additional-instructions-${formId}`}
            value={additionalPrompt || ""}
            onChange={setAdditionalPrompt}
            disabled={busy}
            saved={!!skillKey}
          />
          <footer className="agent-footer">
            {visibleError && (
              <p
                ref={errorRef}
                id={`agent-launch-error-${formId}`}
                tabIndex={-1}
                className="agent-error agent-launch-error"
                role="alert"
              >
                {visibleError}
              </p>
            )}
            {/* A new tab, so the form keeps what's been entered. */}
            <a
              id={`prompt-settings-${formId}`}
              className="external-link agent-footer-aside"
              href={routePath({ view: "settings", tab: "prompt" })}
              target="_blank"
              rel="noreferrer"
              data-tooltip="Open Settings → Prompts in a new tab"
            >
              Prompt settings <span aria-hidden="true">↗</span>
            </a>
            <button type="button" className="secondary" onClick={close}>
              Cancel
            </button>
            <button
              id={`launch-preview-${formId}`}
              type="button"
              className="secondary"
              aria-haspopup="dialog"
              title="Show the command this will run"
              disabled={busy || !ready || missing.length > 0}
              onClick={showPreview}
            >
              Preview
            </button>
            <button
              type="submit"
              className={yolo ? "danger" : "start"}
              aria-describedby={
                visibleError ? `agent-launch-error-${formId}` : undefined
              }
              title={
                missing.length
                  ? `Fill in ${missing.map((field) => field.label).join(", ")}.`
                  : undefined
              }
              aria-busy={busy}
              disabled={busy || !ready || missing.length > 0}
            >
              {busy ? "Starting…" : yolo ? "YOLO" : "Start"}
            </button>
          </footer>
        </form>
        {/* Outside the form, so its Close never submits the launch. */}
        <dialog
          ref={previewDialog}
          className="launch-preview-dialog"
          aria-labelledby={`launch-preview-title-${formId}`}
        >
          <h2 id={`launch-preview-title-${formId}`}>Command</h2>
          {preview.isPending && <p role="status">Loading…</p>}
          {preview.isError && (
            <p className="error" role="alert">
              {preview.error.message || "Could not build the command."}
            </p>
          )}
          {preview.isSuccess && (
            <>
              <pre className="launch-preview">{preview.data.command}</pre>
              {preview.data.typed && (
                <>
                  <p>Then typed into {agentName}:</p>
                  <pre className="launch-preview">{preview.data.typed}</pre>
                </>
              )}
            </>
          )}
          <div className="dialog-footer">
            <button
              type="button"
              className="secondary"
              onClick={() => previewDialog.current?.close()}
            >
              Close
            </button>
          </div>
        </dialog>
      </div>
    </div>,
    document.body,
  );
}
