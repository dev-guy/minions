// The 1-based page a typed number lands on, kept within 1..pages.
export function clampPage(value: number, pages: number) {
  if (!Number.isFinite(value)) return 1;
  return Math.min(Math.max(1, Math.trunc(value)), Math.max(1, pages));
}
