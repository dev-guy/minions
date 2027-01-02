import { useEffect, useState, type ReactNode } from "react";
import { useQueries, useQuery } from "@tanstack/react-query";

import { TicketLink } from "./ticket_link";
import { SearchSystems, useSearchSystems } from "./ticket_systems";
import { ticketSystemLabel, type TicketSystem } from "./ticket_reference";
import { headers, rpc, unwrap, loadDashboardReference } from "./api";

export type TicketPickerNode = {
  id: string;
  system: TicketSystem;
  identifier: string;
  title: string;
  url: string | null;
  trackedTicketId: string | null;
  // Archiving is local to minions.
  trackedArchived: boolean;
};

// The ticket ID, opening the ticket at its source in a new tab.
export function PickerTicketLink({ node }: { node: TicketPickerNode }) {
  const { identifier, title, url, system } = node;
  return (
    <TicketLink
      ticket={{ identifier, title, url, ticketSystem: system }}
      to={false}
    />
  );
}

type TicketPickerPage = {
  nodes: Omit<TicketPickerNode, "system">[];
  pageInfo: { hasNextPage: boolean; endCursor: string | null };
};

export async function trackPickerTicket(
  node: TicketPickerNode,
): Promise<string> {
  if (node.trackedTicketId) return node.trackedTicketId;
  const result = await unwrap(
    rpc.trackProviderTicket({
      headers: headers(),
      input: { ticketSystemId: node.system.id, reference: node.id },
    }),
  );
  return result.id;
}

// Checkout pickers prefer a local match within each system. Plans search
// live, including archived matches that the user can restore. A blank search
// lists the tickets in `cycleIds`, which only Linear can do.
export function useTicketPicker({
  initial = "",
  live = false,
  cycleIds = [],
  enabled = true,
}: {
  initial?: string;
  live?: boolean;
  cycleIds?: string[];
  enabled?: boolean;
} = {}) {
  const { data } = useQuery({
    queryKey: ["dashboard", "reference"],
    queryFn: loadDashboardReference,
    staleTime: Infinity,
  });
  const systems = useSearchSystems(data?.ticketSystems, data?.session);
  const [search, setSearch] = useState(initial);
  const [term, setTerm] = useState(initial);
  type Cursor = { value: string; tracked: boolean };
  const [pages, setPages] = useState<Record<string, Cursor[]>>({});
  const reset = () => setPages({});
  const cycles = cycleIds.join(",");
  useEffect(reset, [cycles]);
  useEffect(() => {
    const timer = window.setTimeout(() => setTerm(search.trim()), 400);
    return () => window.clearTimeout(timer);
  }, [search]);
  const searches = (system: { provider: string }) =>
    !!search.trim() || (system.provider === "linear" && cycleIds.length > 0);
  const results = useQueries({
    queries: systems.selected.map((system) => {
      const cursor = pages[system.id]?.at(-1);
      const filters = system.provider === "linear" ? { cycleIds } : {};
      const request = (tracked: boolean) =>
        unwrap(
          rpc.searchProviderTickets({
            headers: headers(),
            input: {
              ticketSystemId: system.id,
              term,
              tracked,
              cursor: cursor?.value,
              ...filters,
            },
          }),
        ) as Promise<TicketPickerPage>;
      return {
        queryKey: [
          "ticket-picker",
          data?.session.user_id,
          system.id,
          term,
          live,
          filters,
          cursor,
        ],
        queryFn: async () => {
          const tracked = cursor?.tracked ?? !live;
          const page = await request(tracked);
          if (tracked && !cursor && !page.nodes.length)
            return { ...(await request(false)), tracked: false };
          return { ...page, tracked };
        },
        enabled: enabled && searches(system) && term === search.trim(),
        retry: false,
        refetchOnWindowFocus: false,
      };
    }),
  });
  return {
    search,
    systems,
    results,
    searches,
    pages,
    reset,
    searching: search.trim() !== term,
    setSearch: (value: string) => {
      setSearch(value);
      reset();
    },
    clear: () => {
      setSearch("");
      setTerm("");
      reset();
    },
    previous: (id: string) =>
      setPages((current) => ({ ...current, [id]: current[id].slice(0, -1) })),
    next: (id: string, value: string, tracked: boolean) =>
      setPages((current) => ({
        ...current,
        [id]: [...(current[id] ?? []), { value, tracked }],
      })),
  };
}

// The search box, its status and paging. `children` renders a page of results;
// `onChange` runs when the search or page changes, e.g. to clear a selection.
// `controls` sit beside the box, such as filters.
export function TicketPicker({
  state,
  id,
  label = "Find a ticket",
  hint = "Search tracked tickets or find a new issue.",
  emptyText = "No tickets matched.",
  disabled = false,
  onChange,
  controls,
  children,
}: {
  state: ReturnType<typeof useTicketPicker>;
  id: string;
  label?: string;
  hint?: ReactNode;
  emptyText?: string;
  disabled?: boolean;
  onChange?: () => void;
  controls?: ReactNode;
  children: (page: {
    nodes: TicketPickerNode[];
    tracked: boolean;
    suffix: string;
  }) => ReactNode;
}) {
  const { search, systems, searching } = state;
  return (
    <>
      <label>
        {label}
        <input
          id={id}
          value={search}
          disabled={disabled}
          autoComplete="off"
          maxLength={200}
          onChange={(event) => {
            state.setSearch(event.target.value);
            onChange?.();
          }}
          placeholder="Ticket ID or keywords"
        />
      </label>
      <SearchSystems
        systems={systems}
        onChange={() => {
          state.reset();
          onChange?.();
        }}
      />
      {controls}
      {!systems.selected.some(state.searches) ? (
        hint && <p className="muted">{hint}</p>
      ) : searching ? (
        <p role="status">Searching tickets…</p>
      ) : (
        systems.selected.map((system, index) => {
          if (!state.searches(system)) return null;
          const query = state.results[index];
          const data = query.data;
          const page = (state.pages[system.id]?.length ?? 0) + 1;
          const multiple = systems.selected.length > 1;
          return (
            <div key={system.id}>
              {multiple && <strong>{ticketSystemLabel(system)}</strong>}
              {query.isFetching ? (
                <p role="status">Searching tickets…</p>
              ) : query.error ? (
                <p role="alert">
                  {query.error.message}{" "}
                  <button type="button" onClick={() => void query.refetch()}>
                    Retry
                  </button>
                </p>
              ) : (
                data && (
                  <>
                    {children({
                      ...data,
                      suffix: multiple ? "-" + system.id : "",
                      nodes: data.nodes.map((node) => ({ ...node, system })),
                    })}
                    {!data.nodes.length && <p>{emptyText}</p>}
                    <div className="actions">
                      <button
                        type="button"
                        className="secondary"
                        disabled={disabled || page === 1}
                        onClick={() => {
                          state.previous(system.id);
                          onChange?.();
                        }}
                      >
                        Previous
                      </button>
                      <span>Page {page}</span>
                      <button
                        type="button"
                        className="secondary"
                        disabled={
                          disabled ||
                          !data.pageInfo.hasNextPage ||
                          !data.pageInfo.endCursor
                        }
                        onClick={() => {
                          state.next(
                            system.id,
                            data.pageInfo.endCursor!,
                            data.tracked,
                          );
                          onChange?.();
                        }}
                      >
                        Next
                      </button>
                    </div>
                  </>
                )
              )}
            </div>
          );
        })
      )}
    </>
  );
}
