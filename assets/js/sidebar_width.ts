import { useSyncExternalStore } from "react";

const storageKey = "minions.sidebar-width";

export const MIN_SIDEBAR_WIDTH = 220;
export const MAX_SIDEBAR_WIDTH = 640;

// `width` in whole pixels, within the range for a window `windowWidth` wide.
// The sidebar takes at most half of the window.
export function clampSidebarWidth(width: number, windowWidth: number) {
  return Math.round(
    Math.max(MIN_SIDEBAR_WIDTH, Math.min(width, maxSidebarWidth(windowWidth))),
  );
}

export function maxSidebarWidth(windowWidth: number) {
  return Math.max(
    MIN_SIDEBAR_WIDTH,
    Math.min(MAX_SIDEBAR_WIDTH, Math.floor(windowWidth / 2)),
  );
}

// The width chosen in this browser, or null for the stylesheet's default.
export function storedSidebarWidth(): number | null {
  try {
    const width = Number(localStorage.getItem(storageKey));
    return Number.isFinite(width) && width > 0 ? width : null;
  } catch {
    return null;
  }
}

export function storeSidebarWidth(width: number | null) {
  try {
    if (width === null) localStorage.removeItem(storageKey);
    else localStorage.setItem(storageKey, String(width));
  } catch {
    /* Resizing still works when browser storage is unavailable. */
  }
}

// The chosen width, shared by the drag handle and the reset button.
let chosen = storedSidebarWidth();
const listeners = new Set<() => void>();

export function useSidebarWidth() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => chosen,
  );
}

// null goes back to the stylesheet's default. Pass save: false while dragging,
// then store the width once it settles.
export function setSidebarWidth(
  width: number | null,
  { save = true }: { save?: boolean } = {},
) {
  chosen = width;
  if (save) storeSidebarWidth(width);
  listeners.forEach((listener) => listener());
}
