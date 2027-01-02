import {
  repoHandoff,
  type PlanMotionRow,
  type RepoHandoffHistory,
} from "./workflow_motion";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { headers, reservationTicket, rpc, unwrap, type Dashboard } from "./api";
import {
  CheckoutPath,
  checkoutName,
  checkoutRowLink,
  isScanRoot,
} from "./checkout_path";
import {
  TicketPicker,
  PickerTicketLink,
  trackPickerTicket,
  useTicketPicker,
  type TicketPickerNode,
} from "./ticket_picker";
import { TableRange } from "./table_window";
import { TicketLink } from "./ticket_link";
import { AddTicketIcon } from "./link_icons";
import { CyclePicker, useLinearCycleIds } from "./plan_cycles";
import { IconButton } from "./icon_button";
import { PlanClaim, PlanEvidence } from "./plan_coordination";
import {
  DeployedToSelect,
  PrerequisitesEditor,
  QueuePrerequisites,
  type Prerequisite,
  type Suggestion,
} from "./plan_prerequisites";
import {
  followLink,
  guardNavigation,
  navigate,
  parseSessionPath,
  routePath,
  ticketRowPath,
  type PlansTab,
} from "./routes";
import { WorkItemStatusSelect } from "./work_item_status";

type Ticket = {
  id: string;
  identifier: string;
  title: string;
  url: string | null;
};
type Repository = { id: string; name: string };
type CheckoutStatus =
  "reserved" | "planned" | "in_use" | "unavailable" | "other_repository";
// One plan item: a ticket's change in one repository, made in one checkout.
type Entry = {
  id: string;
  ticketId: string;
  // Null while a new item's repository is still to be chosen.
  repositoryId: string | null;
  repository: string | null;
  // The planned checkout. `checkout` is the one to show: the work item's
  // reserved checkout replaces the planned one.
  checkoutId: string | null;
  checkout: {
    id: string;
    path: string;
    title: string | null;
    // Null for a folder without Git, which any repository can use.
    repositoryId: string | null;
  } | null;
  checkoutStatus: CheckoutStatus | null;
  // Other items in the plan.
  prerequisites: Prerequisite[];
  prerequisitesChecked: boolean;
  // Suggested prerequisites that aren't, by item id.
  dismissed: string[];
  suggestions: Suggestion[];
  identifier: string | null;
  title: string | null;
  url: string | null;
};

// Under it, the list and each plan.
export const plansKey = ["plans"] as const;
const planKey = (id: string) => ["plans", id] as const;
const MAX_ENTRIES = 100;

const REASONS: Record<string, string> = {
  ticket_missing: "Ticket no longer tracked",
  ticket_archived: "Ticket archived",
  prerequisites_unmet: "Prerequisites not cleared",
  choose_checkout: "Choose a checkout",
  reserve_checkout: "Reserve its checkout",
  checkout_in_use: "Checkout reserved for other work",
  production_unverified: "Merged; production deployment not confirmed",
  work_item_ready: "Next step available",
  human_approval: "Waiting for human approval",
  review_pending: "Reviews pending",
  qa_pending: "QA pending",
  work_item_in_progress: "Waiting on existing work",
  approved: "Tested and approved",
  work_done: "Work item is Done",
  in_production: "In production",
};
const readable = (value: string) => value.replaceAll("_", " ");
const itemLabel = (entry: Entry) =>
  `${entry.identifier ?? "Untracked ticket"} · ${entry.repository ?? (entry.repositoryId ? "Removed repository" : "No repository yet")}`;
const label = (entries: Entry[], id: string) => {
  const entry = entries.find((other) => other.id === id);
  return entry ? itemLabel(entry) : "Removed item";
};

function useRepositories() {
  return useQuery({
    queryKey: ["plan-repositories"],
    queryFn: async () =>
      (
        (await unwrap(
          rpc.listRepositories({ headers: headers(), fields: ["id", "name"] }),
        )) as Repository[]
      ).sort((a, b) => a.name.localeCompare(b.name)),
    staleTime: 60_000,
  });
}

// An empty id reads nothing.
export function usePlan(id: string, refetchInterval = 15_000) {
  return useQuery({
    queryKey: planKey(id),
    queryFn: () =>
      unwrap(
        rpc.getPlan({
          headers: headers(),
          getBy: { id },
          fields: [
            "id",
            "name",
            "active",
            "cycles",
            "version",
            {
              queue: [
                "id",
                "ticketId",
                "repositoryId",
                "repository",
                "checkoutId",
                "checkoutStatus",
                "prerequisitesChecked",
                "dismissed",
                { prerequisites: ["itemId", "clearsOn", "met", "cleared"] },
                { suggestions: ["itemId", "source"] },
                { claim: ["holder", "expiresAt"] },
                {
                  evidence: [
                    "commit",
                    "environment",
                    "result",
                    "summary",
                    "links",
                    "recordedBy",
                    "recordedAt",
                    "current",
                  ],
                },
                "state",
                "reason",
                "identifier",
                "title",
                "url",
                { checkout: ["id", "path", "title", "repositoryId"] },
                {
                  workItem: [
                    "id",
                    "branch",
                    "status",
                    "nextStep",
                    "deployedTo",
                    "checkoutId",
                  ],
                },
              ],
            },
            { unplanned: ["id", "identifier", "title", "url"] },
          ],
        }),
      ),
    enabled: Boolean(id),
    refetchInterval,
  });
}

// The active plans with an item for one of a work item's tickets, by name. An
// empty id reads nothing.
export function useWorkItemPlans(workItemId: string) {
  return useQuery({
    queryKey: [...plansKey, "work-item", workItemId],
    queryFn: async () =>
      (await unwrap(
        rpc.listPlans({
          headers: headers(),
          fields: ["id", "name"],
          input: { workItemId, active: true, sort: ["name"] },
          page: false,
        }),
      )) as { id: string; name: string }[],
    enabled: Boolean(workItemId),
    refetchInterval: 60_000,
  });
}

