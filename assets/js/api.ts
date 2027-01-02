import { TABLE_PAGE_SIZE } from "./infinite_table";
import type { QueryClient } from "@tanstack/react-query";
import * as rpc from "./ash_rpc";
import type {
  CheckoutResourceSchema,
  InferResult,
  PrReportResourceSchema,
} from "./ash_types";
import { setTicketSystems } from "./linear_workspace";
import { harnessesKey, listHarnesses } from "./harnesses";
export { rpc };
export const headers = () => rpc.buildCSRFHeaders();
type RpcError = { message: string; vars?: Record<string, unknown> };
// Messages are templates, such as "Unknown field %{field}".
const errorMessage = ({ message, vars }: RpcError) =>
  message.replace(/%\{(\w+)\}/g, (placeholder, key) =>
    String(vars?.[key] ?? placeholder),
  );
export async function unwrap<T>(
  promise: Promise<
    { success: true; data: T } | { success: false; errors: RpcError[] }
  >,
): Promise<T> {
  const result = await promise;
  if (!result.success)
    throw new Error(result.errors.map(errorMessage).join("\n"));
  return result.data;
}
export async function loadDashboardReference() {
  const h = { headers: headers() };
  const [
    repositories,
    roots,
    integrations,
    ticketSystems,
    session,
    agentSettingRows,
    reviewCheckRows,
  ] = await Promise.all([
    unwrap(
      rpc.listRepositories({
        ...h,
        fields: ["id", "name", "remote", "githubLogin"],
      }),
    ),
    unwrap(
      rpc.listScanRoots({
        ...h,
        fields: ["id", "path", "enabled", "scan", "error", "scannedAt"],
      }),
    ),
    unwrap(
      rpc.listIntegrations({
        ...h,
        fields: ["id", "name", "status", "error", "syncedAt", "workspace"],
      }),
    ),
    unwrap(
      rpc.listTicketSystems({
        ...h,
        fields: ["id", "provider", "scope", "enabled"],
        sort: ["provider", "scope"],
      }),
    ),
    unwrap(rpc.userSession(h)),
    unwrap(
      rpc.listAgentSettings({
        ...h,
        fields: ["id", "profile", "model", "effort", { harness: ["key"] }],
      }),
    ),
    unwrap(
      rpc.listReviewCheckSettings({ ...h, fields: ["harness", "skillPath"] }),
    ),
  ]);
  // Each row is one harness's model and effort for one profile.
  const agentSettings = agentSettingRows.map((row) => ({
    id: row.id,
    harness: row.harness.key,
    profile: row.profile,
    model: row.model,
    effort: row.effort,
  }));
  // Which harness runs pull request assessments; a migration creates the row.
  const reviewCheck = reviewCheckRows[0] ?? null;
  setTicketSystems(ticketSystems);
  return {
    repositories,
    roots,
    integrations,
    ticketSystems,
    session,
    agentSettings,
    reviewCheck,
  };
}
const checkoutFields = [
  "id",
  "path",
  "title",
  "comment",
  "kind",
  "branch",
  "dirty",
  "localCommits",
  "upstreamGone",
  "available",
  "prUrl",
  "prNumber",
  "prTitle",
  "prError",
  "prReviewDecision",
  "prApprovals",
  "prApprovalSyncedAt",
  "repositoryId",
  "error",
  "observedAt",
  "lastTerminalUsedAt",
  "hasGit",
  "removedAt",
] as const;

const reportFields = [
  "id",
  "url",
  "prHealthCheckedAt",
  "prHealthHeadSha",
  "reviewCheckHasMergeConflicts",
  "reviewCheckChecksPassed",
  "reviewCheckFailedChecks",
  "reviewCheckStatus",
  "reviewCheckStartedAt",
  "reviewCheckText",
  "reviewCheckActionable",
  "reviewCheckReviewers",
  "reviewCheckError",
  "reviewCheckOutput",
  "reviewCheckedAt",
  "reviewCheckLogin",
  "reviewCheckHeadSha",
] as const;
export type Checkout = InferResult<
  CheckoutResourceSchema,
  typeof checkoutFields
> & { report?: PrReport | null };
export type PrReport = InferResult<PrReportResourceSchema, typeof reportFields>;

