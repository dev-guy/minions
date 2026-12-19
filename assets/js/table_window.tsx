import React from "react";
import {
  TABLE_MAX_PAGES,
  type EdgeDirection,
  type TableWindow,
} from "./infinite_table";

type ScrollProps = {
  table: TableWindow;
  children: React.ReactNode;
  className?: string;
  localScroll?: boolean;
  // An ancestor that scrolls the rows instead of the window, and a sticky
  // heading inside it that covers the rows' top edge.
  scrollParent?: string;
  stickyHeader?: string;
  layout?: string;
};

type Anchor = {
  row?: HTMLElement;
  offset?: number;
  focusEdge?: EdgeDirection;
  focusAnchor?: string;
};

export function TableEdge({
  table,
  direction,
  columns,
}: {
  table: TableWindow;
  direction: EdgeDirection;
  columns?: number;
}) {
  const previous = direction === "previous";
  const more = previous ? table.hasPreviousPage : table.hasNextPage;
  const fetching = previous
    ? table.isFetchingPreviousPage
    : table.isFetchingNextPage;
  const failed = previous
    ? table.isFetchPreviousPageError
    : table.isFetchNextPageError;
  const content = (
    <button
      type="button"
      className="secondary small table-edge-button"
      data-table-edge={direction}
      aria-disabled={!more || table.isFetching}
      aria-busy={fetching}
      onClick={() => void table.load(direction)}
    >
      {fetching
        ? `Loading ${direction} rows…`
        : failed
          ? `Retry loading ${direction} rows`
          : more
            ? `Load ${direction} rows`
            : previous
              ? "Start of results"
              : "End of results"}
    </button>
  );
  return columns ? (
    <tr className="table-edge">
      <td colSpan={columns}>{content}</td>
    </tr>
  ) : (
    <div className="table-edge">{content}</div>
  );
}

export function TableRange({ table }: { table: TableWindow }) {
  return (
    <p
      className="table-window-range"
      role="status"
      aria-live="polite"
      aria-atomic="true"
    >
      {table.start
        ? `Rows ${table.start}–${table.end}${table.count == null ? "" : ` of ${table.count}`}`
        : "0 rows"}
    </p>
  );
}

// React calls getSnapshotBeforeUpdate while the old rows are still laid out.
export class TableWindowScroll extends React.Component<
  ScrollProps,
  object,
  Anchor | null