type StateRow = {
  state: string;
  reason: string;
  identifier: string | null;
  workItem: { nextStep: string | null; checkoutId: string | null } | null;
};

// Where to do what a ready item needs next.
function stateLink(row: StateRow, planId: string) {
  switch (row.reason) {
    case "choose_checkout":
      return {
        href: routePath({ view: "plans", tab: "edit", planId }),
        title: "Choose it on the plan's Tickets tab",
      };
    case "reserve_checkout":
      return row.identifier
        ? {
            href: ticketRowPath(row.identifier),
            title: "Open the ticket's row, where you reserve a checkout",
          }
        : null;
    case "work_item_ready":
      return row.workItem?.nextStep && row.workItem.checkoutId
        ? {
            href: routePath({
              view: "work",
              checkoutId: row.workItem.checkoutId,
            }),
            title: "Open in the Workspace table",
          }
        : null;
    default:
      return null;
  }
}

export function PlanState({ row, planId }: { row: StateRow; planId: string }) {
  const stateLabel =
    row.state === "ready" ? "Ready" : row.state === "done" ? "Done" : "Waiting";
  const text = `${stateLabel}: ${REASONS[row.reason] ?? readable(row.reason)}`;
  const link = stateLink(row, planId);
  const className = `plan-state plan-state-${row.state}`;
  return link ? (
    <a
      className={className}
      href={link.href}
      onClick={followLink}
      title={link.title}
    >
      {text}
    </a>
  ) : (
    <span className={className}>{text}</span>
  );
}

function TicketName({
  ticket: { identifier, title, url },
}: {
  ticket: Pick<Entry, "identifier" | "title" | "url">;
}) {
  return identifier ? (
    <span className="plan-ticket-name">
      <TicketLink ticket={{ identifier, title, url }} />: {title}
    </span>
  ) : (
    <span className="plan-ticket-name muted">Untracked ticket</span>
  );
}

function RepositoryName({ name }: { name: string | null }) {
  return name ? (
    <strong className="plan-repository">{name}</strong>
  ) : (
    <span className="plan-repository muted">Removed repository</span>
  );
}

const CHECKOUT_NOTES: Record<CheckoutStatus, string> = {
  reserved: "Reserved",
  planned: "Planned, not reserved",
  in_use: "Reserved for other work",
  unavailable: "No longer available",
  other_repository: "Now belongs to another repository",
};

// The item's checkout, linked to its Checkouts row, and how it stands.
export function PlanCheckout({
  entry,
  note,
}: {
  entry: Pick<Entry, "checkout" | "checkoutStatus">;
  note: boolean;
}) {
  const { checkout, checkoutStatus } = entry;
  if (!checkout || !checkoutStatus)
    return <span className="muted">None chosen</span>;
  return (
    <>
      <CheckoutPath
        path={checkout.path}
        title={checkout.title}
        link={
          checkoutStatus === "unavailable"
            ? undefined
            : checkoutRowLink(checkout.id, checkoutName(checkout))
        }
      />
      {note && (
        <span className="muted">
          {CHECKOUT_NOTES[checkoutStatus]}
          {!checkout.repositoryId && " · No Git yet"}
        </span>
      )}
    </>
  );
}

// The checkouts an item can use: its repository's own, then folders without
// Git, which any repository can use.
function CheckoutSelect({
  entry,
  dashboard,
  disabled,
  onChange,
}: {
  entry: Entry;
  dashboard: Dashboard;
  disabled: boolean;
  onChange: (checkoutId: string | null) => void;
}) {
  const usable = dashboard.checkouts
    .filter(
      (c) =>
        !isScanRoot(c) &&
        (!c.repositoryId || c.repositoryId === entry.repositoryId),
    )
    .map((c) => ({ ...c, name: checkoutName(c) }))
    .sort((a, b) =>
      a.name.localeCompare(b.name, undefined, {
        sensitivity: "base",
        numeric: true,
      }),
    );
  const options = (checkouts: typeof usable) =>
    checkouts.map((c) => {
      const reservedBy = reservationTicket(dashboard, c.id);
      const sameName = usable.some(
        (other) => other.id !== c.id && other.name === c.name,
      );
      return (
        <option
          key={c.id}
          value={c.id}
          title={c.path}
          disabled={!c.available && c.id !== entry.checkoutId}
        >
          {c.name}
          {sameName && ` (${c.path})`}
          {reservedBy
            ? ` · Reserved for ${reservedBy}`
            : !c.available
              ? " · Unavailable"
              : ""}
        </option>
      );
    });
  const own = usable.filter((c) => c.repositoryId);
  const withoutGit = usable.filter((c) => !c.repositoryId);
  // One the plan already had, removed or taken over by another repository.
  const stale =
    entry.checkoutId && !usable.some((c) => c.id === entry.checkoutId);
  return (
    <select
      className="plan-entry-checkout"
      value={entry.checkoutId ?? ""}
      disabled={disabled || !entry.repositoryId}
      onChange={(event) => onChange(event.target.value || null)}
    >
      <option value="">
        {entry.repositoryId ? "Choose later" : "Choose a repository first"}
      </option>
      {stale && (
        <option value={entry.checkoutId!}>
          {entry.checkout ? checkoutName(entry.checkout) : "Removed checkout"}
          {entry.checkoutStatus && ` · ${CHECKOUT_NOTES[entry.checkoutStatus]}`}
        </option>
      )}
      {own.length > 0 && (
        <optgroup label={entry.repository ?? "Repository"}>
          {options(own)}
        </optgroup>
      )}
      {withoutGit.length > 0 && (
        <optgroup label="No Git yet (any repository)">
          {options(withoutGit)}
        </optgroup>
      )}
    </select>
  );
}

