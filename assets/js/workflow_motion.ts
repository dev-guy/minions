// Keep transient cues tied to observed changes, not persisted history.
export type PlanMotionRow = {
  id: string;
  ticketId: string;
  repositoryId: string;
  repository: string | null;
  identifier: string | null;
  workItem: { status: string; checkoutId: string | null } | null;
};

const working = (row: PlanMotionRow) =>
  row.workItem?.checkoutId && row.workItem.status === "in_development";

// Keep at most one unambiguous recent source per target ticket. The window
// bridges separate polls, but does not link unrelated work hours later.
export type RepoHandoffHistory = Map<
  string,
  { rowId: string | null; until: number }
>;

export function repoHandoff(
  previous: PlanMotionRow[],
  current: PlanMotionRow[],
  recent: RepoHandoffHistory = new Map(),
  now = Date.now(),
) {
  const before = new Map(previous.map((row) => [row.id, row]));
  const tickets = new Map<string, PlanMotionRow[]>();
  for (const row of current) {
    const siblings = tickets.get(row.ticketId) ?? [];
    siblings.push(row);
    tickets.set(row.ticketId, siblings);
  }
  for (const [ticket, source] of recent) {
    if (source.until <= now || !tickets.has(ticket)) recent.delete(ticket);
  }
  let handoff: { from: PlanMotionRow; to: PlanMotionRow } | undefined;
  for (const [ticket, siblings] of tickets) {
    const stopped = siblings.filter((row) => {
      const prior = before.get(row.id);
      return prior?.ticketId === ticket && working(prior) && !working(row);
    });
    if (stopped.length) {
      const source = recent.get(ticket);
      const rowId =
        stopped.length === 1 && (!source || source.rowId === stopped[0].id)
          ? stopped[0].id
          : null;
      recent.set(ticket, { rowId, until: now + 120_000 });
    }
    const started = siblings.filter((row) => {
      const prior = before.get(row.id);
      return prior?.ticketId === ticket && !working(prior) && working(row);
    });
    if (!started.length) continue;
    const sourceId = recent.get(ticket)?.rowId;
    recent.delete(ticket);
    if (started.length !== 1 || siblings.filter(working).length !== 1) continue;
    const from = siblings.find((row) => row.id === sourceId && !working(row));
    const to = started[0];
    if (
      from?.repository &&
      to.repository &&
      from.repositoryId !== to.repositoryId
    ) {
      handoff ??= { from, to };
    }
  }
  return handoff;
}

const pendingResumes = new Map<string, number>();

export function expectResumedTerminal(sessionId: string, now = Date.now()) {
  for (const [id, expires] of pendingResumes) {
    if (expires <= now) pendingResumes.delete(id);
  }
  pendingResumes.set(sessionId, now + 30_000);
}

export function consumeResumedTerminal(sessionId: string, now = Date.now()) {
  const expires = pendingResumes.get(sessionId);
  pendingResumes.delete(sessionId);
  return expires !== undefined && expires > now;
}

export function newlyArrived<T extends { id: string }>(
  known: Set<string> | undefined,
  items: T[] | undefined,
) {
  if (!items) return { known, arrived: [] as T[] };
  const next = known ?? new Set(items.map(({ id }) => id));
  const arrived = items.filter(({ id }) => !next.has(id));
  for (const { id } of arrived) next.add(id);
  return { known: next, arrived };
}
