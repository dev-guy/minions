import React from "react";

export type LinkIconKind = "checkout" | "branch" | "ticket" | "pr" | "cycle";

// Checkout (repo) and PR glyphs are GitHub Octicons (MIT); the branch, ticket
// and cycle glyphs are Material Icons' call_split, local_activity and date_range
// (Apache 2.0).
// The branch glyph is a split arrow, not Octicons' git-branch, which looks like
// the PR glyph at icon size. The cycle glyph is a calendar, not circling arrows,
// which look like a refresh button.
const PATHS: Record<LinkIconKind, [string, string]> = {
  checkout: [
    "0 0 16 16",
    "M2 2.5A2.5 2.5 0 0 1 4.5 0h8.75a.75.75 0 0 1 .75.75v12.5a.75.75 0 0 1-.75.75h-2.5a.75.75 0 0 1 0-1.5h1.75v-2h-8a1 1 0 0 0-.714 1.7.75.75 0 1 1-1.072 1.05A2.495 2.495 0 0 1 2 11.5Zm10.5-1h-8a1 1 0 0 0-1 1v6.708A2.486 2.486 0 0 1 4.5 9h8ZM5 12.25a.25.25 0 0 1 .25-.25h3.5a.25.25 0 0 1 .25.25v3.25a.25.25 0 0 1-.4.2l-1.45-1.087a.249.249 0 0 0-.3 0L5.4 15.7a.25.25 0 0 1-.4-.2Z",
  ],
  branch: [
    "0 0 24 24",
    "M14 4l2.29 2.29-2.88 2.88 1.42 1.42 2.88-2.88L20 10V4zm-4 0H4v6l2.29-2.29 4.71 4.7V20h2v-8.41l-5.29-5.3z",
  ],
  pr: [
    "0 0 16 16",
    "M1.5 3.25a2.25 2.25 0 1 1 3 2.122v5.256a2.251 2.251 0 1 1-1.5 0V5.372A2.25 2.25 0 0 1 1.5 3.25Zm5.677-.177L9.573.677A.25.25 0 0 1 10 .854V2.5h1A2.5 2.5 0 0 1 13.5 5v5.628a2.251 2.251 0 1 1-1.5 0V5a1 1 0 0 0-1-1h-1v1.646a.25.25 0 0 1-.427.177L7.177 3.427a.25.25 0 0 1 0-.354ZM3.75 2.5a.75.75 0 1 0 0 1.5.75.75 0 0 0 0-1.5Zm0 9.5a.75.75 0 1 0 0 1.5.75.75 0 0 0 0-1.5Zm8.25.75a.75.75 0 1 0 1.5 0 .75.75 0 0 0-1.5 0Z",
  ],
  cycle: [
    "0 0 24 24",
    "M9 11H7v2h2v-2zm4 0h-2v2h2v-2zm4 0h-2v2h2v-2zm2-7h-1V2h-2v2H8V2H6v2H5c-1.11 0-1.99.9-1.99 2L3 20c0 1.1.89 2 2 2h14c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 16H5V9h14v11z",
  ],
  ticket: [
    "0 0 24 24",
    "M20 12c0-1.1.9-2 2-2V6c0-1.1-.9-2-2-2H4c-1.1 0-1.99.9-1.99 2v4c1.1 0 1.99.9 1.99 2s-.89 2-2 2v4c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2v-4c-1.1 0-2-.9-2-2zm-4.42 4.8L12 14.5l-3.58 2.3 1.08-4.12-3.29-2.69 4.24-.25L12 5.8l1.54 3.95 4.24.25-3.29 2.69 1.09 4.11z",
  ],
};

export function LinkIcon({ kind }: { kind: LinkIconKind }) {
  const [viewBox, d] = PATHS[kind];
  return (
    <svg
      className={`link-icon link-icon-${kind}`}
      viewBox={viewBox}
      aria-hidden="true"
    >
      <path fill="currentColor" d={d} />
    </svg>
  );
}

// The face of a button that adds a ticket. The button needs its own aria-label.
export function AddTicketIcon() {
  return (
    <span className="inline-flex items-center gap-1" aria-hidden="true">
      +
      <LinkIcon kind="ticket" />
    </span>
  );
}

// An item in a row of workspace links, led by its kind's icon.
export function IconLabeled({
  kind,
  children,
}: {
  kind: LinkIconKind;
  children: React.ReactNode;
}) {
  return (
    <span className="icon-labeled">
      <LinkIcon kind={kind} />
      {children}
    </span>
  );
}