// A form in a modal dialog. Closing it drops what was entered.
export function PlanDialog({
  id,
  title,
  submitLabel,
  busyLabel,
  busy,
  ready,
  error,
  danger,
  onSubmit,
  onClose,
  children,
}: {
  id: string;
  title: string;
  submitLabel: string;
  busyLabel: string;
  busy: boolean;
  ready: boolean;
  error?: Error | null;
  danger?: boolean;
  onSubmit: () => void;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      id={id}
      aria-labelledby={`${id}-title`}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
    >
      <form
        id={`${id}-form`}
        onSubmit={(event) => {
          event.preventDefault();
          if (ready && !busy) onSubmit();
        }}
      >
        <h2 id={`${id}-title`}>{title}</h2>
        {children}
        {error && (
          <p role="alert" className="error">
            {error.message}
          </p>
        )}
        <div className="dialog-footer">
          <button
            id={`${id}-cancel`}
            type="button"
            className="secondary"
            disabled={busy}
            onClick={onClose}
          >
            Cancel
          </button>
          <button
            id={`${id}-submit`}
            type="submit"
            className={danger ? "danger" : undefined}
            aria-busy={busy}
            disabled={busy || !ready}
          >
            {busy ? busyLabel : submitLabel}
          </button>
        </div>
      </form>
    </dialog>
  );
}

export function NewPlanDialog({
  onCreated,
  onClose,
}: {
  onCreated: (id: string) => void;
  onClose: () => void;
}) {
  const cache = useQueryClient();
  const [name, setName] = useState("");
  const [cycles, setCycles] = useState<string[]>([]);
  const create = useMutation({
    mutationFn: async () => {
      const plan = await unwrap(
        rpc.createPlan({
          headers: headers(),
          input: { name, cycles },
          fields: ["id"],
        }),
      );
      await cache.invalidateQueries({ queryKey: plansKey });
      return plan;
    },
    onSuccess: (plan) => {
      onClose();
      onCreated(plan.id);
    },
  });
  return (
    <PlanDialog
      id="new-plan"
      title="New plan"
      submitLabel="Create plan"
      busyLabel="Creating…"
      busy={create.isPending}
      ready={name.trim() !== ""}
      error={create.error}
      onSubmit={() => create.mutate()}
      onClose={onClose}
    >
      <label>
        Name
        <input
          id="new-plan-name"
          autoFocus
          required
          autoComplete="off"
          maxLength={100}
          placeholder="For example, a release or sprint"
          value={name}
          disabled={create.isPending}
          onChange={(event) => setName(event.target.value)}
        />
      </label>
      <CyclePicker
        id="new-plan-cycles"
        value={cycles}
        onChange={setCycles}
        disabled={create.isPending}
      />
    </PlanDialog>
  );
}

// The plan's name, edited in place: Enter or leaving it saves, Esc puts the
// saved name back, and so does leaving it empty.
function PlanName({ id, name }: { id: string; name: string }) {
  const cache = useQueryClient();
  // Null unless there's an edit that isn't saved.
  const [draft, setDraft] = useState<string | null>(null);
  const rename = useMutation({
    mutationFn: async (next: string) => {
      await unwrap(
        rpc.renamePlan({
          headers: headers(),
          identity: id,
          input: { name: next },
        }),
      );
      await cache.invalidateQueries({ queryKey: plansKey });
    },
    onSuccess: () => setDraft(null),
  });
  const finish = () => {
    if (draft === null || rename.isPending) return;
    const next = draft.trim();
    if (next === "" || next === name) {
      rename.reset();
      setDraft(null);
    } else rename.mutate(next);
  };
  return (
    <>
      <h2>
        <input
          id="plan-name"
          className="document-title"
          type="text"
          aria-label="Plan name"
          autoComplete="off"
          maxLength={100}
          value={draft ?? name}
          readOnly={rename.isPending}
          aria-busy={rename.isPending}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={finish}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing) return;
            if (event.key === "Enter") {
              event.preventDefault();
              event.currentTarget.blur();
            } else if (event.key === "Escape" && !rename.isPending) {
              event.preventDefault();
              rename.reset();
              setDraft(null);
            }
          }}
        />
      </h2>
      {rename.error && (
        <p role="alert" className="error">
          {rename.error.message}
        </p>
      )}
    </>
  );
}

function PlanActiveToggle({ id, active }: { id: string; active: boolean }) {
  const cache = useQueryClient();
  const toggle = useMutation({
    mutationFn: () =>
      unwrap(
        rpc.setPlanActive({
          headers: headers(),
          identity: id,
          input: { active: !active },
        }),
      ),
    onSuccess: () => cache.invalidateQueries({ queryKey: plansKey }),
  });
  return (
    <>
      <button
        id="plan-active-toggle"
        type="button"
        className="secondary"
        disabled={toggle.isPending}
        onClick={() => toggle.mutate()}
      >
        {active ? "Mark inactive" : "Mark active"}
      </button>
      {toggle.error && (
        <p role="alert" className="error">
          {toggle.error.message}
        </p>
      )}
    </>
  );
}

// Tells the page whether there are changes that leaving it would drop.
function useReportDirty(dirty: boolean, onDirty: (dirty: boolean) => void) {
  useEffect(() => {
    onDirty(dirty);
    return () => onDirty(false);
  }, [dirty, onDirty]);
}

// Every item is loaded, so the range is all of them.
function PlanRange({ count }: { count: number }) {
  return <TableRange table={{ start: count && 1, end: count, count }} />;
}

