import React, { useEffect, useRef, useState } from "react";
import { checkoutName } from "./checkout_path";
import { useHarnesses } from "./harnesses";
import {
  checkoutSessions,
  headerPlan,
  planProgress,
  readPlanChoice,
  savePlanChoice,
} from "./plan_sessions";
import { PlanCheckout, PlanState, usePlan, useWorkItemPlans } from "./plans";
import { followLink, modifiedClick, routePath, sessionPath } from "./routes";
import { useOpenSession } from "./terminal_history_menu";
import { TicketLink } from "./ticket_link";
import { statusLabels } from "./work_item_status";
import { useSessionSnapshot } from "./workspace_sessions";
import { agentSessionName } from "./workspace_session_switcher";

type PlanQuery = ReturnType<typeof usePlan>;
type Plan = NonNullable<PlanQuery["data"]>;
type Row = NonNullable<Plan["queue"]>[number];

// The plan an open session's header shows, and the ones it can show instead: the
// plan the session was started for and the active plans with its ticket. The
// choice is kept in this browser. An empty session id reads nothing.
export function useHeaderPlan({
  sessionId,
  startedPlanId,
  workItemId,
}: {
  sessionId: string;
  startedPlanId: string;
  workItemId: string;
}) {
  // Choices made since the page loaded, by session, over the saved ones.
  const [choices, setChoices] = useState<Record<string, string>>({});
  const ticketPlans = useWorkItemPlans(sessionId && workItemId).data ?? [];
  // Behind the closed popup, only the count needs to keep up.
  const started = usePlan(sessionId && startedPlanId, 60_000);
  const { planId, options } = headerPlan(
    sessionId && startedPlanId
      ? {
          id: startedPlanId,
          name: started.data?.name ?? "The plan this session was started for",
        }
      : undefined,
    ticketPlans,
    choices[sessionId] ?? readPlanChoice(sessionId),
  );
  const plan = usePlan(planId, 60_000);
  return {
    planId,
    options,
    plan: plan.data,
    // A plan that can't be read leaves the session its usual header.
    showPlan: !!planId && (plan.isPending || !!plan.data),
    choose: (chosen: string) => {
      savePlanChoice(sessionId, chosen);
      setChoices((previous) => ({ ...previous, [sessionId]: chosen }));
    },
  };
}

export function SessionPlanPicker({
  sessionId,
  planId,
  options,
  onChoose,
}: {
  sessionId: string;
  planId: string;
  options: { id: string; name: string }[];
  onChoose: (planId: string) => void;
}) {
  if (options.length === 0) return null;
  return (
    <select
      id={`session-plan-picker-${sessionId}`}
      className="session-plan-picker"
      aria-label="Plan shown in the header"
      title="Choose which of the ticket's plans to show here"
      value={planId}
      onChange={(event) => onChoose(event.target.value)}
    >
      <option value="">No plan</option>
      {options.map((option) => (
        <option key={option.id} value={option.id}>
          {option.name}
        </option>
      ))}
    </select>
  );
}

