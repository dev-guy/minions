import { checkoutName } from "./checkout_path";
import type { SessionLocation } from "./routes";
import {
  useSessionSnapshot,
  type WorkspaceSessions,
} from "./workspace_sessions";
import { harnessLabel, useHarnesses, type Harness } from "./harnesses";

export type WorkspaceSession = {
  sessionId: string;
  kind: "agent" | "shell";
  // An agent session's harness key.
  harness?: string;
  name: string;
  status: string;
  color?: string | null;
  ticket?: { identifier: string; url?: string | null };
  prUrl?: string | null;
  // The work item its checkout was reserved for when an agent session started.
  workItemId?: string | null;
  // The plan an agent session was started for.
  planId?: string | null;
  // Printed output since about the last snapshot poll.
  outputActive?: boolean;
  insertedAt: string;
};

// A plain run is named after its harness; its skill is "plain". Skill runs
// carry their label; runs started before skills were definitions fall back to the
// skill command.
export const agentSessionName = (
  run: { skill: string; agent: string; inputs: { label?: string } },
  harnesses: Harness[] | undefined,
) =>
  run.skill === "plain"
    ? harnessLabel(harnesses, run.agent)
    : run.inputs.label || run.skill;

// An open session's checkout and tab name, as the sidebar shows them.
export function openSessionLabel(
  location: SessionLocation | null,
  snapshot: WorkspaceSessions | undefined,
  checkouts: { id: string; path: string; title?: string | null }[] | undefined,
  harnesses: Harness[] | undefined,
): string | undefined {
  if (!location) return undefined;
  const run =
    location.kind === "agent"
      ? snapshot?.runs.find((r) => r.session_id === location.sessionId)
      : undefined;
  const shell =
    location.kind === "shell"
      ? snapshot?.terminals.find((t) => t.session_id === location.sessionId)
      : undefined;
  const session = run ?? shell;
  if (!session || session.closed) return undefined;
  const name = run
    ? run.name || agentSessionName(run, harnesses)
    : session.name;
  const checkout = checkouts?.find((c) => c.id === session.checkout_id);
  return checkout ? `${checkoutName(checkout)} · ${name}` : (name ?? undefined);
}

export function useWorkspaceSessions(checkoutId: string) {
  const snapshot = useSessionSnapshot();
  const harnesses = useHarnesses().data;
  const terminals = (snapshot.data?.terminals || []).filter(
    (terminal) => terminal.checkout_id === checkoutId,
  );
  const sessions: WorkspaceSession[] = [
    ...(snapshot.data?.runs || [])
      .filter((run) => run.checkout_id === checkoutId && !run.closed)
      .map((run) => ({
        sessionId: run.session_id,
        kind: "agent" as const,
        harness: run.agent,
        name: run.name || agentSessionName(run, harnesses),
        status: run.status,
        color: run.color,
        ticket: run.ticket || undefined,
        prUrl: run.inputs.pr_url,
        workItemId: run.work_item_id,
        planId: run.plan_id,
        outputActive: run.output_active,
        insertedAt: run.inserted_at,
      })),
    ...terminals
      .filter((shell) => !shell.closed)
      .map((shell) => ({
        sessionId: shell.session_id,
        kind: "shell" as const,
        name: shell.name,
        status: shell.status,
        color: shell.color,
        outputActive: shell.output_active,
        insertedAt: shell.inserted_at,
      })),
    // Oldest first, agents and shells together, so a new tab lands on the right.
  ].sort((a, b) => Date.parse(a.insertedAt) - Date.parse(b.insertedAt));
  return {
    sessions,
    terminals,
    query: snapshot,
    loading: snapshot.isPending,
    error: snapshot.isError,
  };
}
export const sessionKey = (session: WorkspaceSession) =>
  `${session.kind}:${session.sessionId}`;
