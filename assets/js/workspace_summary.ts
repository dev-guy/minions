export const summaryCategories = [
  { key: "testing", label: "Awaiting testing" },
  { key: "approval", label: "Need tool approval" },
  { key: "development", label: "In development" },
] as const;

export type SummaryCategory = (typeof summaryCategories)[number]["key"];

type Approval = {
  kind: string;
  sessionId: string | null;
  closedAt: string | null;
};

type Run = {
  session_id: string;
  checkout_id: string;
  status: string;
  closed: boolean;
};

type Readable = Omit<Approval, "kind"> & { seenAt: string | null };

const isUnread = (item: Readable) => !item.seenAt && !item.closedAt;

// Sessions with an open inbox item of any kind that hasn't been read.
export function unreadSessionIds(inbox: readonly Readable[]) {
  return new Set(
    inbox.flatMap((item) =>
      item.sessionId && isUnread(item) ? [item.sessionId] : [],
    ),
  );
}

export function unreadSessionItems<T extends Readable>(
  inbox: readonly T[],
  sessionId: string,
) {
  return inbox.filter((item) => item.sessionId === sessionId && isUnread(item));
}

export function approvalSessionIds(inbox: readonly Approval[]) {
  return new Set(
    inbox.flatMap((item) =>
      item.kind === "approval_requested" && item.sessionId && !item.closedAt
        ? [item.sessionId]
        : [],
    ),
  );
}

// A read item still needs action until it is closed. Scope approvals to a
// running agent in the current session snapshot, not shells or old launches.
export function pendingToolApprovalCheckouts(
  inbox: readonly Approval[],
  runs: readonly Run[],
) {
  const waiting = approvalSessionIds(inbox);
  return new Set(
    runs.flatMap((run) =>
      !run.closed && run.status === "running" && waiting.has(run.session_id)
        ? [run.checkout_id]
        : [],
    ),
  );
}

export function workspaceSummary(
  rows: readonly { id: string; status?: string }[],
  approvals: ReadonlySet<string> | undefined,
) {
  const result: Record<SummaryCategory, Set<string>> = {
    testing: new Set(),
    approval: new Set(),
    development: new Set(),
  };
  for (const row of rows) {
    if (row.status === "awaiting_testing") result.testing.add(row.id);
    if (row.status === "in_development") result.development.add(row.id);
    if (approvals?.has(row.id)) result.approval.add(row.id);
  }
  return result;
}
