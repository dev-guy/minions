// The tab to select after closing one: its right neighbour, else its left.
// Tabs are matched by key, since the session objects are rebuilt each render
// and the one being closed may come from an earlier render.
export function tabAfterClosing<T>(
  tabs: readonly T[],
  closing: string,
  key: (tab: T) => string,
): T | undefined {
  const index = tabs.findIndex((tab) => key(tab) === closing);
  if (index < 0) return undefined;
  return tabs[index + 1] ?? tabs[index - 1];
}

// Where to put a dialog so it hangs under its tab, in viewport pixels. It moves
// left to stay in the panel, and up if the window is too short.
export function dialogUnderTab(
  tab: { left: number; bottom: number },
  panel: { left: number; right: number },
  dialog: { width: number; height: number },
  windowHeight: number,
) {
  const gap = 6;
  const edge = 16;
  return {
    left: Math.max(panel.left, Math.min(tab.left, panel.right - dialog.width)),
    top: Math.max(
      edge,
      Math.min(tab.bottom + gap, windowHeight - dialog.height - edge),
    ),
  };
}
