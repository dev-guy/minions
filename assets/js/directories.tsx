import React, { useState } from "react";
import { AgentActions } from "./agent_actions";
import { headers, rpc, unwrap, type Dashboard } from "./api";
import { dashboardActor } from "./dashboard_actor";
import { FilterCountChip } from "./filter_count_chip";
import { IconButton } from "./icon_button";
import { JumpToFilters } from "./jump_to_filters";
import {
  hasSession,
  SessionsFilter,
  WorkspaceSearchFilter,
} from "./choice_filter";
import type { DirectoriesTab } from "./routes";
import { CopyIconButton } from "./checkout_path";
import { formatDateTime } from "./dates";
import {
  TABLE_PAGE_SIZE,
  useInfiniteTable,
  type TablePage,
} from "./infinite_table";
import { RowCount } from "./row_count";
import { TableScroll } from "./table_scroll";
import { TableEdge, TableLoadState } from "./table_window";
import { SEARCH_DELAY_MS, useDebounced } from "./use_debounced";

type ScanRoot = Dashboard["roots"][number];

export const DIRECTORY_TABS: { id: DirectoriesTab; label: string }[] = [
  { id: "active", label: "Active" },
  { id: "removed", label: "Removed" },
];

function DirectoryTabs({
  tab,
  onTab,
  bar,
}: {
  tab: DirectoriesTab;
  onTab: (tab: DirectoriesTab) => void;
  bar: React.Ref<HTMLDivElement>;
}) {
  return (
    <div
      ref={bar}
      className="checkouts-button-bar sticky-tab-bar tabs-attached"
    >
      <div
        className="terminal-view-tabs settings-tabs joined-tabs"
        role="tablist"
        aria-label="Directories"
      >
        {DIRECTORY_TABS.map(({ id, label }, index) => (
          <button
            key={id}
            id={`directories-${id}-tab`}
            type="button"
            role="tab"
            aria-selected={tab === id}
            aria-controls={`directories-${id}-panel`}
            tabIndex={tab === id ? 0 : -1}
            onClick={() => onTab(id)}
            onKeyDown={(event) => {
              const count = DIRECTORY_TABS.length;
              const next = {
                ArrowLeft: (index - 1 + count) % count,
                ArrowRight: (index + 1) % count,
                Home: 0,
                End: count - 1,
              }[event.key];
              if (next === undefined) return;
              event.preventDefault();
              const target = DIRECTORY_TABS[next].id;
              onTab(target);
              document.getElementById(`directories-${target}-tab`)?.focus();
            }}
          >
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}

// The directories Minions may use. A session can start in the directory itself,
// which needs no Git repository. Only those chosen for it are scanned.
export function DirectoriesView({
  tab,
  onTab,
  bar,
  removed,
  dashboard,
  busy,
  nameFilter,
  onNameFilter,
  sessionsFilter,
  onSessionsFilter,
  onScanChange,
  onScan,
  onAdd,
  onRemove,
}: {
  tab: DirectoriesTab;
  onTab: (tab: DirectoriesTab) => void;
  bar: React.Ref<HTMLDivElement>;
  // The Removed tab's panel: checkouts that can be restored.
  removed: React.ReactNode;
  dashboard: Dashboard;
  busy: boolean;
  nameFilter: string;
  onNameFilter: (value: string) => void;
  sessionsFilter: string;
  onSessionsFilter: (value: string) => void;
  onScanChange: (root: ScanRoot, scan: boolean) => void;
  onScan: () => void;
  onAdd: () => void;
  onRemove: (root: ScanRoot) => void;
}) {
  const [descending, setDescending] = useState(false);
  const name = useDebounced(nameFilter.trim(), SEARCH_DELAY_MS);
  const table = useInfiniteTable<ScanRoot, TablePage<ScanRoot>>({
    key: [
      "dashboard",
      "scan-roots",
      dashboardActor,
      name,
      sessionsFilter,
      descending,
    ],
    enabled: tab === "active",
    interval: 60_000,
    loadPage: (offset, signal) =>
      unwrap(
        rpc.listScanRootsPage({
          headers: headers(),
          fields: ["id", "path", "enabled", "scan", "error", "scannedAt"],
          fetchOptions: { signal },
          input: {
            name: name || undefined,
            hasSession: hasSession(sessionsFilter),
            descending,
          },
          page: { offset, limit: TABLE_PAGE_SIZE, count: true },
        }),
      ),
  });
  const filterCount = [nameFilter.trim(), sessionsFilter].filter(
    Boolean,
  ).length;
  const filtering = filterCount > 0;
  const count = table.count ?? (filtering ? 0 : dashboard.roots.length);
  const active = (
    <section
      id="directories-active-panel"
      className="panel"
      role="tabpanel"
      aria-labelledby="directories-active-tab"
    >
      <div className="toolbar toolbar-start">
        <div className="row-count-heading">
          <h2>
            <RowCount
              shown={count}
              total={filtering ? dashboard.roots.length : count}
              filtering={filtering}
              noun="directory"
              plural="directories"
            />
          </h2>
          <FilterCountChip
            id="clear-directories-filters"
            count={filterCount}
            clearLabel="Clear filters"
            onClear={() => {
              onNameFilter("");
              onSessionsFilter("");
            }}
          />
          <div className="actions checkout-picker-actions">
            <button
              id="start-scan"
              type="button"
              className="secondary"
              aria-busy={busy}
              disabled={busy || !dashboard.roots.some((root) => root.scan)}
              onClick={onScan}
            >
              ↻ Start scan
            </button>
            <button
              id="add-directory"
              type="button"
              className="secondary"
              aria-label="Add directory"
              onClick={onAdd}
            >
              + Add
            </button>
          </div>
        </div>
        <div id="directories-filters" className="filters labelled-filters">
          <WorkspaceSearchFilter
            idPrefix="directories"
            field="name"
            label="Name"
            value={nameFilter}
            onChange={onNameFilter}
          />
          <SessionsFilter
            idPrefix="directories"
            label="Has sessions"
            value={sessionsFilter}
            onChange={onSessionsFilter}
          />
        </div>
      </div>
      <JumpToFilters id="directories-jump-to-filters" />
      {table.isPending || (table.isError && !table.data) ? (
        <TableLoadState table={table} label="directories" />
      ) : table.rows.length === 0 ? (
        filtering ? (
          <div className="empty" role="status">
            No directories match these filters.
          </div>
        ) : (
          <div className="empty">
            <p>
              Add a directory to run sessions in, such as your home folder or
              the parent folder of your GitHub repositories.
            </p>
          </div>
        )
      ) : (
        <TableScroll table={table}>
          <table id="directories-table">
            <thead>
              <tr>
                <th>Actions</th>
                <th aria-sort={descending ? "descending" : "ascending"}>
                  <button
                    id="sort-directories-path"
                    type="button"
                    className="quiet small"
                    title="Click to reverse the order."
                    aria-label={`Sort by Directory, ${descending ? "descending" : "ascending"}`}
                    onClick={() => setDescending((current) => !current)}
                  >
                    Directory
                    <span className="sort-precedence">
                      {descending ? "↓" : "↑"}
                    </span>
                  </button>
                </th>
                <th>Scan for repositories</th>
              </tr>
            </thead>
            <tbody>
              <TableEdge table={table} direction="previous" columns={3} />
              {table.rows.map((root) => {
                const checkout = dashboard.checkouts.find(
                  (c) => c.path === root.path,
                );
                return (
                  <tr
                    key={root.id}
                    id={`directory-${root.id}`}
                    data-table-row={root.id}
                    data-table-anchor={root.id}
                  >
                    <td className="checkout-actions-cell">
                      <div className="stack-tight checkout-actions">
                        {checkout ? (
                          <AgentActions
                            checkout={checkout}
                            repository={
                              dashboard.repositories.find(
                                (r) => r.id === checkout.repositoryId,
                              )?.name || ""
                            }
                            disabled={!checkout.available}
                          />
                        ) : !dashboard.roots.some((r) => r.id === root.id) ? (
                          // Just added; the dashboard hasn't reloaded yet.
                          <span className="muted">Loading…</span>
                        ) : (
                          // Its folder was also a checkout, since removed.
                          <span className="muted">
                            Restore this folder on the Removed tab to start
                            sessions here.
                          </span>
                        )}
                        <div>
                          <IconButton
                            id={`remove-directory-${root.id}`}
                            icon="hero-trash"
                            danger
                            label={`Remove ${root.path}`}
                            tooltip="Remove directory"
                            onClick={() => onRemove(root)}
                          />
                        </div>
                      </div>
                    </td>
                    <td>
                      <span className="checkout-copy-value">
                        <code>{root.path}</code>
                        <CopyIconButton
                          text={root.path}
                          label={`Copy path ${root.path}`}
                          tooltip="Copy path"
                        />
                      </span>
                      {checkout && !checkout.available && (
                        <p className="error">
                          {checkout.error || "Unavailable"}
                        </p>
                      )}
                    </td>
                    <td>
                      <label className="directory-scan">
                        <input
                          id={`scan-directory-${root.id}`}
                          type="checkbox"
                          aria-label={`Scan ${root.path} for repositories`}
                          checked={root.scan}
                          disabled={busy}
                          onChange={(event) =>
                            onScanChange(root, event.target.checked)
                          }
                        />
                        {!root.scan ? (
                          <span className="muted">Not scanned</span>
                        ) : root.error ? (
                          <span className="error">{root.error}</span>
                        ) : root.scannedAt ? (
                          <span>
                            Last scan {formatDateTime(root.scannedAt)}
                          </span>
                        ) : (
                          <span className="muted">Not scanned yet</span>
                        )}
                      </label>
                    </td>
                  </tr>
                );
              })}
              <TableEdge table={table} direction="next" columns={3} />
            </tbody>
          </table>
        </TableScroll>
      )}
    </section>
  );
  return (
    <>
      <DirectoryTabs tab={tab} onTab={onTab} bar={bar} />
      {tab === "active" ? active : removed}
    </>
  );
}
