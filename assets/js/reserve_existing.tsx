import React, { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ticketSystems } from "./linear_workspace";
import { scopedTicketUrl } from "./ticket_reference";
import { statusLabels as labels } from "./work_item_status";
import { PullRequestLink } from "./pull_request_link";
import { formatDateTime } from "./dates";
import {
  TicketPicker,
  PickerTicketLink,
  useTicketPicker,
  trackPickerTicket,
  type TicketPickerNode,
} from "./ticket_picker";
import { rpc, headers, unwrap, type Dashboard, type WorkItem } from "./api";

const date = (value?: string | null) =>
  value ? formatDateTime(value) : "Not synced yet";

type ReservationWorkItem = {
  id: string;
  branch: string | null;
  status: string;
  inserted_at: string;
  pull_request: {
    number: number;
    url: string;
    title: string | null;
    state: string;
  } | null;
  unavailable_reason: string | null;
  branch_mismatch: boolean;
};

// With `primary`, the chosen ticket becomes the work item's primary ticket
// instead of an additional one.
// The ticket ID a branch is named after, such as PROJ-1234 in PROJ-1234 or user/proj-1234-fix.
function branchTicketId(branch?: string | null) {
  if (branch && scopedTicketUrl(ticketSystems(), branch)) return branch;
  return (
    branch
      ?.match(/(?:^|[^A-Za-z0-9])([A-Za-z][A-Za-z0-9]*-\d+)/)?.[1]
      ?.toUpperCase() ?? ""
  );
}

