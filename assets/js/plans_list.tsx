import { useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { headers, rpc, unwrap } from "./api";
import { WorkspaceChoiceFilter, WorkspaceSearchFilter } from "./choice_filter";
import { FilterCountChip } from "./filter_count_chip";
import { JumpToFilters } from "./jump_to_filters";
import { CycleChips } from "./plan_cycles";
import {
  TABLE_PAGE_SIZE,
  useInfiniteTable,
  type TablePage,
} from "./infinite_table";
import { NewPlanDialog, plansKey } from "./plans";
import { followLink, routePath } from "./routes";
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
  cycles: string[];
  tickets: (TicketLinkTicket & { id: string })[] | null;
};

const REFRESH_MS = 60_000;

// Every plan, to choose the one to open.
export function PlansList({
  summary,
  onOpen,
}: {
  summary?: ReactNode;
  onOpen: (planId: string) => void;
}) {
  const [name, setName] = useStoredFilter("minions.plans-filter.name");
  const [status, setStatus] = useStoredFilter("minions.plans-filter.status");
  const [creating, setCreating] = useState(false);
  const term = useDebounced(name.trim(), SEARCH_DELAY_MS);
  const table = useInfiniteTable<PlanRow, TablePage<PlanRow>>({
    key: [...plansKey, "list", term, status],
    interval: REFRESH_MS,
    loadPage: (offset, signal) =>
      unwrap(
        rpc.listPlans({
          headers: headers(),
          fields: [
            "id",
            "name",
            "active",
            "cycles",
            { tickets: ["id", "identifier", "title", "url"] },
          ],
          fetchOptions: { signal },
          input: {
            name: term || undefined,
            active: status ? status === "active" : undefined,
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
                className="secondary"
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
                <tr>
                  <th>Plan</th>
                  <th>Status</th>
                  <th>Cycles</th>
                  <th>Tickets</th>
                </tr>
              </thead>
              <tbody>
                <TableEdge table={table} direction="previous" columns={4} />
                {table.rows.map((plan) => (
                  <tr
                    key={plan.id}
                    id={`plan-${plan.id}`}
                    data-table-row={plan.id}
                    data-table-anchor={plan.id}
                  >
                    <td>
                      <a
                        className="plan-link"
                        href={routePath({ view: "plans", planId: plan.id })}
                        onClick={followLink}
                      >
                        {plan.name}
                      </a>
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
                        <CycleChips cycles={plan.cycles} />
                      ) : (
                        <span className="muted">None</span>
                      )}
                    </td>
                    <td>
                      {plan.tickets && plan.tickets.length > 0 ? (
                        <ul className="plan-ticket-ids" aria-label="Tickets">
                          {plan.tickets.map((ticket) => (
                            <li key={ticket.id}>
                              <TicketLink ticket={ticket} icon />
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <span className="muted">None</span>
                      )}
                    </td>
                  </tr>
                ))}
                <TableEdge table={table} direction="next" columns={4} />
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