export async function loadWorkspace() {
  const h = { headers: headers() };
  const [checkouts, items, reservations, prs, recommendations] =
    await Promise.all([
      unwrap(
        rpc.listCheckouts({
          ...h,
          filter: { removedAt: { isNil: true } },
          fields: [
            "id",
            "path",
            "title",
            "comment",
            "kind",
            "branch",
            "dirty",
            "localCommits",
            "upstreamGone",
            "available",
            "prUrl",
            "prNumber",
            "prTitle",
            "prError",
            "prReviewDecision",
            "prApprovals",
            "prApprovalSyncedAt",
            "repositoryId",
            "error",
            "lastTerminalUsedAt",
            "hasGit",
            "removedAt",
          ],
        }),
      ),
      unwrap(
        rpc.listWorkItems({
          ...h,
          fields: [
            "id",
            "ticketId",
            {
              additionalTickets: [
                "id",
                "identifier",
                "teamKey",
                "ticketNumber",
                "linearId",
                { ticketSystem: ["id", "provider", "scope"] },
                "title",
                "description",
                "url",
                "linearStatus",
                "cycle",
                "archived",
                "assignee",
                "linearCreatedAt",
                "syncedAt",
              ],
            },
            "repositoryId",
            "status",
            "owner",
            "priority",
            "branch",
            "githubLogin",
            "testing",
            "preparation",
            "preparationError",
          ],
        }),
      ),
      unwrap(
        rpc.listReservations({
          ...h,
          fields: [
            "id",
            "checkoutId",
            "workItemId",
            "releasedAt",
            "insertedAt",
          ],
        }),
      ),
      unwrap(
        rpc.listPullRequests({
          ...h,
          fields: [
            "id",
            "workItemId",
            "number",
            "url",
            "title",
            "state",
            "draft",
            "headSha",
            "head",
            "reviewDecision",
            "syncedAt",
            "error",
          ],
        }),
      ),
      unwrap(rpc.recommendations(h)),
    ]);
  return { checkouts, items, reservations, prs, recommendations };
}
type TicketListOptions = {
  identifier?: string;
  linearStatus?: string;
  // "__none__" matches tickets without a cycle.
  cycles?: string[];
  archived?: boolean;
  teams?: string[];
  hasCheckout?: boolean;
  hasSession?: boolean;
  // Columns in precedence order; a leading "-" sorts descending.
  sort?: string[];
};
const ticketFields = [
  "id",
  "identifier",
  "teamKey",
  "ticketNumber",
  "linearId",
  { ticketSystem: ["id", "provider", "scope"] },
  "title",
  "description",
  "url",
  "linearStatus",
  "cycle",
  "cycleUrl",
  "archived",
  "assignee",
  "linearCreatedAt",
  "syncedAt",
] as const;

export function ticketListInput(search: string, options: TicketListOptions) {
  return {
    ...options,
    search: search.trim(),
    identifier: options.identifier?.trim() || undefined,
    linearStatus: options.linearStatus || undefined,
    teams: options.teams?.length
      ? [...new Set(options.teams)].sort()
      : undefined,
    cycles: options.cycles?.length
      ? [...new Set(options.cycles)].sort()
      : undefined,
    sort: options.sort?.length ? options.sort : undefined,
  };
}

export function loadTicketPage(
  offset: number,
  input: ReturnType<typeof ticketListInput>,
  signal: AbortSignal,
) {
  return unwrap(
    rpc.listTickets({
      headers: headers(),
      fetchOptions: { signal },
      fields: [...ticketFields],
      input,
      page: { limit: TABLE_PAGE_SIZE, offset, count: true },
    }),
  );
}

export async function loadTicketMetadata(signal: AbortSignal) {
  const config = { headers: headers(), fetchOptions: { signal } };
  const [statuses, teams, cycles, all] = await Promise.all([
    unwrap(rpc.ticketStatusOptions({ ...config, fields: ["linearStatus"] })),
    unwrap(rpc.ticketTeamOptions({ ...config, fields: ["teamKey"] })),
    unwrap(rpc.ticketCycleOptions({ ...config, fields: ["cycle"] })),
    unwrap(
      rpc.listTickets({
        ...config,
        fields: ["id"],
        input: {},
        page: { limit: 1, count: true },
      }),
    ),
  ]);
  return {
    total: all.count,
    teamOptions: teams.flatMap((ticket) =>
      ticket.teamKey ? [ticket.teamKey] : [],
    ),
    cycleOptions: cycles.flatMap((ticket) =>
      ticket.cycle ? [ticket.cycle] : [],
    ),
    linearStatuses: statuses.flatMap((ticket) =>
      ticket.linearStatus ? [ticket.linearStatus] : [],
    ),
  };
}