export function ReserveExisting({
  checkout,
  workItem,
  branch,
  currentTicket,
  primary = false,
  close,
  done,
}: {
  checkout?: Pick<Dashboard["checkouts"][number], "id" | "path" | "branch">;
  workItem?: Pick<WorkItem, "id" | "additionalTickets">;
  branch?: string | null;
  currentTicket?: string;
  primary?: boolean;
  close: () => void;
  // Gets the checkout's ID when this reserved one.
  done: (reservedCheckoutId?: string) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const guess = branchTicketId(branch ?? checkout?.branch);
  const initialSearch = guess && guess !== currentTicket ? guess : "";
  const picker = useTicketPicker({ initial: initialSearch });
  const [pendingIssue, setPendingIssue] = useState<TicketPickerNode | null>(
    null,
  );
  const [issueId, setIssueId] = useState("");
  const [choiceOverride, setChoiceOverride] = useState<
    ReservationWorkItem[] | null
  >(null);
  const [workItemChoice, setWorkItemChoice] = useState("");
  const [workItemMode, setWorkItemMode] = useState<"" | "existing" | "new">("");
  const selectTicket = (id: string, node: TicketPickerNode | null = null) => {
    setPendingIssue(node);
    setIssueId(id);
    setChoiceOverride(null);
    setWorkItemChoice("");
    setWorkItemMode("");
  };
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const searching = picker.searching;
  const workItemCandidates = useQuery({
    queryKey: ["reservation-work-items", checkout?.id, issueId],
    queryFn: () =>
      unwrap(
        rpc.reservationWorkItems({
          headers: headers(),
          input: { checkoutId: checkout!.id, issueId },
        }),
      ),
    enabled: !!checkout && !workItem && !!issueId,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const candidates = workItemCandidates.data?.work_items as
    ReservationWorkItem[] | undefined;
  const existingWorkItems =
    choiceOverride ?? (candidates?.length ? candidates : null);
  const checkingWorkItems =
    !!checkout && !workItem && !!issueId && workItemCandidates.isFetching;
  const workItemsFailed =
    !!checkout && !workItem && !!issueId && workItemCandidates.isError;
  useEffect(() => {
    ref.current?.showModal();
    return () => ref.current?.close();
  }, []);
  return (
    // The session view opens this outside the app shell, whose styles it needs.
    <div className="app-shell dialog-host">
      <dialog
        ref={ref}
        aria-labelledby="reserve-title"
        onCancel={(event) => {
          if (busy) event.preventDefault();
          else close();
        }}
      >
        <form
          id="reserve-existing-form"
          onSubmit={async (event) => {
            event.preventDefault();
            if (
              (!issueId && !pendingIssue) ||
              searching ||
              checkingWorkItems ||
              workItemsFailed
            )
              return;
            setBusy(true);
            setError("");
            try {
              const selectedId = pendingIssue
                ? await trackPickerTicket(pendingIssue)
                : issueId;
              if (pendingIssue) selectTicket(selectedId);
              if (workItem && primary) {
                await unwrap(
                  rpc.setPrimaryWorkItemTicket({
                    headers: headers(),
                    input: { workItemId: workItem.id, issueId: selectedId },
                  }),
                );
              } else if (workItem) {
                await unwrap(
                  rpc.addWorkItemTicket({
                    headers: headers(),
                    input: { workItemId: workItem.id, issueId: selectedId },
                  }),
                );
              } else if (checkout) {
                const result = await unwrap(
                  rpc.reserveLinearCheckout({
                    headers: headers(),
                    input: {
                      checkoutId: checkout.id,
                      issueId: selectedId,
                      workItemId:
                        workItemChoice && workItemChoice !== "new"
                          ? workItemChoice
                          : undefined,
                      createNew: workItemChoice === "new",
                    },
                  }),
                );
                if (result.requires_work_item_choice) {
                  setChoiceOverride(result.work_items as ReservationWorkItem[]);
                  setWorkItemChoice("");
                  setWorkItemMode("");
                  return;
                }
              }
              done(!workItem && checkout ? checkout.id : undefined);
              close();
            } catch (error) {
              setError(
                error instanceof Error ? error.message : "Reservation failed",
              );
            } finally {
              setBusy(false);
            }
          }}
        >
          <h2 id="reserve-title">
            {workItem && primary
              ? "Change primary ticket"
              : workItem
                ? "Add ticket to work item"
                : "Reserve checkout for ticket"}
          </h2>
          {checkout && (
            <p>
              <code>{checkout.path}</code>
            </p>
          )}
          <p>
            {workItem && primary
              ? "Choose one of this work item's other tickets, or find any ticket. The current primary ticket stays on the work item as an additional ticket. The branch, PR, and reservation are unchanged."
              : workItem
                ? "Additional tickets share this work item's branch, PR, and workflow. The ticket continues to name the branch."
                : "Choose a ticket to reserve this checkout. If the ticket has unreserved work items for this repository, use an existing one or add a new one."}
          </p>
          {workItem && primary && workItem.additionalTickets.length > 0 && (
            <fieldset className="stack-tight" disabled={busy}>
              <legend>This work item's other tickets</legend>
              {workItem.additionalTickets.map((ticket) => (
                <label key={ticket.id} htmlFor={`primary-ticket-${ticket.id}`}>
                  <input
                    id={`primary-ticket-${ticket.id}`}
                    type="radio"
                    name="primary-ticket"
                    checked={issueId === (ticket.linearId ?? ticket.id)}
                    onChange={() => {
                      picker.clear();
                      selectTicket(ticket.linearId ?? ticket.id);
                    }}
                  />{" "}
                  {ticket.identifier} · {ticket.title}
                </label>
              ))}
            </fieldset>
          )}
          <TicketPicker
            state={picker}
            id="reserve-ticket-search"
            disabled={busy}
            onChange={() => selectTicket("")}
          >
            {(page) =>
              page.nodes.length > 0 && (
                <fieldset
                  className="reserve-ticket-results"
                  id={"reserve-ticket-results" + page.suffix}
                  disabled={busy}
                >
                  <legend>
                    {page.tracked ? "Tracked tickets" : "Live results"}
                  </legend>
                  <div className="reserve-ticket-list">
                    {page.nodes.map((ticket) => (
                      <label key={ticket.id} className="reserve-ticket-option">
                        <input
                          type="radio"
                          name="reserve-ticket"
                          value={ticket.id}
                          required
                          checked={
                            pendingIssue
                              ? pendingIssue.system.id === ticket.system.id &&
                                pendingIssue.id === ticket.id
                              : issueId ===
                                (ticket.system.provider === "linear"
                                  ? ticket.id
                                  : ticket.trackedTicketId)
                          }
                          disabled={
                            !primary &&
                            workItem?.additionalTickets.some(
                              (t) => t.id === ticket.trackedTicketId,
                            )
                          }
                          onChange={() => {
                            if (ticket.system.provider === "linear")
                              selectTicket(ticket.id);
                            else if (ticket.trackedTicketId)
                              selectTicket(ticket.trackedTicketId);
                            else selectTicket("", ticket);
                          }}
                        />
                        <span>
                          <PickerTicketLink node={ticket} /> · {ticket.title}
                        </span>
                      </label>
                    ))}
                  </div>
                </fieldset>
              )
            }
          </TicketPicker>
          {checkingWorkItems && (
            <p role="status">Finding available workspaces…</p>
          )}
          {workItemsFailed && (
            <p role="alert">
              {workItemCandidates.error?.message}{" "}
              <button
                type="button"
                onClick={() => void workItemCandidates.refetch()}
              >
                Retry workspace lookup
              </button>
            </p>
          )}
          {existingWorkItems && (
            <fieldset className="reservation-work-item-choices" disabled={busy}>
              <label
                className="reservation-work-item-option"
                htmlFor="reserve-existing-work-item"
              >
                <input
                  id="reserve-existing-work-item"
                  type="radio"
                  name="work-item-mode"
                  value="existing"
                  checked={workItemMode === "existing"}
                  disabled={existingWorkItems.every(
                    (item) => !!item.unavailable_reason,
                  )}
                  onChange={() => {
                    setWorkItemMode("existing");
                    setWorkItemChoice("");
                  }}
                />
                <span>Use an existing work item</span>
              </label>
              {workItemMode === "existing" && (
                <p>
                  These work items are unreserved. Choose one to keep its
                  branch, pull request, status, and history. Terminal sessions
                  stay with their original checkout.
                </p>
              )}
              {workItemMode === "existing" &&
                existingWorkItems.map((item) => (
                  <div
                    className="reservation-work-item-option reservation-work-item-nested"
                    key={item.id}
                  >
                    <label htmlFor={`reuse-work-item-${item.id}`}>
                      <input
                        id={`reuse-work-item-${item.id}`}
                        type="radio"
                        name="work-item-choice"
                        value={item.id}
                        checked={workItemChoice === item.id}
                        disabled={!!item.unavailable_reason}
                        onChange={() => setWorkItemChoice(item.id)}
                      />
                      <span>
                        <strong>{item.branch || "No recorded branch"}</strong> ·{" "}
                        {labels[item.status] || item.status}
                      </span>
                      {workItemChoice === item.id && (
                        <span className="work-item-selected">Selected</span>
                      )}
                    </label>
                    <div className="reservation-work-item-meta">
                      {item.pull_request ? (
                        <PullRequestLink
                          href={item.pull_request.url}
                          title={item.pull_request.title}
                        >
                          PR #{item.pull_request.number} ·{" "}
                          {item.pull_request.state}
                        </PullRequestLink>
                      ) : (
                        <span className="muted">No pull request</span>
                      )}
                      <small>Created {date(item.inserted_at)}</small>
                    </div>
                    {item.unavailable_reason && (
                      <p>{item.unavailable_reason}</p>
                    )}
                    {item.branch_mismatch && (
                      <p className="muted">
                        This checkout is on{" "}
                        {checkout?.branch || "a detached HEAD"}. The work item's
                        branch stays unchanged; no Git files or branches are
                        changed by reserving.
                      </p>
                    )}
                  </div>
                ))}
              <label
                className="reservation-work-item-option"
                htmlFor="reserve-new-work-item"
              >
                <input
                  id="reserve-new-work-item"
                  type="radio"
                  name="work-item-mode"
                  value="new"
                  checked={workItemMode === "new"}
                  onChange={() => {
                    setWorkItemMode("new");
                    setWorkItemChoice("new");
                  }}
                />
                <span>Add a work item</span>
              </label>
            </fieldset>
          )}
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
          <div className="dialog-footer">
            <button
              type="button"
              className="secondary"
              aria-busy={busy}
              disabled={busy}
              onClick={close}
            >
              Cancel
            </button>
            <button
              id="confirm-checkout-reservation"
              aria-busy={busy}
              disabled={
                busy ||
                (!issueId && !pendingIssue) ||
                searching ||
                checkingWorkItems ||
                workItemsFailed ||
                (existingWorkItems !== null && !workItemChoice)
              }
            >
              {busy
                ? "Saving…"
                : workItem && primary
                  ? "Make primary"
                  : workItem
                    ? "+ Add ticket"
                    : workItemChoice === "new"
                      ? "+ Add work item and reserve"
                      : existingWorkItems
                        ? "Use work item and reserve"
                        : "Reserve"}
            </button>
          </div>
        </form>
      </dialog>
    </div>
  );
}
