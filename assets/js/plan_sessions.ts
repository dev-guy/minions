import type { WorkspaceSessions } from "./workspace_sessions";

// The open sessions in a checkout besides the one shown: agents before shells,
// newest first.
export function checkoutSessions(
  snapshot: WorkspaceSessions | undefined,
  checkoutId: string,
  shownSessionId: string,
) {
  const open = <T extends WorkspaceSessions["terminals"][number] | Run>(
    sessions: T[],
  ) =>
    sessions
      .filter(
        (session) =>
          session.checkout_id === checkoutId &&
          !session.closed &&
          session.session_id !== shownSessionId,
      )
      .sort((a, b) => Date.parse(b.inserted_at) - Date.parse(a.inserted_at));
  return [
    ...open(snapshot?.runs ?? []).map((run) => ({
      kind: "agent" as const,
      session: run,
    })),
    ...open(snapshot?.terminals ?? []).map((shell) => ({
      kind: "shell" as const,
      session: shell,
    })),
  ];
}
type Run = WorkspaceSessions["runs"][number];

export const planProgress = (queue: { state: string }[]) =>
  `${queue.filter((row) => row.state === "done").length} of ${queue.length} done`;

type PlanChoice = { id: string; name: string };

// The plan a session's header shows, and the plans to choose from. `chosen` is
// "" for no plan and undefined before anyone chose. A session with only the
// plan it was started for has nothing to choose, and a choice that no longer
// applies gives way to that plan.
export function headerPlan(
  started: PlanChoice | undefined,
  ticketPlans: PlanChoice[],
  chosen: string | undefined,
): { planId: string; options: PlanChoice[] } {
  const others = ticketPlans.filter((plan) => plan.id !== started?.id);
  const fallback = started?.id ?? "";
  if (others.length === 0) return { planId: fallback, options: [] };
  const options = started ? [started, ...others] : others;
  const applies =
    chosen === "" || options.some((option) => option.id === chosen);
  return { planId: applies ? chosen! : fallback, options };
}

const choicesKey = "minions.session-plans";
const MAX_CHOICES = 100;

// Session id and plan id pairs, newest first.
function readPlanChoices(): [string, string][] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(choicesKey) || "[]");
    return Array.isArray(saved)
      ? saved.filter(
          (pair) =>
            Array.isArray(pair) &&
            pair.length === 2 &&
            pair.every((value) => typeof value === "string"),
        )
      : [];
  } catch {
    return [];
  }
}

export const readPlanChoice = (sessionId: string) =>
  readPlanChoices().find(([id]) => id === sessionId)?.[1];

export function savePlanChoice(sessionId: string, planId: string) {
  try {
    localStorage.setItem(
      choicesKey,
      JSON.stringify(
        [
          [sessionId, planId],
          ...readPlanChoices().filter(([id]) => id !== sessionId),
        ].slice(0, MAX_CHOICES),
      ),
    );
  } catch {
    // The choice still applies until the page reloads.
  }
}
