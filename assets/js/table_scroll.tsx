import React, { useLayoutEffect, useRef } from "react";
import type { TableWindow } from "./infinite_table";
import { TableRange, TableWindowScroll } from "./table_window";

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
    };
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
    <TableWindowScroll table={table} className="table-window">
      {content}
      <TableRange table={table} />
    </TableWindowScroll>
  ) : (
    content
  );
}
