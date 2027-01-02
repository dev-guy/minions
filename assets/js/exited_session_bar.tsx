import React, { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  agentAction,
  unavailable,
  type Conversation,
} from "./resume_conversation";
import { useCloseSession } from "./session_tabs";
import { workspaceSessionsKey } from "./workspace_sessions";

type SessionConversation = Conversation & { for_session_id: string };

// Why an exited harness can't resume in its tab, by its conversation_action.
const notResumable: Record<string, string> = {
  ...unavailable,
  missing_id:
    "Minions never learned this conversation's ID, as when notifications were off when it started.",
  open: "The agent is still running.",
};

// Shown under an agent's dead pane: its output stays readable until the
// operator resumes the conversation in this tab or closes it.
export function ExitedSessionBar({
  sessionId,
  code,
  label,
  onClosed,
}: {
  sessionId: string;
  code: number;
  label: string;
  onClosed: () => void;
}) {
  const cache = useQueryClient();
  const close = useCloseSession();
  const [busy, setBusy] = useState<"resume" | "close" | null>(null);
  const [error, setError] = useState("");
  const conversation = useQuery({
    queryKey: ["session-conversation", sessionId, code],
    queryFn: async () =>
      (
        await agentAction<{ rows: SessionConversation[] }>(
          "session_conversations",
          { session_ids: [sessionId] },
        )
      ).rows.find((row) => row.for_session_id === sessionId) ?? null,
  });
  const row = conversation.data;
  // Only the conversation's newest launch resumes; an older one continued elsewhere.
  const reason = !row
    ? conversation.isPending
      ? null
      : "This conversation can't be resumed."
    : row.session_id !== sessionId
      ? "This conversation continued in another session."
      : row.conversation_action === "resume"
        ? null
        : notResumable[row.conversation_action] ||
          "This conversation can't be resumed.";
  const run = async (kind: "resume" | "close", action: () => Promise<void>) => {
    setBusy(kind);
    setError("");
    try {
      await action();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };
  return (
    <div
      className="exited-session-bar"
      id={`exited-session-bar-${sessionId}`}
      role="region"
      aria-label="Agent exited"
    >
      <div className="exited-session-text">
        <span
          className={`exited-session-status ${code === 0 ? "" : "exited-session-failed"}`}
        >
          <span
            className={`${code === 0 ? "hero-check-circle" : "hero-exclamation-triangle"} size-4`}
            aria-hidden="true"
          />
          {label} exited{code === 0 ? "" : ` (status ${code})`}
        </span>
        {reason && <span className="exited-session-reason">{reason}</span>}
        {error && (
          <span className="exited-session-reason" role="alert">
            {error}
          </span>
        )}
      </div>
      <div className="exited-session-actions">
        <button
          type="button"
          id={`exited-session-close-${sessionId}`}
          className="secondary small"
          aria-busy={busy === "close"}
          disabled={busy !== null}
          // The agent has stopped, so closing needs no confirmation.
          onClick={() =>
            void run("close", async () => {
              await close({ kind: "agent", sessionId });
              onClosed();
            })
          }
        >
          {busy === "close" ? "Closing…" : "Close"}
        </button>
        <button
          type="button"
          id={`exited-session-resume-${sessionId}`}
          className="small"
          aria-busy={busy === "resume"}
          disabled={busy !== null || reason !== null || conversation.isPending}
          title={reason ?? undefined}
          onClick={() =>
            void run("resume", async () => {
              await agentAction("resume_in_place", { session_id: sessionId });
              void cache.invalidateQueries({ queryKey: workspaceSessionsKey });
            })
          }
        >
          {busy === "resume" ? "Resuming…" : "Resume"}
        </button>
      </div>
    </div>
  );
}
