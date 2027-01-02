import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { headers, rpc, unwrap } from "./api";
import { toggleCheckoutSort, type ColumnSort } from "./checkout_sort";
import { WorkspaceChoiceFilter, WorkspaceSearchFilter } from "./choice_filter";
import { formatDateTime } from "./dates";
import {
  DOCUMENT_FIELDS,
  DOCUMENT_TYPES,
  TYPE_LABELS,
  TypeChip,
  documentsKey,
  type DocumentSummary,
  type DocumentType,
} from "./document_type";
import { FilterCountChip } from "./filter_count_chip";
import {
  TABLE_PAGE_SIZE,
  useInfiniteTable,
  type TablePage,
} from "./infinite_table";
import { JumpToFilters } from "./jump_to_filters";
import { MenuButton } from "./menu_button";
import { RowCount } from "./row_count";
import { TableScroll } from "./table_scroll";
import { TableEdge, TableLoadState } from "./table_window";
import { SEARCH_DELAY_MS, useDebounced } from "./use_debounced";
import { useStoredFilter } from "./use_stored_filter";

const COLUMNS = 4;

type DocumentSortKey = "title" | "type" | "inserted_at" | "modified_at";

// The list's filters, sorting and loaded rows. The Documents page holds them, so
// they are still there when an opened document is closed.
export function useDocumentsTable() {
  const [title, setTitle] = useStoredFilter("minions.documents-filter.title");
  const [storedType, setType] = useStoredFilter(
    "minions.documents-filter.type",
  );
  const type = DOCUMENT_TYPES.find((type) => type === storedType);
  const [sorts, setSorts] = useState<ColumnSort<DocumentSortKey>[]>([]);
  const term = useDebounced(title.trim(), SEARCH_DELAY_MS);
  const sort = sorts.map(({ key, descending }) =>
    descending ? `-${key}` : key,
  );
  // No polling: news of other people's changes arrives over the socket.
  const table = useInfiniteTable<DocumentSummary, TablePage<DocumentSummary>>({
    key: [...documentsKey, "list", term, type, sort],
    loadPage: (offset, signal) =>
      unwrap(
        rpc.listDocuments({
          headers: headers(),
          fields: [...DOCUMENT_FIELDS],
          fetchOptions: { signal },
          input: { title: term || undefined, type, sort },
          page: { offset, limit: TABLE_PAGE_SIZE, count: true },
        }),
      ) as Promise<TablePage<DocumentSummary>>,
  });
  const filterCount = [title.trim(), type].filter(Boolean).length;
  const filtering = filterCount > 0;
  // How many documents there are without the filters.
  const total = useQuery({
    queryKey: [...documentsKey, "total"],
    enabled: filtering,
    queryFn: async () =>
      (
        await unwrap(
          rpc.listDocuments({
            headers: headers(),
            fields: ["id"],
            page: { limit: 1, count: true },
          }),
        )
      ).count,
  });
  const count = table.count ?? 0;
  return {
    title,
    setTitle,
    type,
    setType,
    sorts,
    setSorts,
    table,
    filterCount,
    filtering,
    count,
    total: filtering ? (total.data ?? count) : count,
  };
}

// Every document, to choose the one to open.
export function DocumentsList({
  list,
  creating,
  onCreate,
  onOpen,
}: {
  list: ReturnType<typeof useDocumentsTable>;
  creating: boolean;
  onCreate: (type: DocumentType) => void;
  onOpen: (documentId: string) => void;
}) {
  const {
    title,
    setTitle,
    type,
    setType,
    sorts,
    setSorts,
    table,
    filterCount,
    filtering,
    count,
    total,
  } = list;
  const sortHeader = (key: DocumentSortKey, label: string) => {
    const index = sorts.findIndex((sort) => sort.key === key);
    const sort = sorts[index];
    const direction = sort?.descending ? "descending" : "ascending";
    return (
      <th aria-sort={!sort ? "none" : index > 0 ? "other" : direction}>
        <button
          id={`sort-documents-${key}`}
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
    <section className="panel documents-list" id="documents">
      <div className="toolbar toolbar-start">
        <div className="row-count-heading">
          <h2>
            <RowCount
              shown={count}
              total={total}
              filtering={filtering}
              noun="document"
            />
          </h2>
          <FilterCountChip
            id="clear-documents-filters"
            count={filterCount}
            clearLabel="Clear filters"
            onClear={() => {
              setTitle("");
              setType("");
            }}
          />
          <div className="actions checkout-picker-actions">
            <MenuButton
              id="document-new"
              label="+ Add"
              items={DOCUMENT_TYPES.map((type) => ({
                id: type,
                label: TYPE_LABELS[type],
              }))}
              disabled={creating}
              busy={creating}
              onSelect={onCreate}
            />
          </div>
        </div>
        <div id="documents-filters" className="filters labelled-filters">
          <WorkspaceSearchFilter
            idPrefix="documents"
            field="title"
            label="Title"
            value={title}
            onChange={setTitle}
          />
          <WorkspaceChoiceFilter
            idPrefix="documents"
            field="type"
            label="Type"
            value={type ?? ""}
            onChange={setType}
            options={DOCUMENT_TYPES.map((type) => ({
              value: type,
              label: TYPE_LABELS[type],
            }))}
          />
        </div>
      </div>
      <JumpToFilters id="documents-jump-to-filters" />
      {table.isPending || (table.isError && !table.data) ? (
        <TableLoadState table={table} label="documents" />
      ) : table.rows.length === 0 ? (
        filtering ? (
          <div className="empty" role="status">
            No documents match these filters.
          </div>
        ) : (
          <div className="empty">
            <p>Add a note or a plan to share it with everyone here.</p>
          </div>
        )
      ) : (
        <TableScroll table={table}>
          <table id="documents-table">
            <thead>
              <tr className="table-reset-sorting-row">
                <th colSpan={COLUMNS}>
                  {sorts.length > 0 && (
                    <button
                      id="reset-documents-sorting"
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
                {sortHeader("title", "Title")}
                {sortHeader("type", "Type")}
                {sortHeader("inserted_at", "Created")}
                {sortHeader("modified_at", "Modified")}
              </tr>
            </thead>
            <tbody>
              <TableEdge table={table} direction="previous" columns={COLUMNS} />
              {table.rows.map((row) => (
                <tr
                  key={row.id}
                  id={`document-${row.id}`}
                  data-table-row={row.id}
                  data-table-anchor={row.id}
                  className="clickable-row"
                  // The title's own button opens the row itself.
                  onClick={(event) => {
                    if (!(event.target as Element).closest("a, button"))
                      onOpen(row.id);
                  }}
                >
                  <td>
                    {/* Opens the row from the keyboard; looks like text. */}
                    <button
                      type="button"
                      className="row-name"
                      onClick={() => onOpen(row.id)}
                    >
                      {row.title}
                    </button>
                  </td>
                  <td>
                    <TypeChip type={row.type} />
                  </td>
                  <td>{formatDateTime(row.insertedAt)}</td>
                  <td>{formatDateTime(row.modifiedAt)}</td>
                </tr>
              ))}
              <TableEdge table={table} direction="next" columns={COLUMNS} />
            </tbody>
          </table>
        </TableScroll>
      )}
    </section>
  );
}