> {
  element = React.createRef<HTMLDivElement>();
  direction: EdgeDirection | undefined;
  intersecting = new Set<EdgeDirection>();
  observer?: IntersectionObserver;
  frame = 0;
  position = 0;
  autoArmed = false;

  get parent() {
    const { scrollParent } = this.props;
    return scrollParent
      ? this.element.current!.closest<HTMLElement>(scrollParent)
      : null;
  }

  get scrollRoot() {
    return this.props.localScroll
      ? this.element.current!
      : (this.parent ?? window);
  }

  get scrollPosition() {
    const root = this.scrollRoot;
    return root === window ? window.scrollY : (root as HTMLElement).scrollTop;
  }

  get top() {
    const element = this.element.current!;
    const parent = this.parent;
    if (parent) {
      const header = this.props.stickyHeader
        ? parent.querySelector(this.props.stickyHeader)
        : null;
      return Math.max(
        parent.getBoundingClientRect().top,
        header?.getBoundingClientRect().bottom ?? 0,
      );
    }
    const rootTop = this.props.localScroll
      ? element.getBoundingClientRect().top
      : Math.max(
          0,
          element
            .closest(".app-shell")
            ?.querySelector(".topbar")
            ?.getBoundingClientRect().bottom ?? 0,
          element
            .closest(".app-shell")
            ?.querySelector(".sticky-tab-bar")
            ?.getBoundingClientRect().bottom ?? 0,
          element
            .closest(".checkout-panel")
            ?.querySelector(".workspace-checkout-navigation")
            ?.getBoundingClientRect().bottom ?? 0,
        );
    const header = element.querySelector(
      this.props.localScroll ? "thead th" : "thead",
    );
    return Math.max(rootTop, header?.getBoundingClientRect().bottom ?? 0);
  }

  get rows() {
    return Array.from(
      this.element.current!.querySelectorAll<HTMLElement>("[data-table-row]"),
    );
  }

  maybeLoad = () => {
    const { table } = this.props;
    if (table.isFetching || !table.start) return;
    if (table.pages.length >= TABLE_MAX_PAGES && !this.autoArmed) return;
    const edge =
      this.direction ??
      (table.pages.length < TABLE_MAX_PAGES ? "next" : undefined);
    if (!edge || !this.intersecting.has(edge)) return;
    if (
      edge === "next"
        ? table.isFetchNextPageError
        : table.isFetchPreviousPageError
    )
      return;
    this.autoArmed = false;
    void table.load(edge);
  };

  onScroll = () => {
    const next = this.scrollPosition;
    const delta = next - this.position;
    this.position = next;
    if (Math.abs(delta) < 1) return;
    this.direction = delta > 0 ? "next" : "previous";
    this.autoArmed = true;
    this.maybeLoad();
  };

  componentDidMount() {
    this.position = this.scrollPosition;
    this.scrollRoot.addEventListener("scroll", this.onScroll, {
      passive: true,
    });
    this.observeEdges();
  }

  observeEdges() {
    this.observer?.disconnect();
    this.intersecting.clear();
    this.observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const edge = (entry.target as HTMLElement).dataset
            .tableEdge as EdgeDirection;
          if (entry.isIntersecting) this.intersecting.add(edge);
          else this.intersecting.delete(edge);
        }
        // Use the new geometry after compensation and after edge controls remount.
        this.maybeLoad();
      },
      {
        root: this.props.localScroll ? this.element.current : this.parent,
        rootMargin: "120px 0px",
      },
    );
    this.element
      .current!.querySelectorAll("[data-table-edge]")
      .forEach((edge) => this.observer!.observe(edge));
  }

  componentWillUnmount() {
    this.scrollRoot.removeEventListener("scroll", this.onScroll);
    this.observer?.disconnect();
    cancelAnimationFrame(this.frame);
  }

  getSnapshotBeforeUpdate(previous: ScrollProps): Anchor | null {
    const { table, layout } = this.props;
    if (
      previous.table.identity !== table.identity ||
      (previous.table.data === table.data && previous.layout === layout)
    )
      return null;
    const rows = this.rows;
    const ids = new Set(
      table.pages.flatMap((page) => page.results.map((row) => row.id)),
    );
    const focused = rows.find((row) => row.contains(document.activeElement));
    const direction = table.start < previous.table.start ? "previous" : "next";
    const focusEdge =
      focused && !ids.has(focused.dataset.tableRow!)
        ? direction === "next"
          ? "previous"
          : "next"
        : undefined;
    const top = this.top;
    const root = this.scrollRoot;
    const bottom =
      root === window
        ? window.innerHeight
        : (root as HTMLElement).getBoundingClientRect().bottom;
    const row = rows.find((row) => {
      const bounds = row.getBoundingClientRect();
      return (
        ids.has(row.dataset.tableRow!) &&
        bounds.bottom > top &&
        bounds.top < bottom
      );
    });
    const wasVisible = rows.some((row) => {
      const bounds = row.getBoundingClientRect();
      return bounds.bottom > top && bounds.top < bottom;
    });
    if (!wasVisible && !focusEdge) return null;
    return {
      row,
      offset: row ? row.getBoundingClientRect().top - top : 0,
      focusEdge,
      focusAnchor:
        previous.layout !== layout ? focused?.dataset.tableAnchor : undefined,
    };
  }

  componentDidUpdate(
    previous: ScrollProps,
    _state: object,
    snapshot: Anchor | null,
  ) {
    const { table, layout } = this.props;
    if (previous.table.identity !== table.identity) {
      this.direction = undefined;
      this.autoArmed = false;
      if (this.props.localScroll) this.element.current!.scrollTop = 0;
      this.position = this.scrollPosition;
    } else if (snapshot) {
      const rows = this.rows;
      const row = rows.includes(snapshot.row!)
        ? snapshot.row
        : (rows.find(
            (row) =>
              row.dataset.tableAnchor === snapshot.row?.dataset.tableAnchor,
          ) ?? (table.end < previous.table.end ? rows.at(-1) : rows[0]));
      if (row) {
        const delta =
          row.getBoundingClientRect().top - this.top - (snapshot.offset ?? 0);
        this.scrollRoot.scrollBy({ top: delta, behavior: "instant" });
        this.position = this.scrollPosition;
      }
      if (snapshot.focusEdge) {
        this.element
          .current!.querySelector<HTMLElement>(
            `[data-table-edge="${snapshot.focusEdge}"]`,
          )
          ?.focus({ preventScroll: true });
      } else if (snapshot.focusAnchor) {
        rows
          .find((row) => row.dataset.tableAnchor === snapshot.focusAnchor)
          ?.focus({ preventScroll: true });
      }
    }
    if (
      previous.table.data !== table.data ||
      previous.layout !== layout ||
      previous.table.identity !== table.identity
    )
      this.observeEdges();
    else if (previous.table.isFetching && !table.isFetching) {
      cancelAnimationFrame(this.frame);
      this.frame = requestAnimationFrame(this.maybeLoad);
    }
  }

  render() {
    return (
      <div ref={this.element} className={this.props.className}>
        {this.props.children}
      </div>
    );
  }
}

export function TableLoadState({
  table,
  label,
}: {
  table: { isPending: boolean; error: Error | null; refetch: () => unknown };
  label: string;
}) {
  if (table.isPending)
    return (
      <p role="status" className="table-load-state">
        Loading {label}…
      </p>
    );
  if (!table.error) return null;
  return (
    <p role="alert" className="error">
      {table.error.message}{" "}
      <button
        type="button"
        className="secondary small"
        onClick={() => void table.refetch()}
      >
        Retry
      </button>
    </p>
  );
}