function PlanCyclesEditor({
  id,
  cycles,
  onDirty,
}: {
  id: string;
  cycles: string[];
  onDirty: (dirty: boolean) => void;
}) {
  const cache = useQueryClient();
  const [value, setValue] = useState(cycles);
  const save = useMutation({
    mutationFn: async () => {
      await unwrap(
        rpc.setPlanCycles({
          headers: headers(),
          identity: id,
          input: { cycles: value },
        }),
      );
      await cache.invalidateQueries({ queryKey: plansKey });
    },
  });
  const dirty = value.join("\n") !== cycles.join("\n");
  useReportDirty(dirty, onDirty);
  const busy = save.isPending;
  return (
    <form
      id="plan-cycles-form"
      className="plan-cycles-form"
      onSubmit={(event) => {
        event.preventDefault();
        if (dirty && !busy) save.mutate();
      }}
    >
      <CyclePicker
        id="plan-cycles"
        value={value}
        onChange={setValue}
        disabled={busy}
      />
      {save.error && (
        <p role="alert" className="error">
          {save.error.message}
        </p>
      )}
      <div className="plan-save-bar">
        <div className="dialog-footer">
          <button
            type="button"
            className="secondary"
            id="cancel-plan-cycles"
            disabled={busy || !dirty}
            onClick={() => {
              save.reset();
              setValue(cycles);
            }}
          >
            Cancel
          </button>
          <button
            type="submit"
            id="save-plan-cycles"
            disabled={busy || !dirty}
            aria-busy={busy}
          >
            {busy ? "Saving…" : "Save"}
          </button>
        </div>
      </div>
    </form>
  );
}

const TICKET_QUERY_ID = "plan-ticket-query";

// Stays open while tickets are added, one after another.
function AddTicketsDialog({
  busy,
  onClose,
  children,
}: {
  busy: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    document.getElementById(TICKET_QUERY_ID)?.focus();
    return () => dialog?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      id="plan-ticket-picker"
      className="plan-ticket-picker"
      aria-labelledby="plan-ticket-picker-title"
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
    >
      <h2 id="plan-ticket-picker-title">Add tickets</h2>
      {children}
    </dialog>
  );
}

