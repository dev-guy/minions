import { ticketJumpLabel, webUrl } from "./ticket_reference";
import {
  repoHandoff,
  type PlanMotionRow,
  type RepoHandoffHistory,
} from "./workflow_motion";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { headers, reservationTicket, rpc, unwrap, type Dashboard } from "./api";
import { CheckoutPath, checkoutName, checkoutRowLink } from "./checkout_path";
import {
  TicketPicker,
  PickerTicketLink,
  trackPickerTicket,
  useTicketPicker,
  type TicketPickerNode,
} from "./ticket_picker";
import { followLink, routePath, ticketRowPath, type PlansTab } from "./routes";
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
  // Ids of other items in the plan.
  dependsOn: string[];
  identifier: string | null;
  title: string | null;
  url: string | null;
};

const plansKey = ["plans"] as const;
const planKey = (id: string) => ["plans", id] as const;
const MAX_ENTRIES = 100;

const REASONS: Record<string, string> = {
  ticket_missing: "Ticket no longer tracked",
  ticket_archived: "Ticket archived",
  dependency_unverified: "Waiting for prerequisite production confirmation",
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

function usePlans() {
  return useQuery({
    queryKey: plansKey,
    queryFn: () =>
      unwrap(
        rpc.listPlans({ headers: headers(), fields: ["id", "name", "active"] }),
      ),
  });
}

function usePlan(id: string) {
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
                "dependsOn",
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
    refetchInterval: 15_000,
  });
}

// "CORE · Cycle 42": each team numbers its own cycles, so a plan names a
// cycle with its team. A name without a team matches every team's cycle.
const SEPARATOR = " · ";
const MAX_CYCLES = 20;

// Every Linear cycle, labelled "TEAM · name".
function useLinearCycles() {
  return useQuery({
    queryKey: ["linear-cycles"],
    queryFn: async () =>
      (
        (await unwrap(
          rpc.linearSearchOptions({
            headers: headers(),
            input: { kind: "cycle", teamPrefixes: [] },
          }),
        )) as { options: { id: string; label: string }[] }
      ).options,
    staleTime: 300_000,
    retry: false,
  });
}

// Linear's cycles plus those of tracked tickets, so cycles still show when
// Linear can't be reached.
function useCycleOptions() {
  const linear = useLinearCycles();
  const tracked = useQuery({
    queryKey: ["ticketTeamCycleOptions"],
    queryFn: async () =>
      (
        await unwrap(
          rpc.ticketTeamCycleOptions({
            headers: headers(),
            fields: ["teamKey", "cycle"],
          }),
        )
      ).flatMap(({ teamKey, cycle }) =>
        cycle ? [teamKey ? `${teamKey}${SEPARATOR}${cycle}` : cycle] : [],
      ),
    staleTime: 60_000,
  });
  return [
    ...new Set([
      ...(linear.data ?? []).map((option) => option.label),
      ...(tracked.data ?? []),
    ]),
  ].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
}

