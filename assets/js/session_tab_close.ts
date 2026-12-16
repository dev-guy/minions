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