function PlanTicketPicker({
  active,
  adding,
  onAddingStarted,
  entries,
  cycles,
  onAdd,
  children,
}: {
  // Whether its tab is showing. Leaving the tab closes the dialog.
  active: boolean;
  // Whether to open the dialog right away.
  adding: boolean;
  onAddingStarted: () => void;
  entries: Entry[];
  cycles: string[];
  // Without a repository, it's chosen in the item's row.
  onAdd: (ticket: Ticket, repository?: Repository) => void;
  // The plan's items, between the two buttons that open the dialog.
  children: ReactNode;
}) {
  const repositories = useRepositories();
  const full = entries.length >= MAX_ENTRIES;
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!active) setOpen(false);
  }, [active]);
  useEffect(() => {
    if (!adding || !active) return;
    if (!full) setOpen(true);
    onAddingStarted();
  }, [adding, active, full, onAddingStarted]);
  // The ticket added last.
  const [added, setAdded] = useState<string | null>(null);
  const [repositoryId, setRepositoryId] = useState("");
  const repository = repositories.data?.find((r) => r.id === repositoryId);
  const [inCycle, setInCycle] = useState(true);
  const cycleIds = useLinearCycleIds(cycles);
  const limited = inCycle && cycleIds.length > 0;
  const search = useTicketPicker({
    live: true,
    cycleIds: limited ? cycleIds : [],
    enabled: open && active,
  });
  const add = useMutation({
    mutationFn: async (node: TicketPickerNode) => {
      if (node.trackedTicketId && node.trackedArchived)
        await unwrap(
          rpc.setTicketArchived({
            headers: headers(),
            identity: node.trackedTicketId,
            input: { archived: false },
          }),
        );
      const id = await trackPickerTicket(node);
      return {
        id,
        identifier: node.identifier,
        title: node.title,
        url: node.url,
      };
    },
    onSuccess: (ticket) => {
      onAdd(ticket, repository);
      setAdded(ticket.identifier);
    },
  });
  const itemsFor = (node: TicketPickerNode) =>
    entries.filter((entry) =>
      // A just-tracked result still has its original search snapshot.
      node.trackedTicketId
        ? entry.ticketId === node.trackedTicketId
        : entry.identifier === node.identifier,
    );
  // Nothing more to add: the ticket is planned in the chosen repository or,
  // without one, has an item still without a repository or one in each.
  const planned = (node: TicketPickerNode) => {
    const ids = itemsFor(node).map((entry) => entry.repositoryId);
    return repositoryId
      ? ids.includes(repositoryId)
      : ids.includes(null) ||
          (ids.length > 0 &&
            !!repositories.data?.every((r) => ids.includes(r.id)));
  };
  const action = (node: TicketPickerNode) =>
    planned(node)
      ? "Added"
      : node.trackedArchived
        ? "Unarchive and add"
        : itemsFor(node).length > 0
          ? "+ Add another repository"
          : "Add";
  const addButton = (id: string) => (
    <div className="plan-add-tickets">
      <button
        type="button"
        id={id}
        className="secondary"
        aria-label="Add ticket"
        title="Add ticket"
        aria-haspopup="dialog"
        disabled={full}
        onClick={() => {
          search.clear();
          setAdded(null);
          add.reset();
          setOpen(true);
        }}
      >
        <AddTicketIcon />
      </button>
      {full && (
        <span className="muted">A plan holds at most {MAX_ENTRIES} items.</span>
      )}
    </div>
  );
  return (
    <>
      {addButton("open-plan-ticket-picker")}
      {children}
      {entries.length > 0 && addButton("open-plan-ticket-picker-bottom")}
      {open && active && (
        <AddTicketsDialog busy={add.isPending} onClose={() => setOpen(false)}>
          <TicketPicker
            state={search}
            id={TICKET_QUERY_ID}
            hint={null}
            emptyText="No tickets matched."
            disabled={add.isPending}
            controls={
              cycleIds.length > 0 &&
              search.systems.selected.some((s) => s.provider === "linear") && (
                <label className="plan-in-cycle">
                  <input
                    id="plan-search-in-cycle"
                    type="checkbox"
                    checked={inCycle}
                    onChange={(event) => setInCycle(event.target.checked)}
                  />
                  Linear only ·{" "}
                  {cycles.length === 1 ? cycles[0] : "the plan's cycles"}
                </label>
              )
            }
          >
            {(page) => (
              <ul
                className="plan-ticket-results"
                id={"plan-ticket-results" + page.suffix}
              >
                {page.nodes.map((node) => (
                  <li key={node.id}>
                    <span>
                      <PickerTicketLink node={node} />: {node.title}
                      {node.trackedArchived && !planned(node) && (
                        <span className="muted"> · Archived</span>
                      )}
                    </span>
                    <button
                      type="button"
                      className={
                        action(node).startsWith("+")
                          ? "small"
                          : "secondary small"
                      }
                      id={`add-plan-ticket-${node.id}${page.suffix}`}
                      aria-label={`${action(node)}: ${node.identifier}${repository ? ` in ${repository.name}` : ""}`}
                      aria-busy={
                        add.isPending &&
                        add.variables?.id === node.id &&
                        add.variables.system.id === node.system.id
                      }
                      title={action(node) === "Add" ? "Add ticket" : undefined}
                      disabled={full || add.isPending || planned(node)}
                      onClick={() => add.mutate(node)}
                    >
                      {action(node) === "Add" ? (
                        <AddTicketIcon />
                      ) : (
                        action(node)
                      )}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </TicketPicker>
          <p id="plan-ticket-added" className="muted" role="status">
            {added && `${added} added. Save the plan to keep it.`}
            {full && ` A plan holds at most ${MAX_ENTRIES} items.`}
          </p>
          {(add.error ?? repositories.error) && (
            <p role="alert" className="error">
              {(add.error ?? repositories.error)?.message}
            </p>
          )}
          <div className="dialog-footer">
            <label className="plan-repository-choice">
              Repository for added tickets
              <select
                id="plan-ticket-repository"
                value={repositoryId}
                disabled={add.isPending}
                onChange={(event) => setRepositoryId(event.target.value)}
              >
                <option value="">
                  {repositories.isPending ? "Loading…" : "Choose later"}
                </option>
                {repositories.data?.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            </label>
            <button
              id="close-plan-ticket-picker"
              type="button"
              disabled={add.isPending}
              onClick={() => setOpen(false)}
            >
              Done
            </button>
          </div>
        </AddTicketsDialog>
      )}
    </>
  );
}

function PlanEditor({
  active,
  adding,
  onAddingStarted,
  dashboard,
  planId,
  cycles,
  version,
  outdated,
  initial,
  onDirty,
  onDone,
}: {
  active: boolean;
  adding: boolean;
  onAddingStarted: () => void;
  dashboard: Dashboard;
  planId: string;
  cycles: string[];
  version: number;
  // Whether the plan has been saved elsewhere since this edit began.
  outdated: boolean;
  initial: Entry[];
  onDirty: (dirty: boolean) => void;
  onDone: () => void;
}) {
  const cache = useQueryClient();
  const repositories = useRepositories();
  const [saved] = useState(initial);
  const [entries, setEntries] = useState(saved);
  useReportDirty(entries !== saved, onDirty);
  const save = useMutation({
    mutationFn: () =>
      unwrap(
        rpc.configurePlan({
          headers: headers(),
          identity: planId,
          input: {
            version,
            entries: entries.map(
              ({
                id,
                ticketId,
                repositoryId,
                checkoutId,
                prerequisites,
                prerequisitesChecked,
                dismissed,
              }) => ({
                id,
                ticketId,
                // Save waits until every item has one.
                repositoryId: repositoryId!,
                checkoutId,
                prerequisites: prerequisites.map(({ itemId, clearsOn }) => ({
                  itemId,
                  clearsOn,
                })),
                prerequisitesChecked,
                dismissed: dismissed.filter((other) =>
                  entries.some((e) => e.id === other),
                ),
              }),
            ),
          },
        }),
      ),
    onSuccess: async () => {
      await cache.invalidateQueries({ queryKey: plansKey });
      onDone();
    },
  });
  const busy = save.isPending;
  const unassigned = entries.filter((entry) => !entry.repositoryId).length;
  // The repository the ticket's work already is in, or the only one there is,
  // unless the plan has the ticket there.
  const knownRepository = (ticketId: string) => {
    const taken = new Set(
      entries.filter((e) => e.ticketId === ticketId).map((e) => e.repositoryId),
    );
    const worked = dashboard.items
      .filter(
        (item) =>
          item.ticketId === ticketId ||
          item.additionalTickets.some((t) => t.id === ticketId),
      )
      .map((item) => item.repositoryId);
    const all = repositories.data ?? [];
    return all.find(
      (r) => !taken.has(r.id) && (worked.includes(r.id) || all.length === 1),
    );
  };
  // Another repository can't use this one's checkout, but it can use a folder
  // without Git.
  const setRepository = (entry: Entry, repository: Repository) => {
    const planned = dashboard.checkouts.find((c) => c.id === entry.checkoutId);
    const fits =
      planned &&
      (!planned.repositoryId || planned.repositoryId === repository.id);
    setEntries((current) => {
      const next = current.map((other) =>
        other.id === entry.id
          ? {
              ...other,
              repositoryId: repository.id,
              repository: repository.name,
              checkoutId: fits ? planned.id : null,
              checkout: null,
              checkoutStatus: null,
            }
          : other,
      );
      // Only an item in the same repository can build on the branch.
      const repositoryOf = new Map(next.map((e) => [e.id, e.repositoryId]));
      return next.map((other) => ({
        ...other,
        prerequisites: other.prerequisites.map((p) =>
          p.clearsOn === "branch" &&
          repositoryOf.get(p.itemId) !== other.repositoryId
            ? { ...p, clearsOn: "merged" as const }
            : p,
        ),
      }));
    });
  };
  const move = (from: number, to: number) =>
    setEntries((current) => {
      const copy = [...current];
      copy.splice(to, 0, ...copy.splice(from, 1));
      return copy;
    });
  const change = (id: string, patch: Partial<Entry>) =>
    setEntries((current) =>
      current.map((entry) =>
        entry.id === id ? { ...entry, ...patch } : entry,
      ),
    );

  return (
    <div className="plan-editor" id="plan-editor">
      <PlanTicketPicker
        active={active}
        adding={adding}
        onAddingStarted={onAddingStarted}
        entries={entries}
        cycles={cycles}
        onAdd={(ticket, chosen) => {
          const repository = chosen ?? knownRepository(ticket.id);
          setEntries((current) => [
            ...current,
            {
              id: crypto.randomUUID(),
              ticketId: ticket.id,
              repositoryId: repository?.id ?? null,
              repository: repository?.name ?? null,
              checkoutId: null,
              checkout: null,
              checkoutStatus: null,
              identifier: ticket.identifier,
              title: ticket.title,
              url: ticket.url,
              prerequisites: [],
              prerequisitesChecked: false,
              dismissed: [],
              suggestions: [],
            },
          ]);
        }}
      >
        {entries.length === 0 && (
          <p className="muted">No tickets selected for this plan.</p>
        )}
        <ol className="plan-entries">
          {entries.map((entry, index) => {
            const name = itemLabel(entry);
            const isPrerequisite = entries.some((other) =>
              other.prerequisites.some((p) => p.itemId === entry.id),
            );
            // Another item already has the ticket in these repositories.
            const taken = new Set(
              entries
                .filter(
                  (other) =>
                    other.id !== entry.id && other.ticketId === entry.ticketId,
                )
                .map((other) => other.repositoryId),
            );
            return (
              <li
                key={entry.id}
                className="plan-entry"
                id={`plan-entry-${entry.id}`}
              >
                <div className="plan-entry-head">
                  <TicketName ticket={entry} />
                  <span className="plan-entry-actions">
                    <button
                      type="button"
                      className="secondary small"
                      aria-label={`Move ${name} up`}
                      disabled={busy || index === 0}
                      onClick={() => move(index, index - 1)}
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      className="secondary small"
                      aria-label={`Move ${name} down`}
                      disabled={busy || index === entries.length - 1}
                      onClick={() => move(index, index + 1)}
                    >
                      ↓
                    </button>
                    <IconButton
                      icon="hero-trash"
                      danger
                      label={`Remove ${name}`}
                      tooltip={
                        isPrerequisite
                          ? "Remove it as a prerequisite first"
                          : "Remove from plan"
                      }
                      disabled={busy || isPrerequisite}
                      onClick={() =>
                        setEntries((current) =>
                          current.filter((e) => e.id !== entry.id),
                        )
                      }
                    />
                  </span>
                </div>
                <div
                  className="plan-entry-places"
                  role="group"
                  aria-label={`Where ${entry.identifier ?? "untracked ticket"} is changed`}
                >
                  <label>
                    Repository
                    <select
                      className="plan-entry-repository"
                      value={entry.repositoryId ?? ""}
                      disabled={busy}
                      onChange={(event) => {
                        const next = repositories.data?.find(
                          (r) => r.id === event.target.value,
                        );
                        if (next) setRepository(entry, next);
                      }}
                    >
                      {!entry.repositoryId && (
                        <option value="" disabled>
                          Choose a repository
                        </option>
                      )}
                      {entry.repositoryId &&
                        !repositories.data?.some(
                          (r) => r.id === entry.repositoryId,
                        ) && (
                          <option value={entry.repositoryId}>
                            {entry.repository ?? "Removed repository"}
                          </option>
                        )}
                      {repositories.data?.map((r) => (
                        <option
                          key={r.id}
                          value={r.id}
                          disabled={taken.has(r.id)}
                        >
                          {r.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <span className="plan-place-arrow" aria-hidden="true">
                    →
                  </span>
                  {/* Work already in a checkout stays there. */}
                  {entry.checkoutStatus === "reserved" ? (
                    <span className="plan-place">
                      Checkout
                      <PlanCheckout entry={entry} note />
                    </span>
                  ) : (
                    <label>
                      Checkout
                      <CheckoutSelect
                        entry={entry}
                        dashboard={dashboard}
                        disabled={busy}
                        onChange={(checkoutId) =>
                          change(entry.id, { checkoutId })
                        }
                      />
                    </label>
                  )}
                </div>
                <PrerequisitesEditor
                  item={entry}
                  items={entries}
                  name={itemLabel}
                  disabled={busy}
                  onChange={(patch) => change(entry.id, patch)}
                />
              </li>
            );
          })}
        </ol>
      </PlanTicketPicker>
      <p className="muted">
        Merges are read from GitHub. For beta and production, set where the work
        is deployed in the queue, or mark the prerequisite cleared there.
      </p>
      {save.error && (
        <p role="alert" className="error">
          {save.error.message}
        </p>
      )}
      <div className="plan-save-bar">
        {outdated && !busy && (
          <p id="plan-outdated" role="alert" className="error">
            This plan was saved somewhere else, so these changes can't be saved.
            Note them, choose Cancel to load the latest plan, then make them
            again.
          </p>
        )}
        <PlanRange count={entries.length} />
        <div className="dialog-footer">
          {unassigned > 0 && (
            <span className="muted plan-unassigned" role="status">
              {unassigned === 1
                ? "1 item needs a repository before you can save."
                : `${unassigned} items need a repository before you can save.`}
            </span>
          )}
          <button
            type="button"
            className="secondary"
            id="cancel-plan-edit"
            disabled={busy}
            onClick={onDone}
          >
            Cancel
          </button>
          <button
            type="button"
            id="save-plan"
            disabled={busy || outdated || unassigned > 0}
            aria-busy={busy}
            onClick={() => save.mutate()}
          >
            {busy ? "Saving…" : "Save"}
          </button>
        </div>
      </div>
    </div>
  );
}

export const PLAN_TABS: { id: PlansTab; label: string }[] = [
  { id: "queue", label: "Queue" },
  { id: "edit", label: "Tickets" },
  { id: "cycles", label: "Cycles" },
];

function PlanTabs({
  tab,
  onTab,
}: {
  tab: PlansTab;
  onTab: (tab: PlansTab) => void;
}) {
  return (
    <div
      className="terminal-view-tabs settings-tabs plan-tabs"
      role="tablist"
      aria-label="Plan"
    >
      {PLAN_TABS.map(({ id, label }, index) => (
        <button
          key={id}
          id={`plan-${id}-tab`}
          type="button"
          role="tab"
          aria-selected={tab === id}
          aria-controls={`plan-${id}-panel`}
          tabIndex={tab === id ? 0 : -1}
          onClick={() => onTab(id)}
          onKeyDown={(event) => {
            if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key))
              return;
            event.preventDefault();
            const next =
              event.key === "Home"
                ? 0
                : event.key === "End"
                  ? PLAN_TABS.length - 1
                  : (index +
                      (event.key === "ArrowRight" ? 1 : -1) +
                      PLAN_TABS.length) %
                    PLAN_TABS.length;
            onTab(PLAN_TABS[next].id);
            document.getElementById(`plan-${PLAN_TABS[next].id}-tab`)?.focus();
          }}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

// One plan: its queue, its tickets and its cycles.
export function PlanView({
  dashboard,
  tab,
  planId,
  adding,
  onAddingStarted,
  onTab,
}: {
  dashboard: Dashboard;
  tab: PlansTab;
  planId: string;
  // Opens the Tickets tab's Add tickets dialog, once.
  adding: boolean;
  onAddingStarted: () => void;
  onTab: (tab: PlansTab) => void;
}) {
  const cache = useQueryClient();
  // Bumped when an edit is saved or cancelled, so the editor starts over.
  const [draft, setDraft] = useState(0);
  const [ticketsDirty, setTicketsDirty] = useState(false);
  const [cyclesDirty, setCyclesDirty] = useState(false);
  const dirty = ticketsDirty || cyclesDirty;
  // Where to go if the user discards the changes.
  const [leavingTo, setLeavingTo] = useState<string | null>(null);
  useEffect(() => {
    if (!dirty) return;
    const planPath = routePath({ view: "plans", planId });
    const release = guardNavigation((path) => {
      // The plan's tabs keep the changes, and so does a session over the page.
      if (
        path === planPath ||
        path.startsWith(`${planPath}/`) ||
        parseSessionPath(path)
      )
        return false;
      setLeavingTo(path);
      return true;
    });
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => {
      release();
      window.removeEventListener("beforeunload", warn);
    };
  }, [dirty, planId]);
  const plan = usePlan(planId);
  const refreshPlan = () =>
    cache.invalidateQueries({ queryKey: planKey(planId) });
  const entries: Entry[] = plan.data?.queue ?? [];
  // The version being edited. Unsaved edits stay on theirs when the plan is
  // saved elsewhere, instead of starting over.
  const [heldVersion, setHeldVersion] = useState<number | null>(null);
  const latestVersion = plan.data?.version ?? null;
  useEffect(() => {
    if (!ticketsDirty) setHeldVersion(latestVersion);
  }, [ticketsDirty, latestVersion]);
  const editVersion = ticketsDirty ? heldVersion : latestVersion;
  const queue = plan.data?.queue;
  const queueList = useRef<HTMLOListElement>(null);
  const previousQueue = useRef<
    { plan: string; queue: PlanMotionRow[] } | undefined
  >(undefined);
  const recentHandoffs = useRef<RepoHandoffHistory>(new Map());
  const [handoffText, setHandoffText] = useState("");
  useEffect(() => {
    const before = previousQueue.current;
    if (!queue || !plan.data) return;
    previousQueue.current = { plan: plan.data.id, queue };
    if (before?.plan !== plan.data.id) {
      setHandoffText("");
      recentHandoffs.current.clear();
    }
    if (tab !== "queue") recentHandoffs.current.clear();
    if (
      tab !== "queue" ||
      !before ||
      before.plan !== plan.data.id ||
      !queueList.current
    )
      return;
    const handoff = repoHandoff(before.queue, queue, recentHandoffs.current);
    if (!handoff) return;
    const { from, to } = handoff;
    setHandoffText(
      `${to.identifier ?? "Ticket"}: work moved from ${from.repository} to ${to.repository}.`,
    );
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const source = document.getElementById(`plan-row-${from.id}`);
    const target = document.getElementById(`plan-row-${to.id}`);
    if (!source || !target) return;
    const list = queueList.current;
    const overlay = list.parentElement;
    if (!overlay) return;
    const container = overlay.getBoundingClientRect();
    const a = source.getBoundingClientRect();
    const b = target.getBoundingClientRect();
    if (!a.height || !b.height) return;
    const marker = document.createElement("span");
    marker.className = "minions-plan-baton";
    marker.setAttribute("aria-hidden", "true");
    overlay.append(marker);
    const translate = (rect: DOMRect) =>
      `translate(${rect.right - container.left - 22}px, ${rect.top - container.top + 18}px) rotate(-25deg)`;
    const motion = marker.animate(
      [
        { transform: translate(a), opacity: 0 },
        { opacity: 1, offset: 0.2 },
        { transform: translate(b), opacity: 1, offset: 0.8 },
        { transform: translate(b), opacity: 0 },
      ],
      { duration: 460, easing: "ease-in-out" },
    );
    const remove = () => marker.remove();
    void motion.finished.then(remove, remove);
    return () => {
      motion.cancel();
      remove();
    };
  }, [queue, plan.data?.id, tab]);
  const unplanned = plan.data?.unplanned ?? [];
  const finishEdit = () => {
    setDraft((current) => current + 1);
    setTicketsDirty(false);
    onTab("queue");
  };

  return (
    <section className="panel plans" id="plan">
      <div className="sticky-heading">
        <a
          id="all-plans"
          className="plans-back"
          href={routePath({ view: "plans" })}
          onClick={followLink}
        >
          ← All plans
        </a>
        {plan.data && (
          <div className="plans-header">
            <PlanName
              key={plan.data.id}
              id={plan.data.id}
              name={plan.data.name}
            />
            {!plan.data.active && <span className="badge">Inactive</span>}
            <PlanActiveToggle id={plan.data.id} active={plan.data.active} />
          </div>
        )}
        {plan.data && <PlanTabs tab={tab} onTab={onTab} />}
      </div>
      {plan.error && (
        <p role="alert" className="error">
          {plan.error.message}
        </p>
      )}
      {plan.isPending && <p role="status">Loading plan…</p>}
      {leavingTo !== null &&
        createPortal(
          <PlanDialog
            id="discard-plan-edit"
            title="Discard unsaved changes?"
            submitLabel="Discard changes"
            busyLabel="Discard changes"
            busy={false}
            ready
            danger
            onSubmit={() => navigate(leavingTo, { force: true })}
            onClose={() => setLeavingTo(null)}
          >
            <p>
              The changes on the{" "}
              {ticketsDirty && cyclesDirty
                ? "Tickets and Cycles tabs aren't"
                : ticketsDirty
                  ? "Tickets tab aren't"
                  : "Cycles tab aren't"}{" "}
              saved.
            </p>
          </PlanDialog>,
          // The page is hidden while a session is open over it.
          document.body,
        )}
      {plan.data && (
        <>
          <div
            id="plan-edit-panel"
            role="tabpanel"
            aria-labelledby="plan-edit-tab"
            hidden={tab !== "edit"}
          >
            <PlanEditor
              key={`${editVersion}:${draft}`}
              active={tab === "edit"}
              adding={adding}
              onAddingStarted={onAddingStarted}
              dashboard={dashboard}
              planId={plan.data.id}
              cycles={plan.data.cycles}
              version={editVersion ?? plan.data.version}
              outdated={editVersion !== latestVersion}
              initial={entries}
              onDirty={setTicketsDirty}
              onDone={finishEdit}
            />
          </div>
          <div
            id="plan-cycles-panel"
            role="tabpanel"
            aria-labelledby="plan-cycles-tab"
            hidden={tab !== "cycles"}
          >
            <PlanCyclesEditor
              key={plan.data.cycles.join("\n")}
              id={plan.data.id}
              cycles={plan.data.cycles}
              onDirty={setCyclesDirty}
            />
          </div>
          <div
            id="plan-queue-panel"
            role="tabpanel"
            aria-labelledby="plan-queue-tab"
            hidden={tab !== "queue"}
          >
            {unplanned.length > 0 && (
              <details className="plan-unplanned" id="plan-unplanned">
                <summary>
                  {unplanned.length}{" "}
                  {unplanned.length === 1 ? "ticket" : "tickets"} in{" "}
                  {plan.data.cycles.length === 1
                    ? plan.data.cycles[0]
                    : "the plan's cycles"}{" "}
                  {unplanned.length === 1 ? "isn't" : "aren't"} in this plan
                </summary>
                <ul>
                  {unplanned.map((ticket) => (
                    <li key={ticket.id}>
                      <TicketName ticket={ticket} />
                    </li>
                  ))}
                </ul>
              </details>
            )}
            <div className="minions-plan-motion">
              <ol className="plan-entries" id="plan-rows" ref={queueList}>
                {entries.length === 0 && (
                  <li className="muted">No tickets selected for this plan.</li>
                )}
                {plan.data.queue?.map((row) => (
                  <li
                    key={row.id}
                    className="plan-entry"
                    id={`plan-row-${row.id}`}
                  >
                    <div className="plan-entry-head">
                      <TicketName ticket={row} />
                      <PlanState row={row} planId={planId} />
                    </div>
                    <div className="plan-entry-places">
                      <span className="plan-place">
                        Repository
                        <RepositoryName name={row.repository} />
                      </span>
                      <span className="plan-place-arrow" aria-hidden="true">
                        →
                      </span>
                      <span className="plan-place">
                        Checkout
                        <PlanCheckout entry={row} note={row.state !== "done"} />
                      </span>
                    </div>
                    {row.claim && (
                      <PlanClaim
                        claim={row.claim}
                        name={itemLabel(row)}
                        ticketId={row.ticketId}
                        repositoryId={row.repositoryId}
                        onChanged={refreshPlan}
                      />
                    )}
                    <QueuePrerequisites
                      planId={planId}
                      itemId={row.id}
                      prerequisites={row.prerequisites}
                      checked={row.prerequisitesChecked}
                      suggestions={row.suggestions}
                      name={(id) => label(entries, id)}
                      editHref={routePath({
                        view: "plans",
                        tab: "edit",
                        planId,
                      })}
                      onEdit={followLink}
                      onChanged={refreshPlan}
                    />
                    {row.workItem && (
                      <p className="plan-work-item">
                        <WorkItemStatusSelect
                          workItemId={row.workItem.id}
                          onChanged={refreshPlan}
                        />
                        <DeployedToSelect
                          workItemId={row.workItem.id}
                          deployedTo={row.workItem.deployedTo}
                          onChanged={refreshPlan}
                        />
                        {row.workItem.branch && (
                          <code>{row.workItem.branch}</code>
                        )}
                        {row.workItem.nextStep && (
                          <span className="muted">
                            next: {readable(row.workItem.nextStep)}
                          </span>
                        )}
                      </p>
                    )}
                    {row.evidence.length > 0 && (
                      <PlanEvidence evidence={row.evidence} />
                    )}
                  </li>
                ))}
              </ol>
            </div>
            <p className="minions-plan-handoff" role="status">
              {handoffText}
            </p>
            <PlanRange count={entries.length} />
          </div>
        </>
      )}
    </section>
  );
}
