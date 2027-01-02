import { useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { headers, rpc, unwrap } from "./api";
import { WorkspaceChoiceFilter, WorkspaceSearchFilter } from "./choice_filter";
import { FilterCountChip } from "./filter_count_chip";
import { HelpTip } from "./help_tip";
import { JumpToFilters } from "./jump_to_filters";
import { toggleCheckoutSort, type ColumnSort } from "./checkout_sort";
import { CycleLink } from "./cycle_link";
import { formatDateTime } from "./dates";
import {
  TABLE_PAGE_SIZE,
  useInfiniteTable,
  type TablePage,
} from "./infinite_table";
import { NewPlanDialog, plansKey } from "./plans";
import { AddTicketIcon } from "./link_icons";
import { RowCount } from "./row_count";
import { TableScroll } from "./table_scroll";
import { TableEdge, TableLoadState } from "./table_window";
import { TicketLink, type TicketLinkTicket } from "./ticket_link";
import { SEARCH_DELAY_MS, useDebounced } from "./use_debounced";
import { useStoredFilter } from "./use_stored_filter";

type PlanRow = {
  id: string;
  name: string;
  active: boolean;
  insertedAt: string;
  cycles: string[];
  tickets: (TicketLinkTicket & { id: string })[] | null;
};

const REFRESH_MS = 60_000;
const COLUMNS = 5;

type PlanSortKey = "name" | "status" | "inserted_at";

// Every plan, to choose the one to open.
export function PlansList({
  summary,
  onOpen,
  onAddTicket,
}: {
  summary?: ReactNode;
  onOpen: (planId: string) => void;
  // Opens the plan ready to search for a ticket.
  onAddTicket: (id: string) => void;
}) {
  const [name, setName] = useStoredFilter("minions.plans-filter.name");
  const [status, setStatus] = useStoredFilter("minions.plans-filter.status");
  const [sorts, setSorts] = useState<ColumnSort<PlanSortKey>[]>([]);
  const [creating, setCreating] = useState(false);
  const term = useDebounced(name.trim(), SEARCH_DELAY_MS);
  const sort = sorts.map(({ key, descending }) =>
    descending ? `-${key}` : key,
  );
  const table = useInfiniteTable<PlanRow, TablePage<PlanRow>>({
    key: [...plansKey, "list", term, status, sort],
    interval: REFRESH_MS,
    loadPage: (offset, signal) =>
      unwrap(
        rpc.listPlans({
          headers: headers(),
          fields: [
            "id",
            "name",
            "active",
            "insertedAt",
            "cycles",
            { tickets: ["id", "identifier", "title", "url"] },
          ],
          fetchOptions: { signal },
          input: {
            name: term || undefined,
            active: status ? status === "active" : undefined,
            sort,
          },
          page: { offset, limit: TABLE_PAGE_SIZE, count: true },
        }),
      ),
  });
  const filterCount = [name.trim(), status].filter(Boolean).length;
  const filtering = filterCount > 0;
  // How many plans there are without the filters.
  const total = useQuery({
    queryKey: [...plansKey, "total"],
    enabled: filtering,
    refetchInterval: REFRESH_MS,
    queryFn: async () =>
      (
        await unwrap(
          rpc.listPlans({
            headers: headers(),
            fields: ["id"],
            page: { limit: 1, count: true },
          }),
        )
      ).count,
  });
  const count = table.count ?? 0;
  const sortHeader = (key: PlanSortKey, label: string) => {
    const index = sorts.findIndex((sort) => sort.key === key);
    const sort = sorts[index];
    const direction = sort?.descending ? "descending" : "ascending";
    return (
      <th aria-sort={!sort ? "none" : index > 0 ? "other" : direction}>
        <button
          id={`sort-plans-${key}`}
          type="button"
          className="quiet small"
          title="Click to sort. Shift-click to add or change a secondary sort."
          aria-label={`Sort by ${label}${sort ? `, ${direction}, order ${index + 1}` : ""}`}
          onClick={(event) =>
            setSorts((current) =>
              toggleCheckoutSort(current, key, event.shiftKey),
            )
          }
        >
          {label}
          {sort && (
            <span className="sort-precedence">
              {sort.descending ? "↓" : "↑"}
              {index + 1}
            </span>
          )}
        </button>
      </th>
    );
  };
  return (
    <>
      {summary}
      <section className="panel" id="plans">
        <div className="toolbar toolbar-start">
          <div className="row-count-heading">
            <h2>
              <RowCount
                shown={count}
                total={filtering ? (total.data ?? count) : count}
                filtering={filtering}
                noun="plan"
              />{" "}
              <HelpTip
                id="plans-help"
                label="About plans"
                text="Select a plan to edit."
              />
            </h2>
            <FilterCountChip
              id="clear-plans-filters"
              count={filterCount}
              clearLabel="Clear filters"
              onClear={() => {
                setName("");
                setStatus("");
              }}
            />
            <div className="actions checkout-picker-actions">
              <button
                id="new-plan-open"
                type="button"
                aria-label="Add plan"
                onClick={() => setCreating(true)}
              >
                + Add
              </button>
            </div>
          </div>
          <div id="plans-filters" className="filters labelled-filters">
            <WorkspaceSearchFilter
              idPrefix="plans"
              field="name"
              label="Name"
              value={name}
              onChange={setName}
            />
            <WorkspaceChoiceFilter
              idPrefix="plans"
              field="status"
              label="Status"
              value={status}
              onChange={setStatus}
              options={[
                { value: "active", label: "Active", title: "Current plans" },
                {
                  value: "inactive",
                  label: "Inactive",
                  title: "Finished or parked plans",
                },
              ]}
            />
          </div>
        </div>
        <JumpToFilters id="plans-jump-to-filters" />
        {table.isPending || (table.isError && !table.data) ? (
          <TableLoadState table={table} label="plans" />
        ) : table.rows.length === 0 ? (
          filtering ? (
            <div className="empty" role="status">
              No plans match these filters.
            </div>
          ) : (
            <div className="empty">
              <p>Add a plan to list the work for a release or a sprint.</p>
            </div>
          )
        ) : (
          <TableScroll table={table}>
            <table id="plans-table">
              <thead>
                <tr className="table-reset-sorting-row">
                  <th colSpan={COLUMNS}>
                    {sorts.length > 0 && (
                      <button
                        id="reset-plans-sorting"
                        type="button"
                        className="secondary small"
                        onClick={() => setSorts([])}
                      >
                        Reset sorting
                      </button>
                    )}
                    <small>
                      Shift-click a column heading to sort by multiple columns.
                      Numbers show sort precedence.
                    </small>
                  </th>
                </tr>
                <tr>
                  {sortHeader("name", "Plan")}
                  {sortHeader("status", "Status")}
                  <th>Cycles</th>
                  <th>Tickets</th>
                  {sortHeader("inserted_at", "Created")}
                </tr>
              </thead>
              <tbody>
                <TableEdge
                  table={table}
                  direction="previous"
                  columns={COLUMNS}
                />
                {table.rows.map((plan) => (
                  <tr
                    key={plan.id}
                    id={`plan-${plan.id}`}
                    data-table-row={plan.id}
                    data-table-anchor={plan.id}
                    className="clickable-row"
                    // Clicks on the row's own links and buttons do their own thing.
                    onClick={(event) => {
                      if (!(event.target as Element).closest("a, button"))
                        onOpen(plan.id);
                    }}
                  >
                    <td className="plan-name-cell">
                      {/* Opens the row from the keyboard; looks like text. */}
                      <button
                        type="button"
                        className="row-name"
                        onClick={() => onOpen(plan.id)}
                      >
                        {plan.name}
                      </button>
                    </td>
                    <td>
                      <span
                        className={`badge ${plan.active ? "badge-green" : ""}`}
                      >
                        {plan.active ? "Active" : "Inactive"}
                      </span>
                    </td>
                    <td>
                      {plan.cycles.length > 0 ? (
                        <ul className="plan-cycle-links" aria-label="Cycles">
                          {plan.cycles.map((cycle) => (
                            <li key={cycle}>
                              <CycleLink cycle={cycle} />
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <span className="muted">None</span>
                      )}
                    </td>
                    <td>
                      {plan.tickets && plan.tickets.length > 0 ? (
                        <ul className="plan-ticket-ids" aria-label="Tickets">
                          {plan.tickets.map((ticket) => (
                            <li key={ticket.id}>
                              <TicketLink ticket={ticket} />
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <span className="muted">None</span>
                      )}
                      <div className="actions">
                        <button
                          type="button"
                          className="secondary small"
                          id={`add-ticket-to-plan-${plan.id}`}
                          aria-label={`Add ticket to ${plan.name}`}
                          title="Add ticket"
                          onClick={() => onAddTicket(plan.id)}
                        >
                          <AddTicketIcon />
                        </button>
                      </div>
                    </td>
                    <td>{formatDateTime(plan.insertedAt)}</td>
                  </tr>
                ))}
                <TableEdge table={table} direction="next" columns={COLUMNS} />
              </tbody>
            </table>
          </TableScroll>
        )}
      </section>
      {creating && (
        <NewPlanDialog onCreated={onOpen} onClose={() => setCreating(false)} />
      )}
    </>
  );
}
