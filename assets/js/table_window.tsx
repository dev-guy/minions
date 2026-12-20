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
      data-state={
        fetching ? "loading" : failed ? "failed" : more ? "more" : "end"
      }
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
      <td colSpan={columns}>
        <div className="table-edge-center">{content}</div>
      </td>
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
  // A scrollbar drag that touches the very top or bottom of the scroll root
  // jumps to the first or last page at once.
  manualAt = -Infinity;
  programmatic = false;
  jumped: EdgeDirection | undefined;
  headResize?: ResizeObserver;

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
    if (this.jumped || table.isFetching || !table.start) return;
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

  // Which end of the scroll root the view is at, if any.
  get rootEdge(): EdgeDirection | undefined {
    const root = this.scrollRoot;
    const top = this.scrollPosition;
    const height =
      root === window ? window.innerHeight : (root as HTMLElement).clientHeight;
    const total =
      root === window
        ? document.documentElement.scrollHeight
        : (root as HTMLElement).scrollHeight;
    if (total - height < 1) return undefined;
    if (top <= 0) return "previous";
    if (top + height >= total - 1) return "next";
    return undefined;
  }

  // Wheel, touch and paging keys scroll a page at a time, as before; Home and
  // End jump like a dragged scrollbar. Scrolls they set off can run on (smooth
  // and momentum scrolling), so they count for a moment after the input.
  onManual = (event: Event) => {
    if (
      event instanceof KeyboardEvent &&
      (event.key === "Home" || event.key === "End")
    )
      return;
    this.manualAt = performance.now() + 500;
  };

  // A press on the scroll root itself is on its scrollbar. Any other press
  // (a button that scrolls smoothly, a text selection) is not a drag.
  onPointerDown = (event: PointerEvent) => {
    const root = this.scrollRoot;
    const bar =
      root === window
        ? event.target === document.documentElement
        : event.target === root;
    if (!bar) this.manualAt = performance.now() + 1000;
  };

  // Jumps when a drag reaches an end with more pages beyond it. True while a
  // jump is under way, so the page-at-a-time load stays out of its way.
  jumpAtEdge() {
    if (this.jumped) return true;
    if (performance.now() < this.manualAt) return false;
    const edge = this.rootEdge;
    const { table } = this.props;
    if (
      !edge ||
      (edge === "previous" ? !table.hasPreviousPage : !table.hasNextPage)
    )
      return false;
    const bounds = this.element.current!.getBoundingClientRect();
    const root = this.scrollRoot;
    const viewport =
      root === window
        ? { top: 0, bottom: window.innerHeight }
        : (root as HTMLElement).getBoundingClientRect();
    if (bounds.bottom <= viewport.top || bounds.top >= viewport.bottom)
      return false;
    this.jumped = edge;
    void table.jump(edge).finally(() =>
      // A jump that failed or changed nothing must not hold off loading.
      requestAnimationFrame(() => {
        if (this.jumped === edge) this.jumped = undefined;
      }),
    );
    return true;
  }

  onScroll = () => {
    const next = this.scrollPosition;
    const delta = next - this.position;
    this.position = next;
    if (this.programmatic) {
      this.programmatic = false;
    } else if (this.jumpAtEdge()) {
      return;
    }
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
    for (const type of ["wheel", "touchmove", "keydown"])
      window.addEventListener(type, this.onManual, {
        capture: true,
        passive: true,
      });
    window.addEventListener("pointerdown", this.onPointerDown, true);
    this.observeEdges();
    if (this.props.localScroll) {
      this.headResize = new ResizeObserver(this.measureHead);
      this.headResize.observe(this.element.current!);
      const head = this.element.current!.querySelector("thead");
      if (head) this.headResize.observe(head);
      this.measureHead();
    }
  }

  // A table that scrolls in its own box starts its scrollbar below the column
  // names, which stick over the rows, or, without any, at the top of the first
  // row, below the Start of results chip (see .table-window-local in the CSS).
  measureHead = () => {
    const element = this.element.current;
    if (!element) return;
    const head = element.querySelector("thead");
    const row = element.querySelector<HTMLElement>("[data-table-row]");
    const top = head
      ? head.getBoundingClientRect().height
      : row
        ? row.getBoundingClientRect().top -
          element.getBoundingClientRect().top -
          element.clientTop +
          element.scrollTop
        : 0;
    const value = `${Math.max(0, Math.round(top))}px`;
    if (element.style.getPropertyValue("--table-head-height") !== value)
      element.style.setProperty("--table-head-height", value);
  };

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
    for (const type of ["wheel", "touchmove", "keydown"])
      window.removeEventListener(type, this.onManual, true);
    window.removeEventListener("pointerdown", this.onPointerDown, true);
    this.headResize?.disconnect();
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
      this.jumped = undefined;
      this.direction = undefined;
      this.autoArmed = false;
      if (this.props.localScroll) this.element.current!.scrollTop = 0;
      this.position = this.scrollPosition;
    } else if (
      this.jumped &&
      previous.table.data !== table.data &&
      table.pages.length === 1 &&
      (this.jumped === "previous" ? !table.hasPreviousPage : !table.hasNextPage)
    ) {
      // Show the first page from its top, or the last page down to its end.
      const edge = this.jumped;
      this.jumped = undefined;
      this.direction = undefined;
      this.autoArmed = false;
      const root = this.scrollRoot;
      const end =
        root === window
          ? document.documentElement.scrollHeight
          : (root as HTMLElement).scrollHeight;
      this.programmatic = true;
      root.scrollTo({
        top: edge === "previous" ? 0 : end,
        behavior: "instant",
      });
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
        if (Math.abs(delta) >= 1) this.programmatic = true;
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
    ) {
      this.observeEdges();
      if (this.props.localScroll) this.measureHead();
    } else if (previous.table.isFetching && !table.isFetching) {
      cancelAnimationFrame(this.frame);
      this.frame = requestAnimationFrame(this.maybeLoad);
    }
  }

  render() {
    return (
      <div
        ref={this.element}
        className={[
          this.props.className,
          this.props.localScroll && "table-window-local",
        ]
          .filter(Boolean)
          .join(" ")}
      >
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
