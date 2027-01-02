import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { headers, rpc, unwrap } from "./api";
import type { Run } from "./agent_actions";
import { harnessLabel, useHarnesses } from "./harnesses";
import { useOpenSession } from "./terminal_history_menu";
import { workspaceSessionsKey } from "./workspace_sessions";
import { ModelPicker } from "./models";

export type Conversation = Pick<
  Run,
  "session_id" | "name" | "ticket" | "status"
> & {
  kind: "agent" | "shell";
  agent: string | null;
  model: string | null;
  effort: string | null;
  auto: boolean;
  yolo: boolean;
  branch: string | null;
  last_interaction_at: string;
  conversation_action: string;
};

// The conversation ran on another branch than the checkout has now. Resuming
// still works; switching first is only a suggestion.
export function branchSuggestion(
  row: Conversation,
  checkoutBranch: string | null | undefined,
) {
  return row.branch && checkoutBranch != null && row.branch !== checkoutBranch
    ? `This conversation ran on ${row.branch}; the checkout is on ${checkoutBranch}. Consider switching before resuming.`
    : undefined;
}

export type ResumeSettings = {
  model: string;
  effort: string;
  auto: boolean;
  yolo: boolean;
  fast: boolean;
};

// Why a conversation can neither open nor resume, by its conversation_action.
export const unavailable: Record<string, string> = {
  missing_id: "No recorded conversation ID",
  checkout_removed: "Checkout removed",
  harness_unavailable: "Harness is disabled or not installed",
  unsupported: "This harness does not support resume here",
  starting: "Terminal is still starting",
};

export async function agentAction<T>(
  operation: string,
  params: Record<string, unknown>,
) {
  return (await unwrap(
    rpc.agentAction({ headers: headers(), input: { operation, params } }),
  )) as T;
}

// Asks for a resumed conversation's model, reasoning effort, auto mode and YOLO,
// which start as the previous run's, and fast mode, which starts as the harness's saved
// choice. Mount it once the harnesses have loaded.
export function ResumeForm({
  id,
  row,
  pending,
  error,
  blocked,
  branchHint,
  onCancel,
  onSubmit,
}: {
  id: string;
  row: Conversation;
  pending: boolean;
  error?: string;
  // Why resuming can't start yet, shown in place of the hint.
  blocked?: string;
  // The checkout is on another branch than the conversation was; it can still resume.
  branchHint?: string;
  onCancel: () => void;
  onSubmit: (settings: ResumeSettings) => void;
}) {
  const harnesses = useHarnesses().data;
  const harness = harnesses?.find((h) => h.key === row.agent);
  const fastAvailable = harness?.capabilities.fast ?? false;
  const [settings, setSettings] = useState<Omit<ResumeSettings, "fast">>(
    () => ({
      model: row.model || harness?.defaultModel || "",
      effort:
        row.effort && harness?.efforts.includes(row.effort)
          ? row.effort
          : harness?.defaultEffort || "",
      auto: row.auto,
      yolo: row.yolo,
    }),
  );
  const saved = useQuery({
    queryKey: ["agent-launch", "resume", row.agent],
    queryFn: () =>
      agentAction<{ fast: boolean }>("harness_details", {
        harness: row.agent,
      }),
    enabled: fastAvailable,
  });
  const [chosenFast, setFast] = useState<boolean | null>(null);
  const fast = fastAvailable && (chosenFast ?? saved.data?.fast ?? false);
  return (
    <form
      id={`resume-conversation-${id}`}
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit({ ...settings, fast });
      }}
    >
      <p>
        Resume{" "}
        <strong>{row.name || harnessLabel(harnesses, row.agent || "")}</strong>{" "}
        with these settings.
      </p>
      <fieldset className="agent-run-settings" disabled={pending}>
        <legend>Run settings</legend>
        <label>
          Model
          <ModelPicker
            id={`resume-model-${id}`}
            harnessKey={row.agent || ""}
            value={settings.model}
            onChange={(model) => setSettings({ ...settings, model })}
          />
        </label>
        <label>
          Reasoning effort
          <select
            id={`resume-effort-${id}`}
            aria-label="Reasoning effort"
            value={settings.effort}
            onChange={(event) =>
              setSettings({ ...settings, effort: event.target.value })
            }
          >
            {(harness?.efforts ?? []).map((value) => (
              <option key={value}>{value}</option>
            ))}
          </select>
        </label>
        <label className="agent-yolo-toggle">
          <input
            id={`resume-auto-${id}`}
            type="checkbox"
            checked={settings.auto}
            onChange={(event) =>
              setSettings({
                ...settings,
                auto: event.target.checked,
                yolo: settings.yolo && !event.target.checked,
              })
            }
          />{" "}
          Auto mode
        </label>
        <small>
          Approves many actions without asking you, and asks about risky ones.
          With this and YOLO both off, the agent asks for your approval.
        </small>
        <label
          className={`agent-yolo-toggle ${settings.yolo ? "yolo-on" : ""}`}
        >
          <input
            id={`resume-yolo-${id}`}
            type="checkbox"
            checked={settings.yolo}
            onChange={(event) =>
              setSettings({
                ...settings,
                yolo: event.target.checked,
                auto: settings.auto && !event.target.checked,
              })
            }
          />{" "}
          YOLO
        </label>
        {settings.yolo ? (
          <small className="yolo-warning" role="status">
            YOLO mode is on: this conversation resumes with no approval prompts
            and no sandbox restrictions.
          </small>
        ) : (
          <small>
            These start as the previous run's settings. YOLO disables approval
            prompts and sandbox restrictions for this run.
          </small>
        )}
        {fastAvailable && (
          <>
            <label className="agent-yolo-toggle">
              <input
                id={`resume-fast-${id}`}
                type="checkbox"
                checked={fast}
                onChange={(event) => setFast(event.target.checked)}
              />{" "}
              Fast (Saved)
            </label>
            <small>
              Faster replies on models that support it, but it can use up your
              usage limits or credits sooner.
            </small>
          </>
        )}
      </fieldset>
      {blocked && <p className="muted">{blocked}</p>}
      {branchHint && (
        <p className="muted" role="status">
          {branchHint}
        </p>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="dialog-footer">
        <button
          id={`resume-cancel-${id}`}
          type="button"
          className="secondary"
          disabled={pending}
          onClick={onCancel}
        >
          Cancel
        </button>
        <button
          id={`resume-submit-${id}`}
          type="submit"
          className={settings.yolo ? "danger" : "start"}
          disabled={
            pending ||
            !settings.model ||
            !!blocked ||
            (fastAvailable && saved.isPending)
          }
        >
          {pending ? "Resuming…" : settings.yolo ? "YOLO" : "Resume"}
        </button>
      </div>
    </form>
  );
}