function CyclesInput({
  id,
  value,
  onChange,
  disabled,
}: {
  id: string;
  value: string[];
  onChange: (value: string[]) => void;
  disabled?: boolean;
}) {
  const options = useCycleOptions();
  const [draft, setDraft] = useState("");
  const cycle = draft.trim();
  const full = value.length >= MAX_CYCLES;
  const add = () => {
    if (!cycle || full) return;
    if (!value.includes(cycle)) onChange([...value, cycle]);
    setDraft("");
  };
  return (
    <div className="plan-cycles" id={id}>
      {value.length > 0 && (
        <ul className="plan-cycle-list" aria-label="Linear cycles">
          {value.map((item) => (
            <li key={item} className="plan-cycle">
              {item}
              <button
                type="button"
                className="plan-cycle-remove"
                aria-label={`Remove ${item}`}
                disabled={disabled}
                onClick={() =>
                  onChange(value.filter((other) => other !== item))
                }
              >
                <span aria-hidden="true">×</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <input
        id={`${id}-input`}
        list={`${id}-options`}
        aria-label="Add a Linear cycle"
        placeholder={full ? "Cycle limit reached" : "Team · Cycle (optional)"}
        autoComplete="off"
        maxLength={100}
        value={draft}
        disabled={disabled || full}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== "Enter") return;
          event.preventDefault();
          add();
        }}
      />
      <datalist id={`${id}-options`}>
        {options
          .filter((option) => !value.includes(option))
          .map((option) => (
            <option key={option} value={option} />
          ))}
      </datalist>
      <button
        type="button"
        id={`${id}-add`}
        className="secondary small"
        disabled={disabled || full || !cycle}
        onClick={add}
      >
        Add
      </button>
    </div>
  );
}

// Opens the ticket at its source in a new tab.
function TicketJump({ url }: { url: string | null }) {
  return url && webUrl(url) ? (
    <a
      className="external-link external-jump-link"
      href={url}
      target="_blank"
      rel="noreferrer"
      aria-label={ticketJumpLabel(url)}
      data-tooltip={ticketJumpLabel(url)}
    >
      <span aria-hidden="true">↗</span>
    </a>
  ) : null;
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

function PlanState({ row, planId }: { row: StateRow; planId: string }) {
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

function TicketName({ entry }: { entry: Entry }) {
  return entry.identifier ? (
    <span className="plan-ticket-name">
      <a href={ticketRowPath(entry.identifier)} onClick={followLink}>
        {entry.identifier}
      </a>
      <TicketJump url={entry.url} />: {entry.title}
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
function PlanCheckout({ entry, note }: { entry: Entry; note: boolean }) {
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
    .filter((c) => !c.repositoryId || c.repositoryId === entry.repositoryId)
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

function NewPlanForm({
  onCreated,
  disabled,
}: {
  onCreated: (id: string) => void;
  disabled: boolean;
}) {
  const cache = useQueryClient();
  const [name, setName] = useState("");
  const [cycles, setCycles] = useState<string[]>([]);
  const create = useMutation({
    mutationFn: () =>
      unwrap(
        rpc.createPlan({
          headers: headers(),
          input: { name, cycles },
          fields: ["id"],
        }),
      ),
    onSuccess: async (plan) => {
      setName("");
      setCycles([]);
      // The list must hold the plan before the path names it.
      await cache.invalidateQueries({ queryKey: plansKey, exact: true });
      onCreated(plan.id);
    },
  });
  return (
    <form
      id="new-plan-form"
      className="plans-form"
      onSubmit={(event) => {
        event.preventDefault();
        if (!disabled && name.trim()) create.mutate();
      }}
    >
      <input
        id="new-plan-name"
        aria-label="New plan name"
        placeholder="New plan name"
        required
        pattern=".*\S.*"
        title="Enter a name for the plan."
        autoComplete="off"
        maxLength={100}
        value={name}
        disabled={disabled}
        onChange={(event) => setName(event.target.value)}
      />
      <CyclesInput
        id="new-plan-cycles"
        value={cycles}
        onChange={setCycles}
        disabled={disabled}
      />
      <button
        id="create-plan"
        className="secondary"
        disabled={disabled || create.isPending}
      >
        Add
      </button>
      {create.error && (
        <p role="alert" className="error">
          {create.error.message}
        </p>
      )}
    </form>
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
    onSuccess: () =>
      Promise.all([
        cache.invalidateQueries({ queryKey: plansKey, exact: true }),
        cache.invalidateQueries({ queryKey: planKey(id) }),
      ]),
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

function PlanCyclesForm({ id, cycles }: { id: string; cycles: string[] }) {
  const cache = useQueryClient();
  const [value, setValue] = useState(cycles);
  const save = useMutation({
    mutationFn: () =>
      unwrap(
        rpc.setPlanCycles({
          headers: headers(),
          identity: id,
          input: { cycles: value },
        }),
      ),
    onSuccess: () => cache.invalidateQueries({ queryKey: planKey(id) }),
  });
  const changed = value.join("\n") !== cycles.join("\n");
  return (
    <form
      id="plan-cycles-form"
      className="plans-form"
      onSubmit={(event) => {
        event.preventDefault();
        if (changed) save.mutate();
      }}
    >
      <CyclesInput
        id="plan-cycles"
        value={value}
        onChange={setValue}
        disabled={save.isPending}
      />
      <button
        id="save-plan-cycles"
        className="secondary"
        disabled={!changed || save.isPending}
      >
        Save
      </button>
      {save.error && (
        <p role="alert" className="error">
          {save.error.message}
        </p>
      )}
    </form>
  );
}

const matchesCycle = (label: string, cycle: string) =>
  label === cycle ||
  (!cycle.includes(SEPARATOR) && label.endsWith(`${SEPARATOR}${cycle}`));

// Linear cycle IDs for the plan's cycles.
function useLinearCycleIds(cycles: string[]) {
  const linear = useLinearCycles();
  return (linear.data ?? [])
    .filter((option) =>
      cycles.some((cycle) => matchesCycle(option.label, cycle)),
    )
    .map((option) => option.id);
}

function PlanTicketPicker({
  entries,
  cycles,
  onAdd,
}: {
  entries: Entry[];
  cycles: string[];
  // Without a repository, it's chosen in the item's row.
  onAdd: (ticket: Ticket, repository?: Repository) => void;
}) {
  const repositories = useRepositories();
  const [repositoryId, setRepositoryId] = useState("");
  const repository = repositories.data?.find((r) => r.id === repositoryId);
  const [inCycle, setInCycle] = useState(true);
  const cycleIds = useLinearCycleIds(cycles);
  const limited = inCycle && cycleIds.length > 0;
  const search = useTicketPicker({
    live: true,
    cycleIds: limited ? cycleIds : [],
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
    onSuccess: (ticket) => onAdd(ticket, repository),
  });
  const full = entries.length >= MAX_ENTRIES;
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
          ? "Add another repository"
          : "Add";
  return (
    <div className="plan-ticket-picker" id="plan-ticket-picker">
      <label className="plan-repository-choice">
        Repository for added tickets
        <select
          id="plan-ticket-repository"
          value={repositoryId}
          disabled={add.isPending}
          onChange={(event) => setRepositoryId(event.target.value)}
        >
          <option value="">
            {repositories.isPending ? "Loading…" : "Choose for each ticket"}
          </option>
          {repositories.data?.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name}
            </option>
          ))}
        </select>
      </label>
      {repositories.error && (
        <p role="alert" className="error">
          {repositories.error.message}
        </p>
      )}
      <TicketPicker
        state={search}
        id="plan-ticket-query"
        label="Find a ticket"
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
                  className="secondary small"
                  id={`add-plan-ticket-${node.id}${page.suffix}`}
                  aria-label={`${action(node)}: ${node.identifier}${repository ? ` in ${repository.name}` : ""}`}
                  aria-busy={
                    add.isPending &&
                    add.variables?.id === node.id &&
                    add.variables.system.id === node.system.id
                  }
                  disabled={full || add.isPending || planned(node)}
                  onClick={() => add.mutate(node)}
                >
                  {action(node)}
                </button>
              </li>
            ))}
          </ul>
        )}
      </TicketPicker>
      {add.error && (
        <p role="alert" className="error">
          {add.error.message}
        </p>
      )}
      {full && (
        <p className="muted">A plan holds at most {MAX_ENTRIES} items.</p>
      )}
    </div>
  );
}

function PlanEditor({
  dashboard,
  planId,
  cycles,
  version,
  initial,
  onDone,
}: {
  dashboard: Dashboard;
  planId: string;
  cycles: string[];
  version: number;
  initial: Entry[];
  onDone: () => void;
}) {
  const cache = useQueryClient();
  const repositories = useRepositories();
  const [entries, setEntries] = useState(initial);
  const save = useMutation({
    mutationFn: () =>
      unwrap(
        rpc.configurePlan({
          headers: headers(),
          identity: planId,
          input: {
            version,
            entries: entries.map(
              ({ id, ticketId, repositoryId, checkoutId, dependsOn }) => ({
                id,
                ticketId,
                // Save waits until every item has one.
                repositoryId: repositoryId!,
                checkoutId,
                dependsOn,
              }),
            ),
          },
        }),
      ),
    onSuccess: async () => {
      await cache.invalidateQueries({ queryKey: planKey(planId) });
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
    change(entry.id, {
      repositoryId: repository.id,
      repository: repository.name,
      checkoutId: fits ? planned.id : null,
      checkout: null,
      checkoutStatus: null,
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
              dependsOn: [],
            },
          ]);
        }}
      />
      {entries.length === 0 && (
        <p className="muted">No tickets selected for this plan.</p>
      )}
      <ol className="plan-entries">
        {entries.map((entry, index) => {
          const name = itemLabel(entry);
          const isPrerequisite = entries.some((other) =>
            other.dependsOn.includes(entry.id),
          );
          const candidates = entries.filter(
            (other) =>
              other.id !== entry.id && !entry.dependsOn.includes(other.id),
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
                <TicketName entry={entry} />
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
                  <button
                    type="button"
                    className="secondary small"
                    aria-label={`Remove ${name}`}
                    title={
                      isPrerequisite
                        ? "Remove it as a prerequisite first"
                        : undefined
                    }
                    disabled={busy || isPrerequisite}
                    onClick={() =>
                      setEntries((current) =>
                        current.filter((e) => e.id !== entry.id),
                      )
                    }
                  >
                    Remove
                  </button>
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
              {(candidates.length > 0 || entry.dependsOn.length > 0) && (
                <div className="plan-entry-deps">
                  <span className="muted">Prerequisites:</span>
                  {entry.dependsOn.map((id) => (
                    <button
                      type="button"
                      key={id}
                      className="secondary small"
                      aria-label={`Remove prerequisite ${label(entries, id)} for ${name}`}
                      disabled={busy}
                      onClick={() =>
                        change(entry.id, {
                          dependsOn: entry.dependsOn.filter(
                            (dep) => dep !== id,
                          ),
                        })
                      }
                    >
                      {label(entries, id)} ×
                    </button>
                  ))}
                  {candidates.length > 0 && (
                    <select
                      aria-label={`Add prerequisite for ${name}`}
                      value=""
                      disabled={busy}
                      onChange={(event) =>
                        change(entry.id, {
                          dependsOn: [...entry.dependsOn, event.target.value],
                        })
                      }
                    >
                      <option value="" disabled>
                        Add…
                      </option>
                      {candidates.map((other) => (
                        <option key={other.id} value={other.id}>
                          {itemLabel(other)}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ol>
      <p className="muted">
        Production deployments aren&apos;t tracked yet, so an item with
        prerequisites stays waiting.
      </p>
      {save.error && (
        <p role="alert" className="error">
          {save.error.message}
        </p>
      )}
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
          disabled={busy || unassigned > 0}
          aria-busy={busy}
          onClick={() => save.mutate()}
        >
          {busy ? "Saving…" : "Save"}
        </button>
      </div>
    </div>
  );
}

export const PLAN_TABS: { id: PlansTab; label: string }[] = [
  { id: "queue", label: "Queue" },
  { id: "edit", label: "Tickets" },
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

export function PlansView({
  dashboard,
  tab,
  planId,
  onRoute,
  summary,
}: {
  dashboard: Dashboard;
  tab: PlansTab;
  // The plan the path names; without one, or naming no plan, the first plan.
  planId?: string;
  onRoute: (
    route: { tab: PlansTab; planId?: string },
    options?: { replace?: boolean },
  ) => void;
  summary?: ReactNode;
}) {
  const cache = useQueryClient();
  const plans = usePlans();
  // Bumped when an edit is saved or cancelled, so the editor starts over.
  const [draft, setDraft] = useState(0);
  const editing = tab === "edit";
  const named = plans.data?.some((p) => p.id === planId);
  const activePlans = plans.data?.filter((p) => p.active) ?? [];
  const inactivePlans = plans.data?.filter((p) => !p.active) ?? [];
  // Without a plan in the path, open the newest active plan.
  const fallback = (activePlans[0] ?? inactivePlans[0])?.id;
  const selected = (plans.data ? (named ? planId : fallback) : planId) ?? "";
  // The path always names the plan shown.
  useEffect(() => {
    if (plans.data && selected && selected !== planId)
      onRoute({ tab, planId: selected }, { replace: true });
  }, [plans.data, selected, planId, tab, onRoute]);
  const onTab = (next: PlansTab) => onRoute({ tab: next, planId: selected });
  const choose = (id: string) => onRoute({ tab, planId: id });
  const plan = usePlan(selected);
  const entries: Entry[] = plan.data?.queue ?? [];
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
    if (editing) recentHandoffs.current.clear();
    if (
      editing ||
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
  }, [queue, plan.data?.id, editing]);
  const unplanned = plan.data?.unplanned ?? [];
  const error = plans.error ?? plan.error;
  const finishEdit = () => {
    setDraft((current) => current + 1);
    onTab("queue");
  };

  return (
    <section className="panel plans" id="plans">
      {summary}
      <div className="plans-header">
        <select
          id="plan-select"
          aria-label="Plan"
          value={selected}
          // Switching plans would drop the ticket edit in progress.
          disabled={editing}
          onChange={(event) => choose(event.target.value)}
        >
          {!selected && <option value="">No plans yet</option>}
          {activePlans.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
          {inactivePlans.length > 0 && (
            <optgroup label="Inactive">
              {inactivePlans.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </optgroup>
          )}
        </select>
        {plan.data && (
          <PlanActiveToggle id={plan.data.id} active={plan.data.active} />
        )}
        {/* Creating a plan switches to it, which would drop an open edit. */}
        <NewPlanForm onCreated={choose} disabled={editing} />
      </div>
      {error && (
        <p role="alert" className="error">
          {error.message}
        </p>
      )}
      {plan.data && !plan.data.active && (
        <p className="muted" id="plan-inactive-note">
          This plan is inactive. Mark it active to list it with the current
          plans again.
        </p>
      )}
      {(plans.isPending || (selected && plan.isPending)) && (
        <p role="status">Loading plan…</p>
      )}
      <PlanTabs tab={tab} onTab={onTab} />
      <div
        id="plan-edit-panel"
        role="tabpanel"
        aria-labelledby="plan-edit-tab"
        hidden={!editing}
      >
        {plan.data ? (
          <PlanEditor
            key={`${plan.data.id}:${plan.data.version}:${draft}`}
            dashboard={dashboard}
            planId={plan.data.id}
            cycles={plan.data.cycles}
            version={plan.data.version}
            initial={entries}
            onDone={finishEdit}
          />
        ) : (
          !plans.isPending && (
            <p className="muted">Create a plan to choose its tickets.</p>
          )
        )}
      </div>
      <div
        id="plan-queue-panel"
        role="tabpanel"
        aria-labelledby="plan-queue-tab"
        hidden={editing}
      >
        {plan.data && (
          <PlanCyclesForm
            key={`${plan.data.id}:${plan.data.cycles.join("\n")}`}
            id={plan.data.id}
            cycles={plan.data.cycles}
          />
        )}
        {plan.data && unplanned.length > 0 && (
          <details className="plan-unplanned" id="plan-unplanned">
            <summary>
              {unplanned.length} {unplanned.length === 1 ? "ticket" : "tickets"}{" "}
              in{" "}
              {plan.data.cycles.length === 1
                ? plan.data.cycles[0]
                : "the plan's cycles"}{" "}
              {unplanned.length === 1 ? "isn't" : "aren't"} in this plan
            </summary>
            <ul>
              {unplanned.map((ticket) => (
                <li key={ticket.id}>
                  <a
                    href={ticketRowPath(ticket.identifier)}
                    onClick={followLink}
                  >
                    {ticket.identifier}
                  </a>
                  <TicketJump url={ticket.url} />: {ticket.title}
                </li>
              ))}
            </ul>
          </details>
        )}
        {plan.data && (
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
                    <TicketName entry={row} />
                    <PlanState row={row} planId={selected} />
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
                  {row.dependsOn.length > 0 && (
                    <p className="muted">
                      Prerequisites:{" "}
                      {row.dependsOn.map((id) => label(entries, id)).join(", ")}
                    </p>
                  )}
                  {row.workItem && (
                    <p className="plan-work-item">
                      <WorkItemStatusSelect
                        workItemId={row.workItem.id}
                        onChanged={() =>
                          cache.invalidateQueries({
                            queryKey: planKey(selected),
                          })
                        }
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
                </li>
              ))}
            </ol>
          </div>
        )}
        <p className="minions-plan-handoff" role="status">
          {handoffText}
        </p>
      </div>
    </section>
  );
}
