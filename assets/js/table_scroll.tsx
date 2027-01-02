import React, { useLayoutEffect, useRef } from "react";
import type { TableWindow } from "./infinite_table";
import { TableRange, TableWindowScroll } from "./table_window";

// How many tables that scroll with the page are mounted.
let pageTables = 0;

export function TableScroll({
  children,
  table,
}: {
  children: React.ReactNode;
  table?: TableWindow;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const element = ref.current!;
    const resize = () => {
      const tableTop = element.getBoundingClientRect().top;
      const navigation = element
        .closest(".checkout-panel")
        ?.querySelector(".workspace-checkout-navigation");
      const shell = element.closest<HTMLElement>(".app-shell");
      const gap = shell
        ? parseFloat(getComputedStyle(shell).getPropertyValue("--panel-gap")) ||
          0
        : 0;
      const stickyBottom = Math.max(
        0,
        (shell?.querySelector(".topbar")?.getBoundingClientRect().bottom || 0) +
          gap,
        navigation?.getBoundingClientRect().bottom || 0,
        shell?.querySelector(".sticky-tab-bar")?.getBoundingClientRect()
          .bottom || 0,
      );
      const header = element.querySelector("thead");
      const headerHeight = header?.getBoundingClientRect().height || 0;
      element.style.setProperty(
        "--checkout-table-header-height",
        `${headerHeight}px`,
      );
      const offset = `${Math.min(
        Math.max(0, stickyBottom - tableTop),
        Math.max(0, element.clientHeight - headerHeight),
      )}px`;
      if (element.style.getPropertyValue("--table-header-offset") !== offset) {
        element.style.setProperty("--table-header-offset", offset);
      }
      // Row-wide controls, like the edge chips, center in the visible width.
      const width = `${element.clientWidth}px`;
      if (element.style.getPropertyValue("--table-scroll-width") !== width) {
        element.style.setProperty("--table-scroll-width", width);
      }
      // The page's scrollbar starts below the column names where they stick.
      const scrollTop = `${Math.round(stickyBottom + headerHeight)}px`;
      if (root.style.getPropertyValue("--page-scroll-top") !== scrollTop) {
        root.style.setProperty("--page-scroll-top", scrollTop);
      }
    };
    const root = document.documentElement;
    root.classList.add("page-table-scroll");
    pageTables += 1;
    const observer = new ResizeObserver(resize);
    observer.observe(element);
    const header = element.querySelector("thead");
    if (header) observer.observe(header);
    const content = element.closest(".content");
    for (const child of content?.children || []) observer.observe(child);
    for (const child of element.parentElement?.children || []) {
      if (child !== element) observer.observe(child);
    }
    resize();
    window.addEventListener("resize", resize);
    window.addEventListener("scroll", resize, true);
    return () => {
      pageTables -= 1;
      if (!pageTables) {
        root.classList.remove("page-table-scroll");
        root.style.removeProperty("--page-scroll-top");
      }
      observer.disconnect();
      window.removeEventListener("resize", resize);
      window.removeEventListener("scroll", resize, true);
    };
  }, []);
  const content = (
    <div ref={ref} className="table-scroll">
      {children}
    </div>
  );
  return table ? (
    <>
      <TableWindowScroll table={table} className="table-window">
        {content}
      </TableWindowScroll>
      {/* Outside the window, so it stays in view even while the table itself
          starts below the fold. */}
      <TableRange table={table} />
    </>
  ) : (
    content
  );
}
