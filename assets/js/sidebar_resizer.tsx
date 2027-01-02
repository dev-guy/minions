import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { IconButton } from "./icon_button";
import {
  MIN_SIDEBAR_WIDTH,
  clampSidebarWidth,
  maxSidebarWidth,
  setSidebarWidth,
  useSidebarWidth,
} from "./sidebar_width";

const KEY_STEP = 16;

// The drag handle on the sidebar's right edge. Drag it, or focus it and use the
// arrow keys; double-clicking restores the default width.
export function SidebarResizer({ sidebarId }: { sidebarId: string }) {
  // null is the stylesheet's default, which depends on the window's width.
  const width = useSidebarWidth();
  const [windowWidth, setWindowWidth] = useState(window.innerWidth);
  const [shownWidth, setShownWidth] = useState(MIN_SIDEBAR_WIDTH);
  const [dragging, setDragging] = useState(false);
  const drag = useRef<{ grip: number; width: number | null } | null>(null);

  useEffect(() => {
    const update = () => setWindowWidth(window.innerWidth);
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);
  // On the root, since overlays outside the shell are placed by it too.
  useLayoutEffect(() => {
    const root = document.documentElement;
    if (width === null) root.style.removeProperty("--sidebar-width");
    else
      root.style.setProperty(
        "--sidebar-width",
        `${clampSidebarWidth(width, windowWidth)}px`,
      );
    setShownWidth(sidebarWidth(sidebarId));
  }, [sidebarId, width, windowWidth]);

  const stop = () => {
    if (!drag.current) return;
    // A press that never moved leaves the width as it was.
    if (drag.current.width !== null) setSidebarWidth(drag.current.width);
    drag.current = null;
    setDragging(false);
  };
  return (
    <div
      id="sidebar-resizer"
      className="sidebar-resizer"
      role="separator"
      aria-orientation="vertical"
      aria-label="Resize sidebar"
      aria-controls={sidebarId}
      aria-valuenow={shownWidth}
      aria-valuemin={MIN_SIDEBAR_WIDTH}
      aria-valuemax={maxSidebarWidth(windowWidth)}
      tabIndex={0}
      title="Drag to resize; double-click to reset"
      data-dragging={dragging || undefined}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        // Keeps focus where it was and selects no text.
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = {
          grip: event.clientX - sidebarWidth(sidebarId),
          width: null,
        };
        setDragging(true);
      }}
      onPointerMove={(event) => {
        if (!drag.current) return;
        const next = clampSidebarWidth(
          event.clientX - drag.current.grip,
          window.innerWidth,
        );
        if (next === (drag.current.width ?? sidebarWidth(sidebarId))) return;
        drag.current.width = next;
        setSidebarWidth(next, { save: false });
      }}
      onPointerUp={stop}
      onLostPointerCapture={stop}
      onDoubleClick={() => setSidebarWidth(null)}
      onKeyDown={(event) => {
        const now = sidebarWidth(sidebarId);
        const next = {
          ArrowLeft: now - KEY_STEP,
          ArrowRight: now + KEY_STEP,
          Home: MIN_SIDEBAR_WIDTH,
          End: maxSidebarWidth(window.innerWidth),
        }[event.key];
        if (next === undefined) return;
        event.preventDefault();
        setSidebarWidth(clampSidebarWidth(next, window.innerWidth));
      }}
    />
  );
}

// Restores the default width; shown only while another one is chosen.
export function SidebarResetButton() {
  if (useSidebarWidth() === null) return null;
  return (
    <span className="sidebar-reset">
      <IconButton
        id="sidebar-reset-width"
        icon="hero-arrow-uturn-left"
        label="Reset sidebar width"
        plain
        onClick={() => setSidebarWidth(null)}
      />
    </span>
  );
}

function sidebarWidth(id: string) {
  return document.getElementById(id)?.offsetWidth ?? MIN_SIDEBAR_WIDTH;
}