// A plan in place of the session's own ticket, branch and PR: its name, its
// progress and a popup of its items.
export function SessionPlan({
  planId,
  plan,
  sessionId,
  named,
  onLeave,
  children,
}: {
  planId: string;
  plan: Plan | null | undefined;
  sessionId: string;
  // False when the picker beside it already shows the name.
  named: boolean;
  // Called before another session opens.
  onLeave: () => void;
  // The session's own ticket, branch and PR, shown under the items.
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLSpanElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  // Shares the header's query, refreshing it faster while the popup shows.
  usePlan(open ? planId : "");
  useEffect(() => {
    if (!open) return;
    const dismiss = (event: MouseEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    // Capture, since the terminal may keep its own clicks.
    document.addEventListener("mousedown", dismiss, true);
    return () => document.removeEventListener("mousedown", dismiss, true);
  }, [open]);
  if (!plan) return <span role="status">Loading plan…</span>;
  const queue = plan.queue ?? [];
  const popoverId = `session-plan-${sessionId}`;
  return (
    <span
      ref={root}
      className="session-plan"
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !open) return;
        event.preventDefault();
        event.stopPropagation();
        setOpen(false);
        button.current?.focus();
      }}
    >
      <a
        id={`${popoverId}-link`}
        className="session-plan-name"
        href={routePath({ view: "plans", planId })}
        title={`Open the plan ${plan.name}`}
        aria-label={named ? undefined : `Open the plan ${plan.name}`}
        onClick={followLink}
      >
        <span className="hero-map-micro size-4" aria-hidden="true" />
        {named && <strong>{plan.name}</strong>}
      </a>
      <button
        ref={button}
        id={`${popoverId}-button`}
        type="button"
        className="secondary small session-plan-button"
        aria-label={`${planProgress(queue)}. Show the plan's tickets and checkouts`}
        title="Show the plan's tickets and checkouts"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? popoverId : undefined}
        onClick={() => setOpen(!open)}
      >
        {planProgress(queue)}
        <span className="hero-chevron-down size-3" aria-hidden="true" />
      </button>
      {open && (
        <div
          id={popoverId}
          className="session-plan-popover"
          role="dialog"
          aria-label={`Items in ${plan.name}`}
          tabIndex={-1}
        >
          {queue.length === 0 ? (
            <p className="muted">No tickets selected for this plan.</p>
          ) : (
            <table id={`${popoverId}-items`}>
              <thead>
                <tr>
                  <th scope="col">Ticket</th>
                  <th scope="col">Checkout</th>
                  <th scope="col">Status</th>
                  <th scope="col">Session</th>
                </tr>
              </thead>
              <tbody>
                {queue.map((row) => (
                  <PlanItem
                    key={row.id}
                    row={row}
                    planId={planId}
                    sessionId={sessionId}
                    onLeave={onLeave}
                  />
                ))}
              </tbody>
            </table>
          )}
          <div className="session-plan-own">
            <span className="muted">This session</span>
            {children}
          </div>
        </div>
      )}
    </span>
  );
}

function PlanItem({
  row,
  planId,
  sessionId,
  onLeave,
}: {
  row: Row;
  planId: string;
  sessionId: string;
  onLeave: () => void;
}) {
  const status = row.workItem?.status;
  return (
    <tr id={`session-plan-row-${row.id}`}>
      <td>
        {row.identifier ? (
          <TicketLink
            ticket={{
              identifier: row.identifier,
              title: row.title,
              url: row.url,
            }}
          />
        ) : (
          <span className="muted">Untracked ticket</span>
        )}
      </td>
      <td>
        <PlanCheckout
          entry={row}
          // A reserved checkout is the usual case, so only others are noted.
          note={row.state !== "done" && row.checkoutStatus !== "reserved"}
        />
      </td>
      <td>
        {status && (
          <span className="session-plan-status">
            {statusLabels[status] ?? status}
          </span>
        )}
        <PlanState row={row} planId={planId} />
      </td>
      <td>
        <PlanItemSession row={row} sessionId={sessionId} onLeave={onLeave} />
      </td>
    </tr>
  );
}

// Opens the newest session in the item's checkout, unless the checkout is
// doing other work.
function PlanItemSession({
  row: { checkout, checkoutStatus },
  sessionId,
  onLeave,
}: {
  row: Row;
  sessionId: string;
  onLeave: () => void;
}) {
  const snapshot = useSessionSnapshot().data;
  const harnesses = useHarnesses().data;
  const openSession = useOpenSession();
  const sessions =
    checkout && ["reserved", "planned"].includes(checkoutStatus ?? "")
      ? checkoutSessions(snapshot, checkout.id, sessionId)
      : [];
  const newest = sessions[0];
  if (!checkout || !newest) return <span className="muted">None open</span>;
  const { kind, session } = newest;
  const name =
    newest.kind === "agent"
      ? newest.session.name || agentSessionName(newest.session, harnesses)
      : newest.session.name;
  const ticket = newest.kind === "agent" ? newest.session.ticket : null;
  return (
    <span className="session-plan-session">
      <a
        href={sessionPath({ kind, sessionId: session.session_id })}
        title={`Open ${name} in ${checkoutName(checkout)}`}
        onClick={(event) => {
          if (!openSession || modifiedClick(event)) return;
          event.preventDefault();
          onLeave();
          openSession.open({
            kind,
            sessionId: session.session_id,
            checkoutId: checkout.id,
            checkoutName: checkoutName(checkout),
            path: checkout.path,
            name,
            ticket: ticket ?? undefined,
            visitedAt: Date.now(),
          });
        }}
      >
        {name}
      </a>
      {sessions.length > 1 && (
        <span
          className="muted"
          title={`${sessions.length} open sessions in this checkout`}
        >
          +{sessions.length - 1}
        </span>
      )}
    </span>
  );
}