// Resumes an ended conversation in its checkout with the chosen run settings,
// then opens its new terminal and calls done.
export function ResumeCheckoutConversation({
  id,
  conversation,
  cancel,
  done,
}: {
  id: string;
  conversation: Conversation & { checkout_id: string };
  cancel: () => void;
  done: () => void;
}) {
  const cache = useQueryClient();
  const harnesses = useHarnesses().data;
  const openSession = useOpenSession();
  const checkout = openSession?.checkout(conversation.checkout_id);
  const [error, setError] = useState("");
  const resume = useMutation({
    mutationFn: (settings: ResumeSettings) =>
      agentAction<Run>("resume_conversation", {
        session_id: conversation.session_id,
        ...settings,
      }),
    onSuccess: (run) => {
      if (!openSession || !checkout) return;
      openSession.open({
        kind: "agent",
        sessionId: run.session_id,
        checkoutId: checkout.id,
        checkoutName:
          checkout.title ||
          checkout.path.split("/").filter(Boolean).at(-1) ||
          checkout.path,
        path: checkout.path,
        name:
          run.name ||
          conversation.name ||
          harnessLabel(harnesses, conversation.agent || ""),
        ticket: run.ticket || conversation.ticket || undefined,
        visitedAt: Date.now(),
      });
      done();
    },
    onError: (e) =>
      setError(e.message || "Unable to resume this conversation."),
    onSettled: () => {
      void cache.invalidateQueries({ queryKey: ["agent-inbox"] });
      void cache.invalidateQueries({ queryKey: ["tmux-sessions"] });
      void cache.invalidateQueries({ queryKey: workspaceSessionsKey });
      // A resume saves its fast mode choice for the next launch.
      void cache.invalidateQueries({ queryKey: ["agent-launch"] });
      void cache.invalidateQueries({
        queryKey: ["checkout-conversations", conversation.checkout_id],
      });
    },
  });
  const blocked = !checkout
    ? "This conversation's checkout isn't in your workspace."
    : undefined;
  const branchHint =
    checkout && branchSuggestion(conversation, checkout.branch);
  // The form's settings start from the harness's, so it waits for them.
  if (!harnesses) return <p role="status">Loading…</p>;
  return (
    <>
      {checkout && (
        <p>
          <code>{checkout.path}</code>
        </p>
      )}
      <ResumeForm
        id={id}
        row={conversation}
        pending={resume.isPending}
        error={error}
        blocked={blocked}
        branchHint={branchHint}
        onCancel={cancel}
        onSubmit={(settings) => {
          setError("");
          resume.mutate(settings);
        }}
      />
    </>
  );
}
