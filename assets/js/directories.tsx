import React from "react";
import { AgentActions } from "./agent_actions";
import { headers, rpc, unwrap, type Dashboard } from "./api";
import { dashboardActor } from "./dashboard_actor";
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
  onScanChange: (root: ScanRoot, scan: boolean) => void;
  onScan: () => void;
  onAdd: () => void;
  onRemove: (root: ScanRoot) => void;
}) {
  const table = useInfiniteTable<ScanRoot, TablePage<ScanRoot>>({
    key: ["dashboard", "scan-roots", dashboardActor],
    enabled: tab === "active",
    interval: 60_000,
    loadPage: (offset, signal) =>
      unwrap(
        rpc.listScanRootsPage({
          headers: headers(),
          fields: ["id", "path", "enabled", "scan", "error", "scannedAt"],
          fetchOptions: { signal },
          page: { offset, limit: TABLE_PAGE_SIZE, count: true },
        }),
      ),
  });
  const count = table.count ?? dashboard.roots.length;
  const active = (
    <section
      id="directories-active-panel"
      className="panel"
      role="tabpanel"
      aria-labelledby="directories-active-tab"
    >
      <div className="toolbar">
        <h2>
          <RowCount
            shown={count}
            total={count}
            filtering={false}
            noun="directory"
            plural="directories"
          />
        </h2>
        <div className="actions">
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
      {table.isPending || (table.isError && !table.data) ? (
        <TableLoadState table={table} label="directories" />
      ) : table.rows.length === 0 ? (
        <div className="empty">
          <p>
            Add a directory to run sessions in, such as your home folder or the
            parent folder of your GitHub repositories.
          </p>
        </div>
      ) : (
        <TableScroll table={table}>
          <table id="directories-table">
            <thead>
              <tr>
                <th>Sessions</th>
                <th>Directory</th>
                <th>Scan for repositories</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              <TableEdge table={table} direction="previous" columns={4} />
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
                    <td>
                      <button
                        id={`remove-directory-${root.id}`}
                        type="button"
                        className="quiet"
                        aria-label={`Remove ${root.path}`}
                        onClick={() => onRemove(root)}
                      >
                        Remove
                      </button>
                    </td>
                  </tr>
                );
              })}
              <TableEdge table={table} direction="next" columns={4} />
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