export function loadTicketsById(ids: string[], signal?: AbortSignal) {
  return unwrap(
    rpc.getTickets({
      headers: headers(),
      fetchOptions: { signal },
      fields: [...ticketFields],
      filter: { id: { in: ids } },
    }),
  );
}

export async function loadHistory(workItemIds: string[]) {
  const h = { headers: headers() };
  const [cycles, events] = await Promise.all([
    unwrap(
      rpc.listReviewCycles({
        ...h,
        filter: { workItemId: { in: workItemIds } },
        fields: [
          "id",
          "workItemId",
          "sequence",
          "expectedReviewers",
          "manualReviews",
          "insertedAt",
          "completedAt",
        ],
      }),
    ),
    unwrap(
      rpc.listWorkflowEvents({
        ...h,
        filter: { workItemId: { in: workItemIds } },
        fields: [
          "id",
          "workItemId",
          "kind",
          "previousStatus",
          "newStatus",
          "source",
          "actor",
          "rationale",
          "evidence",
          "insertedAt",
        ],
        sort: "-insertedAt",
      }),
    ),
  ]);
  return { cycles, events };
}
export async function loadDashboard(
  cache: QueryClient,
  { historyItemIds }: { historyItemIds: string[] },
) {
  // The New session menus and agent labels read the harness list.
  void cache.prefetchQuery({
    queryKey: harnessesKey,
    queryFn: listHarnesses,
    staleTime: Infinity,
  });
  const [reference, workspace] = await Promise.all([
    cache.fetchQuery({
      queryKey: ["dashboard", "reference"],
      queryFn: loadDashboardReference,
      staleTime: Infinity,
      gcTime: Infinity,
    }),
    cache.fetchQuery({
      queryKey: ["dashboard", "workspace"],
      queryFn: loadWorkspace,
      staleTime: 0,
    }),
  ]);
  const {
    repositories,
    roots,
    integrations,
    ticketSystems,
    session,
    agentSettings,
    reviewCheck,
  } = reference;
  const { checkouts, items, reservations, prs, recommendations } = workspace;
  const { cycles, events } = historyItemIds.length
    ? await cache.fetchQuery({
        queryKey: ["dashboard", "history", historyItemIds],
        queryFn: () => loadHistory(historyItemIds),
        staleTime: 30_000,
      })
    : { cycles: [], events: [] };

  const ticketIds = [
    ...new Set([
      ...items.flatMap((item) => [
        item.ticketId,
        ...item.additionalTickets.map((ticket) => ticket.id),
      ]),
    ]),
  ];
  const tickets = ticketIds.length ? await loadTicketsById(ticketIds) : [];
  return {
    tickets,
    repositories,
    checkouts: checkouts.filter((checkout) => !checkout.removedAt),
    items,
    reservations,
    prs,
    cycles,
    events,
    roots,
    integrations,
    ticketSystems,
    recommendations,
    session,
    agentSettings,
    reviewCheck,
  };
}
export type Dashboard = Awaited<ReturnType<typeof loadDashboard>>;
export type Ticket = Dashboard["tickets"][number];
export type WorkItem = Dashboard["items"][number];

// The ticket a checkout is reserved for, or null when it's free.
export function reservationTicket(
  dashboard: Pick<Dashboard, "reservations" | "items" | "tickets">,
  checkoutId: string,
) {
  const reservation = dashboard.reservations.find(
    (r) => r.checkoutId === checkoutId && !r.releasedAt,
  );
  if (!reservation) return null;
  const item = dashboard.items.find((i) => i.id === reservation.workItemId);
  return (
    dashboard.tickets.find((t) => t.id === item?.ticketId)?.identifier ??
    "another work item"
  );
}
// A work item's or checkout's view of its PR's report. `id` is the subject's, so
// DOM ids stay unique; the URL fields say which PR the report describes.
export type ReviewSubject = Partial<Omit<PrReport, "id" | "url">> & {
  id: string;
  reviewCheckPrUrl?: string | null;
  prHealthPrUrl?: string | null;
};
export function reviewSubject(id: string, report?: PrReport): ReviewSubject {
  return {
    ...report,
    id,
    reviewCheckPrUrl: report?.url ?? null,
    prHealthPrUrl: report?.url ?? null,
  };
}
