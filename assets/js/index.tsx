import { DASHBOARD_ACTOR_CHANGED } from "./csrf_refresh";
import { ticketSystems } from "./linear_workspace";
import { SearchSystemsFilter, useSearchSystems } from "./ticket_systems";
import { ticketSystemLabel, type TicketSystem } from "./ticket_reference";
import {
  WorkspaceChoiceFilter,
  WorkspaceSearchFilter,
  WorkspaceSelectFilter,
  type WorkspaceFilterProps,
  WorkspaceMultiSelectFilter,
  WorkspaceComboboxFilter,
  hasSession,
  SessionsFilter,
} from "./choice_filter";
import { TicketWorkspace } from "./ticket_workspace";
import { appName } from "./app_name";
import { scrollToWorkspaceCheckout } from "./workspace_scroll";
import { statusLabels } from "./work_item_status";
import { RowCount } from "./row_count";
import { DIRECTORY_TABS, DirectoriesView } from "./directories";
import { ScanRootPicker } from "./scan_root_picker";
import { SidebarResetButton, SidebarResizer } from "./sidebar_resizer";
import {
  SessionNavButton,
  RecentSessionLinks,
  SESSIONS_NAV_HINT,
  TerminalHistoryMenu,
  TerminalHistoryProvider,
} from "./terminal_history_menu";
import {
  closeSessionPanels,
  sessionReturnPath,
  useSessionPanelOpen,
} from "./session_panel";
import {
  useSessionSnapshot,
  hasActiveSessions,
  workspaceSessionsKey,
} from "./workspace_sessions";
import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { IconButton } from "./icon_button";
import { createRoot } from "react-dom/client";
import { setIdleTimeoutMinutes, startIdleLogout } from "./idle_logout";
import {
  SessionSettings,
  formatMinutes,
  idleTimeoutOptions,
  idleTimeoutWarning,
} from "./session_settings";
import { ElapsedTime } from "./elapsed_time";
import { RefreshButton } from "./refresh_button";
import {
  toggleCheckoutSort,
  type ColumnSort,
  type CheckoutSort,
  type SortKey,
} from "./checkout_sort";
import { AgentActions } from "./agent_actions";
import { useHarnesses } from "./harnesses";
import { useSkillDefinitions } from "./skills";
import { HarnessIcon } from "./harness_icon";
import { SessionHarnessIcon } from "./session_harness_icon";
import { openSessionLabel } from "./workspace_session_switcher";
import { TmuxSessions } from "./tmux_sessions";
import { BranchName } from "./branch_name";
import { githubRepositoryUrl } from "./github_links";
import { AddTicketIcon, IconLabeled, LinkIcon } from "./link_icons";
import {
  CopyIconButton,
  CheckoutPath,
  CHECKOUTS_ROW_HINT,
  SHOW_CHECKOUT_ROW,
  WORKSPACE_ROW_HINT,
  isScanRoot,
  openCheckoutRow,
} from "./checkout_path";
import { PromptSettings } from "./prompt_settings";
import { SkillSettings } from "./skill_settings";
import { DocumentsView } from "./documents";
import { PLAN_TABS, PlanView, usePlan } from "./plans";
import { PlansList } from "./plans_list";
import { useStoredFilter } from "./use_stored_filter";
import { ReserveExisting } from "./reserve_existing";
import { ShowReservedDialog } from "./show_reserved_dialog";
import { ReminderAlerts, RemindersButton } from "./reminders";
import { AgentInbox, useInboxAttentionSnapshot } from "./agent_inbox";
import { WorkspaceSummaryStrip } from "./workspace_summary_strip";
import {
  pendingToolApprovalCheckouts,
  type SummaryCategory,
} from "./workspace_summary";
import { TerminalSettings } from "./terminal_settings";
import { RefreshIntervals, useRefreshSettings } from "./refresh_settings";
import { AgentAccessSettings } from "./agent_access_settings";
import { InboxSettings } from "./inbox_settings";
import { GeneralSettings, useGeneralSettings } from "./general_settings";
import { ModelSettings } from "./model_settings";
import { PrAssessmentSettings } from "./pr_assessment_settings";
import { HarnessSettings } from "./harness_settings";
import {
  GithubIdentitySelect,
  RepositoryIdentities,
} from "./github_identities";
import { TmuxSettings } from "./tmux_settings";
import { PullRequestLink } from "./pull_request_link";
import { CycleLink } from "./cycle_link";
import { TicketLink } from "./ticket_link";
import { TicketDescriptionButton } from "./ticket_description_button";
import { BrandMark } from "./brand_mark";
import {
  WorkspaceContextHeader,
  type WorkspaceContext,
} from "./workspace_context";
import { TableScroll } from "./table_scroll";
import { TABLE_PAGE_SIZE, useInfiniteTable } from "./infinite_table";
import {
  TableEdge,
  TableLoadState,
  TableRange,
  TableWindowScroll,
} from "./table_window";
import { dashboardActor } from "./dashboard_actor";
import {
  filterValues,
  useCheckoutTable,
  type CheckoutTableRow,
} from "./checkout_table";
import { CommentViewer, CheckoutCommentCell } from "./rich_comment";
import { JumpToFilters } from "./jump_to_filters";
import { FilterCountChip } from "./filter_count_chip";
import { useTopBarPopup } from "./top_bar_popups";
import {
  DEFAULT_SETTINGS_TAB,
  checkoutRowPath,
  parseSessionPath,
  redirectLegacyLocation,
  ticketRowPath,
  SHOW_NOTICE,
  followLink,
  modifiedClick,
  navigate,
  parseDocumentPath,
  parseLocalFilePath,
  parseRoute,
  pullRequestRowPath,
  routePath,
  useLocationPath,
  type DirectoriesTab,
  type Route,
  type TicketsTab,
  type View,
} from "./routes";
import { formatDate, formatDateTime } from "./dates";
// Loaded on first open, so Markdown rendering stays out of the main bundle.
const UserGuide = React.lazy(() => import("./user_guide"));
const TicketDescription = React.lazy(() => import("./ticket_description"));
const MarkdownFileView = React.lazy(() =>
  import("./markdown_file").then((module) => ({
    default: module.MarkdownFileView,
  })),
);
const JsonFileView = React.lazy(() =>
  import("./json_file").then((module) => ({ default: module.JsonFileView })),
);
import {
  QueryClient,
  QueryClientProvider,
  keepPreviousData,
  useQueries,
  useQuery,
  useQueryClient,
  useMutation,
  useIsMutating,
} from "@tanstack/react-query";
import {
  rpc,
  headers,
  unwrap,
  loadDashboard,
  type Dashboard,
  type Checkout,
  type Ticket,
  type WorkItem,
  type ReviewSubject,
  reviewSubject,
  loadTicketMetadata,
  loadTicketPage,
  loadTicketsById,
  ticketListInput,
} from "./api";

// Longer ticket names in the tickets table end in an ellipsis.
const TICKET_NAME_MAX_LENGTH = 100;

const priorities = [
  { value: 0, label: "No priority" },
  { value: 1, label: "P1 · Urgent" },
  { value: 2, label: "P2 · High" },
  { value: 3, label: "P3 · Medium" },
  { value: 4, label: "P4 · Low" },
];
const labels = statusLabels;
const historyStatusLabel = (status?: string | null) =>
  status === "waiting_for_approval"
    ? "Waiting for approval (removed)"
    : labels[status || ""] || status;
// A stored name such as "status_changed" as words: "Status changed".
const sentence = (value: string) => {
  const words = value.replaceAll("_", " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
};
const date = (value?: string | null) =>
  value ? formatDateTime(value) : "Not synced yet";
function Badge({
  children,
  tone = "neutral",
  className = "",
  ...props
}: React.ComponentPropsWithoutRef<"span"> & {
  tone?: string;
}) {
  return (
    <span {...props} className={`badge badge-${tone} ${className}`}>
      {children}
    </span>
  );
}
function External({
  href,
  children,
}: {
  href?: string | null;
  children: React.ReactNode;
}) {
  return href?.startsWith("https://") ? (
    <a href={href} target="_blank" rel="noreferrer">
      {children} ↗
    </a>
  ) : (
    <span>{children}</span>
  );
}
function Copy({
  text,
  iconOnly = false,
  label = "Copy text",
  id,
}: {
  text: string;
  iconOnly?: boolean;
  label?: string;
  id?: string;
}) {
  const [state, setState] = useState("Copy");
  return (
    <button
      type="button"
      id={id}
      className={`quiet small${iconOnly ? " pr-copy-button" : ""}`}
      aria-label={label}
      title={state === "Copy" ? label : state}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setState("Copied");
        } catch {
          setState("Select and copy");
        }
      }}
    >
      {iconOnly ? (
        <>
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            aria-hidden="true"
          >
            {state === "Copied" ? (
              <path d="m5 13 4 4L19 7" />
            ) : (
              <>
                <rect x="8" y="8" width="12" height="13" rx="2" />
                <path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3" />
              </>
            )}
          </svg>
          <span
            className={state === "Select and copy" ? "" : "pr-copy-status"}
            role="status"
          >
            {state === "Copy" ? "" : state}
          </span>
        </>
      ) : (
        state
      )}
    </button>
  );
}
function knownGitFilter(filter: string) {
  return filter
    .split(",")
    .filter((value) =>
      gitStatusFilterOptions.some((option) => option.value === value),
    )
    .join(",");
}
function GitStatus({ checkout }: { checkout: CheckoutTableRow }) {
  if (!checkout.available) return <span className="muted">Unavailable</span>;
  if (!checkout.repositoryId) return <span className="muted">No Git</span>;
  const statuses = checkout.gitStatuses ?? [];
  if (statuses.includes("clean")) return <Badge tone="green">Clean</Badge>;
  return (
    <div className="stack-tight">
      {statuses.includes("uncommitted") && (
        <Badge tone="red">Uncommitted changes</Badge>
      )}
      {statuses.includes("gone") && (
        <Badge
          tone="neutral"
          title="This branch's remote branch was deleted, usually after its PR merged"
        >
          Remote branch deleted
        </Badge>
      )}
      {statuses.includes("local") && (
        <Badge
          tone="amber"
          title={`${checkout.localCommits} commit${checkout.localCommits === 1 ? "" : "s"} not on any remote branch`}
        >
          Local commits · {checkout.localCommits}
        </Badge>
      )}
    </div>
  );
}
type PullRequestSortKey =
  | "number"
  | "title"
  | "checkout"
  | "branch"
  | "gitStatus"
  | "status"
  | "ticket"
  | "repository"
  | "approval"
  | "checks"
  | "conflicts";
type TicketSortKey =
  | "identifier"
  | "archived"
  | "title"
  | "checkout"
  | "workflow_status"
  | "linear_status"
  | "assignee"
  | "cycle"
  | "linear_created_at";
function checkoutPrApproved(checkout: Dashboard["checkouts"][number]) {
  return (
    !!checkout.prUrl &&
    !checkout.prError &&
    !!checkout.prApprovalSyncedAt &&
    (checkout.prReviewDecision === "APPROVED" ||
      (!checkout.prReviewDecision && checkout.prApprovals.length > 0))
  );
}

function PRApproval({
  checkout,
  reviewCheck,
}: {
  checkout: CheckoutTableRow;
  reviewCheck?: ReviewSubject;
}) {
  if (checkout.prError)
    return <span className="muted">Review status unavailable</span>;
  if (!checkout.prUrl) return null;
  if (!checkout.prApprovalSyncedAt)
    return <span className="muted">Not synced yet</span>;
  const decision = checkout.prReviewDecision;
  const state = checkout.approvalState;
  const tone =
    state === "approved"
      ? "clear"
      : state === "changes"
        ? "blocked"
        : "unknown";
  const label =
    state === "approved"
      ? "Approved"
      : state === "changes"
        ? "Changes requested"
        : state === "awaiting"
          ? "Awaiting approval"
          : "Not approved";
  return (
    <div className="stack-tight" id={`pr-approval-${checkout.id}`}>
      <span
        className={`review-indicator review-indicator-${tone}`}
        title={`GitHub reviews checked ${date(checkout.prApprovalSyncedAt)}`}
      >
        {label}
      </span>
      {decision === "CHANGES_REQUESTED" &&
        reviewCheck?.reviewCheckActionable === false && (
          <small className="review-reconciliation-summary">
            Reassess PR recommended
          </small>
        )}
    </div>
  );
}
function reviewSnapshotStale(
  item: ReviewSubject,
  prUrl?: string | null,
  headSha?: string | null,
) {
  return (
    !!item.reviewCheckText &&
    (!prUrl ||
      item.reviewCheckPrUrl?.toLowerCase() !== prUrl.toLowerCase() ||
      !!(headSha && item.reviewCheckHeadSha !== headSha))
  );
}

// The PR status filter's choices; several can be chosen, and a PR matching
// any of them is shown. Approved means Open and Draft PRs that GitHub reports
// as approved.
const prStatusFilterOptions = [
  "Open",
  "Draft",
  "Approved",
  "Merged",
  "Closed",
  "Unknown",
  "No PR",
].map((label) => ({
  value: label,
  label,
  title:
    label === "Approved"
      ? "Show open PRs that are approved"
      : label === "No PR"
        ? "Show checkouts without a PR"
        : `Show ${label.toLowerCase()} PRs`,
}));
function knownPrStatusFilter(filter: string) {
  return filter
    .split(",")
    .filter((value) =>
      prStatusFilterOptions.some((option) => option.value === value),
    )
    .join(",");
}
function PRStatus({ label }: { label: string }) {
  const tone = label === "Merged" || label === "Open" ? "clear" : "unknown";
  return (
    <span className={`review-indicator review-indicator-${tone}`}>{label}</span>
  );
}

function MergeConflicts({
  item,
  prUrl,
  headSha,
  prState,
}: {
  item?: ReviewSubject;
  prUrl?: string | null;
  headSha?: string | null;
  prState?: string | null;
}) {
  if (prState === "MERGED")
    return <span className="muted">Not applicable. PR is merged.</span>;

  const value = item?.reviewCheckHasMergeConflicts;
  const known = typeof value === "boolean";
  const previous = checksSnapshotPrevious(item, prUrl, headSha);
  const current = hasMergeConflicts(item, prUrl, headSha, prState) !== null;
  const tone = !current ? "unknown" : value ? "blocked" : "clear";
  return (
    <div
      className="stack-tight"
      id={item ? `merge-conflicts-${item.id}` : undefined}
      title={
        item?.prHealthCheckedAt
          ? `GitHub snapshot checked ${date(item.prHealthCheckedAt)}`
          : "Merge conflicts have not been checked by GitHub."
      }
    >
      <span className={`review-indicator review-indicator-${tone}`}>
        {current && value && <span aria-hidden="true">⚑</span>}
        {current ? (value ? "Yes" : "No") : "Unknown"}
      </span>
      {known && previous && (
        <small className="muted">Previous check: {value ? "Yes" : "No"}</small>
      )}
    </div>
  );
}

// True or false from a current snapshot of an unmerged PR; null otherwise.
function hasMergeConflicts(
  item: ReviewSubject | undefined,
  prUrl?: string | null,
  headSha?: string | null,
  prState?: string | null,
) {
  const value = item?.reviewCheckHasMergeConflicts;
  return prState !== "MERGED" &&
    typeof value === "boolean" &&
    !checksSnapshotPrevious(item, prUrl, headSha)
    ? value
    : null;
}
// Whether the PR health snapshot is for this PR and head commit.
function checksSnapshotPrevious(
  item: ReviewSubject | undefined,
  prUrl?: string | null,
  headSha?: string | null,
) {
  return (
    !!item &&
    (!item.prHealthCheckedAt ||
      (!!prUrl && item.prHealthPrUrl?.toLowerCase() !== prUrl.toLowerCase()) ||
      (!!headSha && item.prHealthHeadSha !== headSha))
  );
}
// True or false from a current snapshot; null when pending or unknown.
function checksPassed(
  item: ReviewSubject | undefined,
  prUrl?: string | null,
  headSha?: string | null,
) {
  const value = item?.reviewCheckChecksPassed;
  return typeof value === "boolean" &&
    !checksSnapshotPrevious(item, prUrl, headSha)
    ? value
    : null;
}
function ChecksPassed({
  item,
  prUrl,
  headSha,
}: {
  item?: ReviewSubject;
  prUrl?: string | null;
  headSha?: string | null;
}) {
  const value = item?.reviewCheckChecksPassed;
  const known = typeof value === "boolean";
  const previous = checksSnapshotPrevious(item, prUrl, headSha);
  const current = checksPassed(item, prUrl, headSha) !== null;
  const tone = !current ? "unknown" : value ? "clear" : "blocked";

  return (
    <div
      className="stack-tight"
      id={item ? `checks-passed-${item.id}` : undefined}
      title={
        item?.prHealthCheckedAt
          ? `PR health snapshot checked ${date(item.prHealthCheckedAt)}`
          : "Checks have not been assessed."
      }
    >
      <span
        className={`review-indicator review-indicator-${tone}`}
        title={item?.reviewCheckFailedChecks?.join(", ")}
      >
        {current && !value && <span aria-hidden="true">⚑</span>}
        {current ? (value ? "Yes" : "No") : "Pending or unknown"}
      </span>
      {current && !value && !!item?.reviewCheckFailedChecks?.length && (
        <ul
          id={`failed-checks-${item.id}`}
          className="list-none space-y-1 p-0 text-xs break-words"
          aria-label="Failed checks"
        >
          {item.reviewCheckFailedChecks.map((name, index) => (
            <li key={index}>{name}</li>
          ))}
        </ul>
      )}
      {known && previous && (
        <small className="muted">Previous check: {value ? "Yes" : "No"}</small>
      )}
    </div>
  );
}

function ApprovedBy({
  checkout,
}: {
  checkout: Dashboard["checkouts"][number];
}) {
  if (checkout.prError)
    return <span className="muted">Approvals unavailable</span>;
  if (!checkout.prUrl) return null;
  if (!checkout.prApprovalSyncedAt)
    return <span className="muted">Not synced yet</span>;

  const approvals = checkout.prApprovals as {
    login: string;
    approved_at: string | null;
  }[];

  return (
    <div
      className="stack-tight"
      id={`approved-by-${checkout.id}`}
      title={`GitHub approvals checked ${date(checkout.prApprovalSyncedAt)}`}
    >
      {approvals.length === 0 ? (
        <span className="muted">No current approvals</span>
      ) : (
        <ul className="confirmed-reviewers">
          {approvals.map((approval) => (
            <li key={approval.login.toLowerCase()}>
              <External
                href={
                  approval.login === "Deleted user"
                    ? null
                    : `https://github.com/${encodeURIComponent(approval.login)}`
                }
              >
                {approval.login}
              </External>
              <small className="muted">
                {approval.approved_at ? (
                  <time dateTime={approval.approved_at}>
                    {date(approval.approved_at)}
                  </time>
                ) : (
                  "Date unavailable"
                )}
              </small>
            </li>
          ))}
        </ul>
      )}
      <small className="muted">
        Last checked{" "}
        <ElapsedTime since={Date.parse(checkout.prApprovalSyncedAt)} />
      </small>
    </div>
  );
}

function FailedChecksReport({ item }: { item: ReviewSubject }) {
  return (
    <div className="stack-tight">
      <strong>
        Checks:{" "}
        {item.reviewCheckChecksPassed == null
          ? "Pending or unknown"
          : item.reviewCheckChecksPassed
            ? "No failed checks"
            : "Failed"}
      </strong>
      {!!item.reviewCheckFailedChecks?.length && (
        <ul>
          {item.reviewCheckFailedChecks.map((name, index) => (
            <li key={index}>{name}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

function FullReviewReport({
  item,
  context,
  close,
}: {
  item: ReviewSubject;
  context: WorkspaceContext;
  close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
  }, []);
  return (
    <dialog
      ref={dialog}
      className="review-report-dialog"
      aria-labelledby="full-review-title"
      onClose={close}
    >
      <header className="agent-heading">
        <div>
          <h2 id="full-review-title">PR Health</h2>
          <WorkspaceContextHeader
            {...context}
            prUrl={item.reviewCheckPrUrl || context.prUrl}
          />
        </div>
        <div className="pr-link-actions">
          <Copy
            id={`copy-full-review-report-${item.id}`}
            text={item.reviewCheckText || ""}
            iconOnly
            label="Copy report text"
          />
          <button
            type="button"
            className="close-x"
            autoFocus
            onClick={() => dialog.current?.close()}
            aria-label="Close report"
            title="Close report"
          >
            ×
          </button>
        </div>
      </header>
      {item.reviewCheckedAt && (
        <p className="muted">Checked {date(item.reviewCheckedAt)}</p>
      )}
      <pre className="full-review-report">{item.reviewCheckText}</pre>
      <FailedChecksReport item={item} />
    </dialog>
  );
}

// The PR assessment indicator tone; "attention" is shown with a flag.
function reviewAnalysisTone(
  item: ReviewSubject,
  prUrl?: string | null,
  headSha?: string | null,
  reviewDecision?: string | null,
) {
  const running =
    item.reviewCheckStatus === "running" &&
    !!item.reviewCheckStartedAt &&
    Date.now() - Date.parse(item.reviewCheckStartedAt) < 20 * 60_000;
  const stale = reviewSnapshotStale(item, prUrl, headSha);
  const current = item.reviewCheckStatus === "complete" && !stale;
  const assessed = typeof item.reviewCheckActionable === "boolean";
  const recommendRecheck =
    !running &&
    reviewDecision === "CHANGES_REQUESTED" &&
    item.reviewCheckActionable !== true;
  const conflictingAssessment = recommendRecheck && current && assessed;
  const tone = conflictingAssessment
    ? "attention"
    : !current || !assessed
      ? "unknown"
      : item.reviewCheckActionable
        ? "attention"
        : "clear";
  return {
    running,
    stale,
    assessed,
    recommendRecheck,
    conflictingAssessment,
    tone,
  };
}

function ReviewAnalysis({
  item,
  prUrl,
  headSha,
  reviewDecision,
}: {
  item: ReviewSubject;
  prUrl?: string | null;
  headSha?: string | null;
  reviewDecision?: string | null;
}) {
  const {
    running,
    stale,
    assessed,
    recommendRecheck,
    conflictingAssessment,
    tone,
  } = reviewAnalysisTone(item, prUrl, headSha, reviewDecision);
  const label = running
    ? "Checking…"
    : item.reviewCheckStatus === "failed"
      ? "Check failed"
      : stale
        ? "Out of date"
        : !item.reviewCheckText
          ? "Not checked"
          : !assessed
            ? "Recheck needed"
            : item.reviewCheckActionable
              ? "Needs attention"
              : conflictingAssessment
                ? "Re-evaluation recommended"
                : "All accounted for";
  return (
    <div className="stack-tight review-check" id={`review-analysis-${item.id}`}>
      <span className={`review-indicator review-indicator-${tone}`}>
        <span aria-hidden="true">{tone === "attention" ? "⚑" : "●"}</span>
        {label}
      </span>
      {conflictingAssessment && (
        <small className="muted">Last assessment: all accounted for</small>
      )}
      {recommendRecheck && (
        <p
          className="review-reconciliation"
          id={`review-recommendation-${item.id}`}
        >
          GitHub still requests changes. Reassess PR to confirm whether
          follow-up or re-review is needed.
        </p>
      )}
    </div>
  );
}

function AgentOutputDialog({
  item,
  context,
  close,
}: {
  item: ReviewSubject;
  context: WorkspaceContext;
  close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
  }, []);
  return (
    <dialog
      ref={dialog}
      className="review-report-dialog"
      aria-labelledby="agent-output-title"
      onClose={close}
    >
      <header className="agent-heading">
        <div>
          <h2 id="agent-output-title">Agent output</h2>
          <WorkspaceContextHeader {...context} />
        </div>
        <button
          type="button"
          className="close-x"
          autoFocus
          onClick={() => dialog.current?.close()}
          aria-label="Close output"
          title="Close output"
        >
          ×
        </button>
      </header>
      <pre className="full-review-report">
        {item.reviewCheckOutput ||
          "Output was not captured for this run. Run Assess PR again to capture new output."}
      </pre>
    </dialog>
  );
}

function ReviewCheckCell({
  item,
  target,
  context,
  reviewDecision,
}: {
  item: ReviewSubject;
  // The work item, or the checkout when it has none, whose PR to check.
  target: { workItemId: string } | { checkoutId: string };
  context: WorkspaceContext;
  reviewDecision?: string | null;
}) {
  const cache = useQueryClient();
  const [error, setError] = useState("");
  const [showOutput, setShowOutput] = useState(false);
  const [showFullReport, setShowFullReport] = useState(false);
  const mutationKey = ["check-pr-health", item.id];
  const submitting = useIsMutating({ mutationKey }) > 0;
  const check = useMutation({
    mutationKey,
    mutationFn: () =>
      unwrap(
        rpc.checkPrReviews({
          headers: headers(),
          // The server applies the configured agent's model and effort.
          input: target,
        }),
      ),
    onSuccess: () => cache.invalidateQueries({ queryKey: ["dashboard"] }),
    onError: (error) =>
      setError(error.message || "Could not start the PR health check"),
  });
  const idSuffix = item.id;
  const running =
    item.reviewCheckStatus === "running" &&
    !!item.reviewCheckStartedAt &&
    Date.now() - Date.parse(item.reviewCheckStartedAt) < 20 * 60_000;
  const recommendRecheck =
    !running &&
    reviewDecision === "CHANGES_REQUESTED" &&
    item.reviewCheckActionable !== true;
  return (
    <div className="stack-tight review-check" id={`review-check-${idSuffix}`}>
      <div className="review-check-actions">
        {item.reviewCheckText && (
          <IconButton
            id={`full-review-report-${idSuffix}`}
            icon="hero-eye"
            label="View full report"
            onClick={() => setShowFullReport(true)}
          />
        )}
        <IconButton
          id={`check-reviews-${idSuffix}`}
          icon="hero-arrow-path"
          label={
            submitting
              ? "Starting…"
              : running
                ? "Assessing PR…"
                : recommendRecheck
                  ? "Reassess PR"
                  : "Assess PR"
          }
          busy={submitting || running}
          disabled={submitting || running}
          onClick={() => {
            if (running || cache.isMutating({ mutationKey }) > 0) return;
            setError("");
            check.mutate();
          }}
        />
      </div>
      <small className="muted">
        Last checked:{" "}
        {item.reviewCheckedAt ? (
          <>
            <time dateTime={item.reviewCheckedAt}>
              {date(item.reviewCheckedAt)}
            </time>
            <span id={`review-data-age-${idSuffix}`}>
              {" · "}
              <ElapsedTime since={Date.parse(item.reviewCheckedAt)} />
            </span>
          </>
        ) : (
          "Never"
        )}
      </small>
      {item.reviewCheckError && (
        <>
          <p role="alert" className="error">
            {item.reviewCheckError}
          </p>
          <button
            type="button"
            id={`agent-output-${idSuffix}`}
            className="secondary small"
            onClick={() => setShowOutput(true)}
          >
            View agent output
          </button>
          {showOutput && (
            <AgentOutputDialog
              item={item}
              context={context}
              close={() => setShowOutput(false)}
            />
          )}
        </>
      )}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {showFullReport && (
        <FullReviewReport
          item={item}
          context={context}
          close={() => setShowFullReport(false)}
        />
      )}
    </div>
  );
}
type DialogConfig = {
  title: string;
  description?: string;
  warning?: string;
  fields?: {
    name: string;
    label: string;
    // "radio" shows options as radio buttons instead of a select.
    type?: string;
    required?: boolean;
    maxLength?: number;
    options?: { value: string; label: string; disabled?: boolean }[];
    value?: string;
    // A caution shown under the field for the value currently chosen.
    warning?: (value: string) => string | null;
  }[];
  danger?: boolean;
  submit?: string;
  text?: string;
  onSubmit?: (values: Record<string, string>) => Promise<unknown>;
};
function FieldWarning({ id, text }: { id: string; text: string | null }) {
  // Always rendered so screen readers announce the warning when it appears.
  return (
    <span id={id} className="field-warning" role="status">
      {text}
    </span>
  );
}

function Modal({
  config,
  close,
  done,
}: {
  config: DialogConfig;
  close: () => void;
  done: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [choices, setChoices] = useState<Record<string, string>>({});
  const choiceMissing = !!config.fields?.some(
    (f) => f.type === "radio" && f.options && !(choices[f.name] || f.value),
  );
  useEffect(() => {
    ref.current?.showModal();
    return () => ref.current?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      onCancel={(e) => {
        if (busy) e.preventDefault();
        else close();
      }}
      aria-labelledby="dialog-title"
    >
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (!config.onSubmit) return;
          setBusy(true);
          setError("");
          try {
            const result = await config.onSubmit(
              Object.fromEntries(new FormData(e.currentTarget)) as Record<
                string,
                string
              >,
            );
            if (result === false) return;
            done();
            close();
          } catch (e) {
            setError(e instanceof Error ? e.message : "Action failed");
          } finally {
            setBusy(false);
          }
        }}
      >
        <div className="dialog-heading">
          <h2 id="dialog-title">{config.title}</h2>
          <button
            type="button"
            className="close-x"
            onClick={close}
            aria-busy={busy}
            disabled={busy}
            aria-label="Close dialog"
          >
            ×
          </button>
        </div>
        {config.description && <p className="muted">{config.description}</p>}
        {config.warning && (
          <p className="dialog-warning" role="status">
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0ZM12 9v4m0 4h.01" />
            </svg>
            {config.warning}
          </p>
        )}
        {config.text && (
          <>
            <pre className="helper">{config.text}</pre>
            <Copy text={config.text} />
          </>
        )}
        {config.fields?.map((f) =>
          f.type === "radio" && f.options ? (
            <fieldset
              key={f.name}
              className="dialog-radios"
              aria-label={f.label}
            >
              {f.options.map((o) => (
                <label key={o.value}>
                  <input
                    type="radio"
                    name={f.name}
                    value={o.value}
                    required
                    defaultChecked={f.value === o.value}
                    disabled={o.disabled}
                    onChange={() =>
                      setChoices((choices) => ({
                        ...choices,
                        [f.name]: o.value,
                      }))
                    }
                  />
                  {o.label}
                </label>
              ))}
            </fieldset>
          ) : (
            <label key={f.name}>
              {f.label}
              {f.options ? (
                <select
                  name={f.name}
                  required
                  defaultValue={f.value || ""}
                  aria-describedby={
                    f.warning ? `dialog-${f.name}-warning` : undefined
                  }
                  onChange={(event) => {
                    const value = event.currentTarget.value;
                    setChoices((choices) => ({ ...choices, [f.name]: value }));
                  }}
                >
                  <option value="" disabled>
                    Select…
                  </option>
                  {f.options.map((o) => (
                    <option key={o.value} value={o.value} disabled={o.disabled}>
                      {o.label}
                    </option>
                  ))}
                </select>
              ) : f.type === "textarea" ? (
                <textarea
                  name={f.name}
                  maxLength={f.maxLength}
                  required={f.required !== false}
                  defaultValue={f.value}
                />
              ) : (
                <input
                  name={f.name}
                  type={f.type || "text"}
                  required={f.required !== false}
                  defaultValue={f.value}
                  autoComplete={f.type === "password" ? "new-password" : "off"}
                />
              )}
              {f.warning && (
                <FieldWarning
                  id={`dialog-${f.name}-warning`}
                  text={f.warning(choices[f.name] ?? f.value ?? "")}
                />
              )}
            </label>
          ),
        )}
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        {config.onSubmit && (
          <div className="dialog-footer">
            <button
              type="button"
              className="secondary"
              aria-busy={busy}
              disabled={busy}
              onClick={close}
            >
              Cancel
            </button>
            <button
              className={config.danger ? "danger" : undefined}
              aria-busy={busy}
              disabled={busy || choiceMissing}
            >
              {busy ? "Working…" : config.submit || "Confirm"}
            </button>
          </div>
        )}
      </form>
    </dialog>
  );
}
function UserMenu({
  username,
  admin,
  firstName,
  lastName,
  editProfile,
}: {
  username: string;
  admin?: boolean;
  firstName?: string | null;
  lastName?: string | null;
  editProfile: () => void;
}) {
  const menu = useRef<HTMLDetailsElement>(null);
  const [open, setOpen] = useState(false);
  useTopBarPopup(
    "account",
    open,
    () => {
      if (menu.current) menu.current.open = false;
    },
    "#user-account-menu",
  );
  const name = [firstName, lastName].filter(Boolean).join(" ");
  const initials = [firstName, lastName]
    .map((part) => Array.from(part?.trim() || "")[0] || "")
    .join("")
    .toLocaleUpperCase();
  // Like the agent inbox, the menu closes on Escape, a click outside it, or
  // another top bar popup opening.
  useEffect(() => {
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && menu.current?.open) {
        menu.current.open = false;
        menu.current.querySelector("summary")?.focus();
      }
    };
    document.addEventListener("keydown", escape);
    return () => document.removeEventListener("keydown", escape);
  }, []);
  return (
    <details
      id="user-account-menu"
      className="user-account-menu"
      ref={menu}
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary
        aria-label={`Account menu for ${username}`}
        aria-describedby="user-account-tooltip"
        title="Me"
      >
        <span aria-hidden="true">{initials || "?"}</span>
        <span id="user-account-tooltip" className="sr-only">
          Signed in as {username}. Your ticket credentials are encrypted and
          associated with your user.
        </span>
      </summary>
      <div className="user-account-panel">
        <button
          id="close-user-account-menu"
          type="button"
          className="close-x user-account-close"
          aria-label="Close account menu"
          title="Close account menu"
          onClick={() => {
            if (menu.current) menu.current.open = false;
          }}
        >
          ×
        </button>
        <small>Signed in as</small>
        {name && <strong>{name}</strong>}
        <small>{username}</small>
        <button
          className="quiet"
          id="edit-user-profile"
          onClick={() => {
            if (menu.current) menu.current.open = false;
            editProfile();
          }}
        >
          Edit profile
        </button>
        {admin && (
          <a href="/users" id="manage-users">
            Manage users
          </a>
        )}
        <form method="post" action="/sign-out">
          <input type="hidden" name="_method" value="delete" />
          <input
            type="hidden"
            name="_csrf_token"
            value={
              document.querySelector<HTMLMetaElement>('meta[name="csrf-token"]')
                ?.content || ""
            }
          />
          <button type="submit" id="user-logout">
            Log out <span aria-hidden="true">↗</span>
          </button>
        </form>
      </div>
    </details>
  );
}

type TicketSearchFilters = {
  teamPrefixes: string[];
  assigneeIds: string[];
  cycleIds: string[];
  statusIds: string[];
};

function loadTicketSearchFilters(): TicketSearchFilters {
  const filters: TicketSearchFilters = {
    teamPrefixes: [],
    assigneeIds: [],
    cycleIds: [],
    statusIds: [],
  };
  try {
    const stored: unknown = JSON.parse(
      localStorage.getItem("minions.ticket-search-filters") || "null",
    );
    if (stored && typeof stored === "object") {
      for (const key of Object.keys(filters) as (keyof TicketSearchFilters)[]) {
        const values = (stored as Record<string, unknown>)[key];
        if (Array.isArray(values)) {
          filters[key] = values.filter(
            (value): value is string =>
              typeof value === "string" && value.length > 0,
          );
        }
      }
    }
  } catch {
    /* Search still works when storage is unavailable or contains invalid JSON. */
  }
  return filters;
}

function TicketSearchFilter({
  kind,
  label,
  teamPrefixes,
  selected,
  onChange,
}: {
  kind: "team" | "assignee" | "cycle" | "status";
  label: string;
  teamPrefixes: string[];
  selected: string[];
  onChange: (ids: string[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const options = useQuery<{ options: { id: string; label: string }[] }>({
    queryKey: [
      "linear-search-options",
      kind,
      kind === "assignee" || kind === "team" ? [] : teamPrefixes,
    ],
    queryFn: () =>
      unwrap(
        rpc.linearSearchOptions({
          headers: headers(),
          input: {
            kind,
            teamPrefixes:
              kind === "assignee" || kind === "team" ? [] : teamPrefixes,
          },
        }),
      ) as Promise<{ options: { id: string; label: string }[] }>,
    enabled: open,
    staleTime: 300_000,
    retry: false,
  });
  return (
    <details
      name="ticket-search-filter"
      className="ticket-search-filter"
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary id={`ticket-${kind}-filter-toggle`}>
        {label}
        <FilterCountChip
          id={`clear-ticket-${kind}-filter`}
          count={selected.length}
          noun="selection"
          clearLabel={`Clear ${label.toLowerCase()} filter`}
          onClear={() => onChange([])}
        />
      </summary>
      <div className="ticket-search-filter-menu">
        <input
          id={`ticket-${kind}-options-search`}
          type="search"
          aria-label={`Find ${label.toLowerCase()} options`}
          placeholder={`Find ${label.toLowerCase()}…`}
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        {options.isPending && <p role="status">Loading…</p>}
        {options.isError && (
          <p role="alert">
            {options.error.message}{" "}
            <button
              type="button"
              className="quiet small"
              onClick={() => void options.refetch()}
            >
              Retry
            </button>
          </p>
        )}
        <div
          className="ticket-search-filter-options"
          role="group"
          aria-label={label}
        >
          {options.data?.options
            .filter((option) =>
              option.label.toLowerCase().includes(search.toLowerCase()),
            )
            .map((option) => (
              <label key={option.id}>
                <input
                  type="checkbox"
                  checked={selected.includes(option.id)}
                  onChange={(event) =>
                    onChange(
                      event.target.checked
                        ? [...selected, option.id]
                        : selected.filter((id) => id !== option.id),
                    )
                  }
                />
                <span>{option.label}</span>
              </label>
            ))}
          {options.data &&
            !options.data.options.some((option) =>
              option.label.toLowerCase().includes(search.toLowerCase()),
            ) && <p>No matching options.</p>}
        </div>
        <button
          type="button"
          className="quiet small"
          disabled={!selected.length}
          onClick={() => onChange([])}
        >
          Clear {label.toLowerCase()}
        </button>
      </div>
    </details>
  );
}

type TicketSearchResult = {
  nodes: {
    id: string;
    identifier: string;
    title: string;
    url: string;
    trackedTicketId?: string | null;
    assignee?: { name?: string | null; displayName?: string | null } | null;
    cycle?: { name?: string | null; number?: number | null } | null;
    state?: { name?: string | null } | null;
    parent?: {
      identifier: string;
      title?: string | null;
      url?: string | null;
    } | null;
  }[];
  pageInfo: { hasNextPage: boolean; endCursor: string | null };
};

function useWorkspaceFilter(
  field:
    | "checkout"
    | "repository"
    | "ticket"
    | "description"
    | "pr"
    | "branch"
    | "reservation"
    | "sessions"
    | "checks"
    | "approval"
    | "analysis"
    | "git"
    | "prStatus"
    | "conflicts"
    | "status",
  hash: string,
  visit: number,
) {
  const key = `minions.workspace-filter.${field}`;
  const load = () => {
    if (hash) {
      return field === "ticket" && hash.startsWith("#workspace?")
        ? new URLSearchParams(hash.split("?")[1]).get("ticket") || ""
        : "";
    }
    try {
      return localStorage.getItem(key) || "";
    } catch {
      return "";
    }
  };
  const [state, setState] = useState(() => ({ visit, value: load() }));
  // A hash scopes filters to this navigation; saved preferences stay untouched.
  // Each navigation starts fresh, even one that repeats the current hash.
  const value = state.visit === visit ? state.value : load();
  const setValue = (value: string) => {
    setState({ visit, value });
    if (hash) return;
    try {
      if (value) localStorage.setItem(key, value);
      else localStorage.removeItem(key);
    } catch {
      /* Filtering still works when browser storage is unavailable. */
    }
  };
  return [value, setValue] as const;
}

// Tracked-ticket and checkout filters persist across reloads in this browser.
function useTicketFilter(
  field:
    | "search"
    | "identifier"
    | "linearStatus"
    | "team"
    | "cycle"
    | "archived"
    | "hasCheckout"
    | "sessions",
) {
  return useStoredFilter(`minions.ticket-filter.${field}`);
}

// Teams and cycles are saved as JSON lists, since a cycle name may contain a
// comma. An older saved value holds a single cycle.
function parseStoredList(value: string): string[] {
  if (!value) return [];
  try {
    const parsed: unknown = JSON.parse(value);
    if (Array.isArray(parsed))
      return parsed.filter((item): item is string => typeof item === "string");
  } catch {
    /* Not JSON: an older single cycle. */
  }
  return [value];
}

function useCheckoutsFilter(
  field:
    | "name"
    | "ticket"
    | "description"
    | "pr"
    | "branch"
    | "repository"
    | "reservation"
    | "sessions"
    | "git"
    | "status",
) {
  return useStoredFilter(`minions.checkouts-filter.${field}`);
}

type FilterPair = readonly [string, (value: string) => void];

// Saved filters that a link can lift for one visit, to show the row it points
// at: while lifted they read empty and stay saved. Editing one then saves
// what the page showed plus the edit. The next navigation restores them.
function useLiftableFilters<K extends string>(
  stored: Record<K, FilterPair>,
  visit: number,
) {
  const [liftedVisit, setLiftedVisit] = useState<number | null>(null);
  const lifted = liftedVisit === visit;
  // Edits made in one go (such as Clear filters) build on each other.
  const edits = useRef<Record<string, string> | null>(null);
  edits.current = null;
  const filters = Object.fromEntries(
    Object.entries<FilterPair>(stored).map(([field, [value, save]]) => [
      field,
      [
        lifted ? "" : value,
        (next: string) => {
          if (!lifted) return save(next);
          const all = (edits.current ??= Object.fromEntries(
            Object.keys(stored).map((name) => [name, ""]),
          ));
          all[field] = next;
          for (const [name, [, saveField]] of Object.entries<FilterPair>(
            stored,
          ))
            saveField(all[name]);
          setLiftedVisit(null);
        },
      ] as FilterPair,
    ]),
  ) as Record<K, FilterPair>;
  return { filters, lift: () => setLiftedVisit(visit) };
}

const gitStatusFilterOptions = [
  {
    value: "clean",
    label: "Clean",
    title: "Show checkouts with no uncommitted changes or local commits",
  },
  {
    value: "uncommitted",
    label: "Uncommitted changes",
    title: "Show checkouts with uncommitted changes",
  },
  {
    value: "local",
    label: "Local commits",
    title: "Show checkouts with commits not on any remote branch",
  },
  {
    value: "gone",
    label: "Remote branch deleted",
    title: "Show checkouts whose remote branch was deleted",
  },
];

// Multi-select over work item statuses; none selected shows all.
function WorkspaceStatusFilter({
  value,
  onChange,
  idPrefix = "workspace",
}: {
  value: string[];
  onChange: (value: string[]) => void;
  idPrefix?: string;
}) {
  return (
    <WorkspaceMultiSelectFilter
      idPrefix={idPrefix}
      field="status"
      label="Workflow status"
      value={value}
      onChange={onChange}
      options={Object.entries(labels).map(([status, label]) => ({
        value: status,
        label,
      }))}
    />
  );
}

function CardCheckoutControls({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const controls = ref.current!;
    const panel = controls.closest<HTMLElement>(".checkout-panel")!;
    const resize = () =>
      panel.style.setProperty(
        "--checkout-controls-height",
        `${controls.getBoundingClientRect().height}px`,
      );
    const observer = new ResizeObserver(resize);
    observer.observe(controls);
    resize();
    return () => {
      observer.disconnect();
      panel.style.removeProperty("--checkout-controls-height");
    };
  }, []);
  return (
    <div ref={ref} className="workspace-card-controls">
      {children}
    </div>
  );
}

// The panel's filters come back through JumpToFilters, as on other panels.
// While a panel scrolls up under a sticky tab bar, the bar draws the panel's
// rounded top just below itself, at the panel's own width, so the panel
// doesn't end in a flat cut.
function usePanelCap(
  ref: React.RefObject<HTMLElement | null>,
  active: boolean,
  shown: string,
) {
  useEffect(() => {
    const bar = ref.current;
    if (!active || !bar) return;
    const update = () => {
      const barBox = bar.getBoundingClientRect();
      // The margin kept between the bar and the panel, if any.
      const gap =
        parseFloat(getComputedStyle(bar).getPropertyValue("--panel-gap")) || 0;
      const edge = barBox.bottom + gap;
      // The outermost panel crossing the bar's bottom edge, if any.
      const covered = [
        ...(bar.parentElement?.querySelectorAll<HTMLElement>(".panel") ?? []),
      ].find((panel) => {
        if (!panel.offsetParent) return false;
        const box = panel.getBoundingClientRect();
        return box.top < edge && box.bottom > edge + 20;
      });
      if (!covered) {
        delete bar.dataset.capped;
        return;
      }
      const box = covered.getBoundingClientRect();
      bar.style.setProperty("--panel-cap-left", `${box.left - barBox.left}px`);
      bar.style.setProperty("--panel-cap-width", `${box.width}px`);
      bar.dataset.capped = "";
    };
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    update();
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
      // Otherwise the cap stays drawn over whatever the next view shows.
      delete bar.dataset.capped;
    };
  }, [ref, active, shown]);
}

function CheckoutNavigation({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const navigation = ref.current!;
    const panel = navigation.closest<HTMLElement>(".checkout-panel")!;
    // A view's tab bar also sticks under the app header, so the jump bar
    // sticks below it.
    const tabBar = navigation
      .closest(".content")
      ?.querySelector<HTMLElement>(".sticky-tab-bar");
    const resize = () => {
      panel.style.setProperty(
        "--checkout-navigation-height",
        `${navigation.getBoundingClientRect().height}px`,
      );
      panel.style.setProperty(
        "--checkout-tab-bar-height",
        `${tabBar?.getBoundingClientRect().height || 0}px`,
      );
    };
    const observer = new ResizeObserver(resize);
    observer.observe(navigation);
    if (tabBar) observer.observe(tabBar);
    resize();
    return () => {
      observer.disconnect();
      panel.style.removeProperty("--checkout-navigation-height");
      panel.style.removeProperty("--checkout-tab-bar-height");
    };
  }, []);

  return (
    <nav
      ref={ref}
      id="workspace-checkout-navigation"
      className="workspace-checkout-navigation"
      aria-label="Jump to checkout"
    >
      <div className="workspace-checkout-links">{children}</div>
    </nav>
  );
}

// The Checkouts jump bar for tables whose rows carry a checkout anchor.
function CheckoutJumpBar({
  checkouts,
  onJump,
}: {
  checkouts: { anchor: string; label: string; href?: string }[];
  onJump?: (anchor: string) => void;
}) {
  if (!checkouts.length) return null;
  return (
    <CheckoutNavigation>
      {checkouts.map(({ anchor, label, href }) => (
        <a
          key={anchor}
          href={href ?? `#${anchor}`}
          onClick={(event) => {
            if (
              event.button !== 0 ||
              event.metaKey ||
              event.ctrlKey ||
              event.shiftKey ||
              event.altKey
            )
              return;
            // Rows are reached without touching the URL.
            event.preventDefault();
            if (onJump) onJump(anchor);
            else scrollToWorkspaceCheckout(event.currentTarget.hash);
          }}
        >
          {label}
        </a>
      ))}
    </CheckoutNavigation>
  );
}

const settingsTabs = [
  { id: "agent-access", label: "API Keys" },
  { id: "roots", label: "Checkouts" },
  { id: "general", label: "General" },
  { id: "git", label: "Git" },
  { id: "harnesses", label: "Harnesses" },
  { id: "inbox", label: "Inbox" },
  { id: "models", label: "Models" },
  { id: "pr-assessment", label: "PR Assessments" },
  { id: "prompt", label: "Prompts" },
  { id: "session", label: "Sign-in" },
  { id: "skills", label: "Skills" },
  { id: "terminal", label: "Terminal" },
  { id: "tickets", label: "Tickets" },
  { id: "tmux", label: "tmux" },
] as const;
type SettingsTab = (typeof settingsTabs)[number]["id"];
const SETTINGS_TAB_IDS = settingsTabs.map((tab) => tab.id);

const ticketTabLabels: Record<TicketsTab, string> = {
  tracked: "Tracked",
  search: "Find",
};

// What the top bar's title and the sidebar call each view.
const VIEW_TITLES = {
  documents: "Documents",
  plans: "Plans",
  directories: "Directories",
  checkouts: "Checkouts",
  pullRequests: "Pull Requests",
  tickets: "Tickets",
  work: "Workspace",
  tmux: "Sessions",
  settings: "Settings",
  guide: "User guide",
} as const;

// The label of the tab a view with tabs is on.
function routeTabLabel(route: Route): string | undefined {
  switch (route.view) {
    case "settings":
      return settingsTabs.find(({ id }) => id === route.tab)?.label;
    case "directories":
      return DIRECTORY_TABS.find(({ id }) => id === route.tab)?.label;
    case "tickets":
      return ticketTabLabels[route.tab];
    case "plans":
      return route.planId
        ? PLAN_TABS.find(({ id }) => id === (route.tab ?? "queue"))?.label
        : undefined;
  }
}

function App() {
  const cache = useQueryClient();
  // The wordmark bounces once when the app starts.
  const [brandIntro, setBrandIntro] = useState(true);
  const generalSettings = useGeneralSettings();
  const topbarRef = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const topbar = topbarRef.current!;
    const shell = topbar.closest<HTMLElement>(".app-shell")!;
    // Overlays render outside the shell, so the root carries the height too.
    const resize = () => {
      for (const element of [shell, document.documentElement])
        element.style.setProperty(
          "--topbar-height",
          `${topbar.offsetHeight}px`,
        );
    };
    const observer = new ResizeObserver(resize);
    observer.observe(topbar);
    resize();
    return () => observer.disconnect();
  }, []);
  // The page, its tab and any linked row come from the URL path.
  const here = useLocationPath();
  // While the path names an open session, the page beneath it stays.
  const route = parseRoute(
    parseSessionPath(here.path)
      ? (sessionReturnPath() ?? "/sessions")
      : here.path,
    SETTINGS_TAB_IDS,
  );
  const view = route.view;
  // A Markdown or JSON file from disk, opened from a terminal or a document.
  const localFile = view === "documents" ? parseLocalFilePath(here.path) : null;
  // Each view's last tab, so returning to a view keeps the tab it was on.
  const lastTabs = useRef({
    tickets: "tracked" as TicketsTab,
    directories: "active" as DirectoriesTab,
    settings: DEFAULT_SETTINGS_TAB,
  });
  if (route.view === "tickets" || route.view === "directories")
    lastTabs.current[route.view] = route.tab as never;
  if (route.view === "settings") lastTabs.current.settings = route.tab;
  // The skill being edited, kept while another Settings tab is open so its
  // unsaved changes are still there on return.
  const lastSkillId = useRef<string | undefined>(undefined);
  if (route.view === "settings" && route.tab === "skills")
    lastSkillId.current = route.skillId;
  const go = (next: Route) => navigate(routePath(next));
  // The plan whose Add tickets dialog opens with its page.
  const [addingToPlan, setAddingToPlan] = useState<string | null>(null);
  const addingStarted = useCallback(() => setAddingToPlan(null), []);
  // A view's path, on the tab it was last on.
  const viewPath = (next: View) =>
    routePath(
      next === "tickets" || next === "directories" || next === "settings"
        ? ({ view: next, tab: lastTabs.current[next] } as Route)
        : ({ view: next } as Route),
    );
  const setView = (next: View) => navigate(viewPath(next));
  const [checkoutJump, setCheckoutJump] = useState<{
    id: string;
    linked?: boolean;
  } | null>(null);
  useEffect(() => {
    setCheckoutJump(
      (route.view === "checkouts" ||
        route.view === "pullRequests" ||
        route.view === "work") &&
        route.checkoutId
        ? { id: route.checkoutId, linked: true }
        : null,
    );
  }, [here]);
  const sessionOpen = useSessionPanelOpen();
  const harnesses = useHarnesses().data;
  const skillDefinitions = useSkillDefinitions().data;
  // Shares the open plan's query, which its page refreshes more often.
  const openPlan = usePlan(
    (route.view === "plans" && route.planId) || "",
    60_000,
  ).data;
  // Each view, and each plan or document, keeps its own scroll position; one
  // not yet visited opens at the top.
  const documentId =
    view === "documents" && parseDocumentPath(here.path)?.documentId;
  const scrollPage =
    route.view === "plans" && route.planId
      ? `plans/${route.planId}`
      : documentId
        ? `documents/${documentId}`
        : view;
  const viewScroll = useRef<Partial<Record<string, number>>>({});
  const scrolledView = useRef<string>(scrollPage);
  useEffect(() => {
    const remember = () => {
      viewScroll.current[scrolledView.current] = window.scrollY;
    };
    window.addEventListener("scroll", remember, { passive: true });
    return () => window.removeEventListener("scroll", remember);
  }, []);
  useLayoutEffect(() => {
    if (scrolledView.current === scrollPage) return;
    scrolledView.current = scrollPage;
    window.scrollTo({
      top: ["tickets", "work", "pullRequests", "checkouts", "tmux"].includes(
        view,
      )
        ? 0
        : (viewScroll.current[scrollPage] ?? 0),
      behavior: "instant",
    });
  }, [scrollPage]);
  // A /workspace/tickets/<id> or /workspace/checkouts/<id> path scopes the
  // Workspace filters to that ticket or row, as the row anchor the scroll
  // helpers read. Each navigation re-applies it, even to the same path.
  const workspaceHash =
    route.view !== "work"
      ? ""
      : route.ticket
        ? `#workspace?ticket=${encodeURIComponent(route.ticket)}`
        : route.checkoutId
          ? `#workspace-checkout-${route.checkoutId}`
          : "";
  const workspaceVisit = here.visit;
  const settingsTab = lastTabs.current.settings as SettingsTab;
  const setSettingsTab = (tab: SettingsTab) =>
    go({
      view: "settings",
      tab,
      ...(tab === "skills" ? { skillId: lastSkillId.current } : {}),
    });
  const directoriesTab = lastTabs.current.directories;
  const directoriesBar = useRef<HTMLDivElement>(null);
  usePanelCap(directoriesBar, view === "directories", directoriesTab);
  const settingsBar = useRef<HTMLDivElement>(null);
  // The prompt cards size themselves to the window below the tabs, which wrap
  // onto more lines in a narrow one.
  const measureSettingsBar = useCallback((bar: HTMLDivElement) => {
    settingsBar.current = bar;
    const observer = new ResizeObserver(() =>
      bar.parentElement?.style.setProperty(
        "--settings-tabs-height",
        `${bar.offsetHeight}px`,
      ),
    );
    observer.observe(bar);
    return () => {
      observer.disconnect();
      settingsBar.current = null;
    };
  }, []);
  usePanelCap(settingsBar, view === "settings", settingsTab);
  // Workspace, Checkouts and Pull Requests have no tab bar: their panels scroll
  // up under the app header, so the header draws the cap. An open session covers the
  // view, so the cap would land on the session's header.
  usePanelCap(
    topbarRef,
    !sessionOpen &&
      (view === "work" || view === "checkouts" || view === "pullRequests"),
    view,
  );
  const [reserveCheckout, setReserveCheckout] = useState<
    Dashboard["checkouts"][number] | null
  >(null);
  const [workspaceTicket, setWorkspaceTicket] = useState<Ticket | null>(null);
  // A checkout just reserved, offered to show in Workspace.
  const [reservedCheckoutId, setReservedCheckoutId] = useState<string | null>(
    null,
  );
  const [creatingCheckout, setCreatingCheckout] = useState(false);
  const [addingCheckout, setAddingCheckout] = useState(false);
  const [cloneTarget, setCloneTarget] = useState<
    Dashboard["checkouts"][number] | null
  >(null);
  // The Add directory dialog, and whether it starts with scanning ticked.
  const [scanRootPicker, setScanRootPicker] = useState<{
    scan: boolean;
  } | null>(null);
  const [addTicketsItem, setAddTicketsItem] = useState<WorkItem | null>(null);
  const [primaryTicketItem, setPrimaryTicketItem] = useState<{
    item: WorkItem;
    branch?: string | null;
  } | null>(null);
  const [checkoutSorts, setCheckoutSorts] = useState<CheckoutSort[]>([
    { key: "priority", descending: false },
    { key: "checkout", descending: false },
  ]);
  const [workspaceLayout, setWorkspaceLayout] = useState<"table" | "cards">(
    () => {
      try {
        return localStorage.getItem("minions.workspace-layout") === "cards"
          ? "cards"
          : "table";
      } catch {
        return "table";
      }
    },
  );
  useEffect(() => {
    try {
      localStorage.setItem("minions.workspace-layout", workspaceLayout);
    } catch {
      /* Storage may be unavailable. */
    }
  }, [workspaceLayout]);
  // A link to a Checkouts or Pull Requests row lifts filters that hide it
  // for that visit, without changing the saved filters.
  const checkoutsFilters = useLiftableFilters(
    {
      name: useCheckoutsFilter("name"),
      ticket: useCheckoutsFilter("ticket"),
      description: useCheckoutsFilter("description"),
      pr: useCheckoutsFilter("pr"),
      branch: useCheckoutsFilter("branch"),
      repository: useCheckoutsFilter("repository"),
      git: useCheckoutsFilter("git"),
      status: useCheckoutsFilter("status"),
      // "" shows either, otherwise "reserved" or "unreserved".
      reservation: useCheckoutsFilter("reservation"),
      // "" shows either, otherwise "none" or "some".
      sessions: useCheckoutsFilter("sessions"),
    },
    here.visit,
  );
  const [checkoutsNameFilter, setCheckoutsNameFilter] =
    checkoutsFilters.filters.name;
  const [checkoutsTicketFilter, setCheckoutsTicketFilter] =
    checkoutsFilters.filters.ticket;
  const [checkoutsDescriptionFilter, setCheckoutsDescriptionFilter] =
    checkoutsFilters.filters.description;
  const [checkoutsPrFilter, setCheckoutsPrFilter] = checkoutsFilters.filters.pr;
  const [checkoutsBranchFilter, setCheckoutsBranchFilter] =
    checkoutsFilters.filters.branch;
  const [checkoutsRepositoryFilter, setCheckoutsRepositoryFilter] =
    checkoutsFilters.filters.repository;
  const [checkoutsGitFilter, setCheckoutsGitFilter] =
    checkoutsFilters.filters.git;
  const [checkoutsStatusFilter, setCheckoutsStatusFilter] =
    checkoutsFilters.filters.status;
  const [checkoutsReservationFilter, setCheckoutsReservationFilter] =
    checkoutsFilters.filters.reservation;
  const [checkoutsSessionsFilter, setCheckoutsSessionsFilter] =
    checkoutsFilters.filters.sessions;
  const pullRequestsFilters = useLiftableFilters(
    {
      branch: useStoredFilter("minions.pull-requests-filter.branch"),
      repository: useStoredFilter("minions.pull-requests-filter.repository"),
      number: useStoredFilter("minions.pull-requests-filter.number"),
      ticket: useStoredFilter("minions.pull-requests-filter.ticket"),
      text: useStoredFilter("minions.pull-requests-filter.text"),
      checkout: useStoredFilter("minions.pull-requests-filter.checkout"),
      git: useStoredFilter("minions.pull-requests-filter.git"),
      status: useStoredFilter("minions.pull-requests-filter.status"),
      reservation: useStoredFilter("minions.pull-requests-filter.reservation"),
      sessions: useStoredFilter("minions.pull-requests-filter.sessions"),
    },
    here.visit,
  );
  const [pullRequestsBranchFilter, setPullRequestsBranchFilter] =
    pullRequestsFilters.filters.branch;
  const [pullRequestsRepositoryFilter, setPullRequestsRepositoryFilter] =
    pullRequestsFilters.filters.repository;
  const [pullRequestsNumberFilter, setPullRequestsNumberFilter] =
    pullRequestsFilters.filters.number;
  const [pullRequestsTicketFilter, setPullRequestsTicketFilter] =
    pullRequestsFilters.filters.ticket;
  const [pullRequestsTextFilter, setPullRequestsTextFilter] =
    pullRequestsFilters.filters.text;
  const [pullRequestsCheckoutFilter, setPullRequestsCheckoutFilter] =
    pullRequestsFilters.filters.checkout;
  const [pullRequestsGitFilter, setPullRequestsGitFilter] =
    pullRequestsFilters.filters.git;
  const [pullRequestsStatusFilter, setPullRequestsStatusFilter] =
    pullRequestsFilters.filters.status;
  const [pullRequestsReservationFilter, setPullRequestsReservationFilter] =
    pullRequestsFilters.filters.reservation;
  const [pullRequestsSessionsFilter, setPullRequestsSessionsFilter] =
    pullRequestsFilters.filters.sessions;
  const [pullRequestSorts, setPullRequestSorts] = useState<
    ColumnSort<PullRequestSortKey>[]
  >([{ key: "number", descending: true }]);
  const [checkoutNameFilter, setCheckoutNameFilter] = useWorkspaceFilter(
    "checkout",
    workspaceHash,
    workspaceVisit,
  );
  const [workspaceRepositoryFilter, setWorkspaceRepositoryFilter] =
    useWorkspaceFilter("repository", workspaceHash, workspaceVisit);
  const [workspaceTicketFilter, setWorkspaceTicketFilter] = useWorkspaceFilter(
    "ticket",
    workspaceHash,
    workspaceVisit,
  );
  const [workspaceDescriptionFilter, setWorkspaceDescriptionFilter] =
    useWorkspaceFilter("description", workspaceHash, workspaceVisit);
  const [workspacePrFilter, setWorkspacePrFilter] = useWorkspaceFilter(
    "pr",
    workspaceHash,
    workspaceVisit,
  );
  const [workspaceBranchFilter, setWorkspaceBranchFilter] = useWorkspaceFilter(
    "branch",
    workspaceHash,
    workspaceVisit,
  );
  // "" shows either, otherwise "reserved" or "unreserved".
  const [workspaceReservationFilter, setWorkspaceReservationFilter] =
    useWorkspaceFilter("reservation", workspaceHash, workspaceVisit);
  const [workspaceSessionsFilter, setWorkspaceSessionsFilter] =
    useWorkspaceFilter("sessions", workspaceHash, workspaceVisit);
  // "" shows either, otherwise "yes" or "no"; pending or unknown checks match neither.
  const [workspaceChecksFilter, setWorkspaceChecksFilter] = useWorkspaceFilter(
    "checks",
    workspaceHash,
    workspaceVisit,
  );
  // "" shows any, otherwise a checkoutApprovalState; checkouts without a synced PR match none.
  const [workspaceApprovalFilter, setWorkspaceApprovalFilter] =
    useWorkspaceFilter("approval", workspaceHash, workspaceVisit);
  // "" shows any, otherwise a reviewAnalysisTone: "attention" or "clear".
  const [workspaceAnalysisFilter, setWorkspaceAnalysisFilter] =
    useWorkspaceFilter("analysis", workspaceHash, workspaceVisit);
  // "" shows any, otherwise "clean", "uncommitted", "local", or "gone".
  const [workspaceGitFilter, setWorkspaceGitFilter] = useWorkspaceFilter(
    "git",
    workspaceHash,
    workspaceVisit,
  );
  // "" shows any, otherwise a PR status column label such as "Open" or "No PR".
  const [workspacePrStatusFilter, setWorkspacePrStatusFilter] =
    useWorkspaceFilter("prStatus", workspaceHash, workspaceVisit);
  // "" shows either, otherwise "yes" or "no"; merged PRs and unknown snapshots match neither.
  const [workspaceConflictsFilter, setWorkspaceConflictsFilter] =
    useWorkspaceFilter("conflicts", workspaceHash, workspaceVisit);
  // Comma-separated work item statuses; empty shows any.
  const [workspaceStatusFilter, setWorkspaceStatusFilter] = useWorkspaceFilter(
    "status",
    workspaceHash,
    workspaceVisit,
  );
  // The row whose work item history is open, and those work items.
  const [history, setHistory] = useState<{
    view: string;
    subject: string;
    itemIds: string[];
  } | null>(null);
  const historyItemIds =
    history?.view === view ? [...history.itemIds].sort() : [];
  // The ticket whose description modal is open.
  const [descriptionTicketId, setDescriptionTicketId] = useState<string | null>(
    null,
  );
  // A checkout link elsewhere on the page (sessions menu, hover cards, the
  // agent inbox) shows its Checkouts row, leaving any open session.
  useEffect(() => {
    const show = (event: Event) => {
      closeSessionPanels();
      navigate(checkoutRowPath((event as CustomEvent<string>).detail));
    };
    window.addEventListener(SHOW_CHECKOUT_ROW, show);
    return () => window.removeEventListener(SHOW_CHECKOUT_ROW, show);
  }, []);
  // Tracked-ticket filters are saved in this browser. A /tickets/<identifier>
  // link filters to that ticket for this visit only, leaving them untouched;
  // changing a filter there keeps what the link showed, saves it, and leaves
  // the link's path.
  const storedTicketFilters = {
    search: useTicketFilter("search"),
    identifier: useTicketFilter("identifier"),
    team: useTicketFilter("team"),
    cycle: useTicketFilter("cycle"),
    linearStatus: useTicketFilter("linearStatus"),
    archived: useTicketFilter("archived"),
    hasCheckout: useTicketFilter("hasCheckout"),
    sessions: useTicketFilter("sessions"),
  };
  const linkedTicket = route.view === "tickets" ? route.ticket : undefined;
  // Edits made in one go there (such as Clear filters) build on each other.
  const linkedEdits = useRef<Record<string, string> | null>(null);
  linkedEdits.current = null;
  const ticketFilter = (field: keyof typeof storedTicketFilters) => {
    const linkedValue = (name: string) =>
      name === "identifier" ? linkedTicket! : "";
    const value = linkedTicket
      ? linkedValue(field)
      : storedTicketFilters[field][0];
    const setValue = (next: string) => {
      if (!linkedTicket) return storedTicketFilters[field][1](next);
      const edits = (linkedEdits.current ??= Object.fromEntries(
        Object.keys(storedTicketFilters).map((name) => [
          name,
          linkedValue(name),
        ]),
      ));
      edits[field] = next;
      for (const [name, [, save]] of Object.entries(storedTicketFilters))
        save(edits[name]);
      navigate(routePath({ view: "tickets", tab: "tracked" }), {
        replace: true,
      });
    };
    return [value, setValue] as const;
  };
  const [manualTicketSearch, setSearch] = ticketFilter("search");
  const [ticketTerm, setTicketTerm] = useState("");
  const ticketsTab = lastTabs.current.tickets;
  const setTicketsTab = (tab: string) =>
    go({ view: "tickets", tab: tab as TicketsTab });
  const ticketsBar = useRef<HTMLDivElement>(null);
  usePanelCap(ticketsBar, view === "tickets", ticketsTab);
  const search = manualTicketSearch;
  const [ticketIdentifier, setTicketIdentifier] = ticketFilter("identifier");
  const [ticketTeam, setTicketTeam] = ticketFilter("team");
  const ticketTeams = parseStoredList(ticketTeam);
  const [ticketCycle, setTicketCycle] = ticketFilter("cycle");
  const ticketCycles = parseStoredList(ticketCycle);
  const [ticketLinearStatus, setTicketLinearStatus] =
    ticketFilter("linearStatus");
  const [ticketArchived, setTicketArchived] = ticketFilter("archived");
  const [ticketHasCheckout, setTicketHasCheckout] = ticketFilter("hasCheckout");
  const [ticketSessions, setTicketSessions] = ticketFilter("sessions");
  const [directoriesNameFilter, setDirectoriesNameFilter] = useStoredFilter(
    "minions.directories-filter.name",
  );
  const [directoriesSessionsFilter, setDirectoriesSessionsFilter] =
    useStoredFilter("minions.directories-filter.sessions");
  const [ticketSorts, setTicketSorts] = useState<ColumnSort<TicketSortKey>[]>(
    [],
  );
  const ticketOptions = {
    identifier: ticketIdentifier,
    linearStatus: ticketLinearStatus,
    teams: ticketTeams,
    cycles: ticketCycles,
    archived: ticketArchived === "" ? undefined : ticketArchived === "true",
    hasCheckout:
      ticketHasCheckout === "" ? undefined : ticketHasCheckout === "true",
    hasSession: hasSession(ticketSessions),
    sort: ticketSorts.map(({ key, descending }) =>
      descending ? `-${key}` : key,
    ),
  };
  const ticketsVisible = view === "tickets" && ticketsTab === "tracked";
  const ticketInput = ticketListInput(search, ticketOptions);
  const trackedTickets = useInfiniteTable<
    Ticket,
    Awaited<ReturnType<typeof loadTicketPage>>
  >({
    key: ["dashboard", "tracked-tickets", dashboardActor, ticketInput],
    enabled: ticketsVisible,
    interval: 60_000,
    loadPage: (offset, signal) => loadTicketPage(offset, ticketInput, signal),
  });
  const ticketMetadata = useQuery({
    queryKey: ["dashboard", "ticket-metadata", dashboardActor],
    queryFn: ({ signal }) => loadTicketMetadata(signal),
    enabled: ticketsVisible,
    refetchInterval: 60_000,
  });
  const sessionSnapshot = useSessionSnapshot(
    true,
    view === "work" || view === "checkouts",
  );
  const workspaceInbox = useInboxAttentionSnapshot();
  const [workspaceQuickFilter, setWorkspaceQuickFilter] =
    useState<SummaryCategory | null>(null);
  useEffect(() => {
    setWorkspaceQuickFilter(null);
  }, [workspaceVisit]);
  const approvalCheckouts =
    view === "work" &&
    !workspaceInbox.isError &&
    workspaceInbox.data &&
    !sessionSnapshot.isError &&
    sessionSnapshot.data
      ? pendingToolApprovalCheckouts(
          workspaceInbox.data,
          sessionSnapshot.data.runs,
        )
      : undefined;
  const activeSessions = hasActiveSessions(sessionSnapshot.data);
  // The Sessions filters depend on which checkouts have an open session, so the
  // tables reload when that changes instead of at their next poll.
  const occupiedCheckouts = sessionSnapshot.data
    ? [
        ...new Set([
          ...sessionSnapshot.data.occupied_checkouts,
          ...[...sessionSnapshot.data.runs, ...sessionSnapshot.data.terminals]
            .filter((session) => !session.closed)
            .map((session) => session.checkout_id),
        ]),
      ]
        .sort()
        .join()
    : null;
  const previousOccupied = useRef(occupiedCheckouts);
  useEffect(() => {
    const previous = previousOccupied.current;
    previousOccupied.current = occupiedCheckouts;
    if (previous === null || previous === occupiedCheckouts) return;
    for (const table of ["checkout-table", "tracked-tickets", "scan-roots"])
      void cache.invalidateQueries({ queryKey: ["dashboard", table] });
  }, [cache, occupiedCheckouts]);
  const refreshSettings = useRefreshSettings();
  const gitRefreshInterval = refreshSettings.data
    ? (activeSessions
        ? refreshSettings.data.git_active_seconds
        : refreshSettings.data.git_idle_seconds) * 1000
    : false;
  const gitState = useQuery({
    queryKey: ["git-state"],
    queryFn: () => unwrap(rpc.refreshGitState({ headers: headers() })),
    enabled:
      !!refreshSettings.data && (view === "work" || view === "checkouts"),
    staleTime: gitRefreshInterval || 0,
    refetchOnWindowFocus: "always",
    refetchIntervalInBackground: false,
    refetchInterval: gitRefreshInterval,
  });
  useEffect(() => {
    if (gitState.dataUpdatedAt && gitState.data?.refreshed) {
      void cache.invalidateQueries({ queryKey: ["dashboard", "view"] });
      void cache.invalidateQueries({
        queryKey: ["dashboard", "checkout-table"],
      });
    }
  }, [cache, gitState.dataUpdatedAt]);
  const query = useQuery({
    queryKey: ["dashboard", "view", dashboardActor, historyItemIds],
    gcTime: 0,
    queryFn: () => loadDashboard(cache, { historyItemIds }),
    placeholderData: keepPreviousData,
    refetchOnWindowFocus: "always",
    refetchIntervalInBackground: false,
    refetchInterval: (query) => {
      if (
        view === "settings" ||
        view === "tmux" ||
        view === "documents" ||
        view === "plans"
      )
        return false;
      const data = query.state.data;
      const activeWork = data?.items.some(
        (item) => item.preparation === "running",
      );
      return activeWork ? 5_000 : 60_000;
    },
  });
  const [receivedAt, setReceivedAt] = useState<number | null>(null);
  const [manualRefreshing, setManualRefreshing] = useState(false);
  useEffect(() => {
    if (query.dataUpdatedAt > 0 && !query.isPlaceholderData) {
      setReceivedAt(query.dataUpdatedAt);
    }
  }, [query.dataUpdatedAt, query.isPlaceholderData]);
  const [ticketSearchActive, setTicketSearchActive] = useState(false);
  const [ticketSearchFilters, setTicketSearchFilters] =
    useState<TicketSearchFilters>(loadTicketSearchFilters);
  useEffect(() => {
    try {
      if (
        Object.values(ticketSearchFilters).some((values) => values.length > 0)
      ) {
        localStorage.setItem(
          "minions.ticket-search-filters",
          JSON.stringify(ticketSearchFilters),
        );
      } else {
        localStorage.removeItem("minions.ticket-search-filters");
      }
    } catch {
      /* Search still works when browser storage is unavailable. */
    }
  }, [ticketSearchFilters]);
  const searchSystems = useSearchSystems(
    query.data?.ticketSystems,
    query.data?.session,
  );
  const includesLinear = searchSystems.selected.some(
    (s) => s.provider === "linear",
  );
  const hasTicketSearchFilters =
    includesLinear &&
    Object.values(ticketSearchFilters).some((ids) => ids.length > 0);
  const [requestedTerm, setRequestedTerm] = useState("");
  const [searchCursors, setSearchCursors] = useState<Record<string, string>>(
    {},
  );
  const ticketSearchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (view !== "tickets" || ticketsTab !== "search") {
      setTicketSearchActive(false);
      return;
    }
    if (!ticketSearchActive) return;
    ticketSearchTimer.current = setTimeout(() => {
      setSearchCursors({});
      setRequestedTerm(ticketTerm.trim());
    }, 400);
    return () => {
      if (ticketSearchTimer.current) clearTimeout(ticketSearchTimer.current);
    };
  }, [ticketTerm, view, ticketSearchActive, ticketsTab]);
  const searchEnabled =
    ticketSearchActive &&
    ticketsTab === "search" &&
    view === "tickets" &&
    requestedTerm === ticketTerm.trim();
  const searchTargets = searchSystems.selected.filter(
    (system) =>
      !!ticketTerm.trim() ||
      (system.provider === "linear" && hasTicketSearchFilters),
  );
  const searchOptions = (source: "tracked" | "live") =>
    searchTargets.map((system) => {
      const cursor = searchCursors[source + system.id];
      const filters = system.provider === "linear" ? ticketSearchFilters : {};
      return {
        queryKey: [
          "ticket-search",
          query.data?.session.user_id,
          system.id,
          source,
          requestedTerm,
          filters,
          cursor,
        ],
        queryFn: () =>
          unwrap(
            rpc.searchProviderTickets({
              headers: headers(),
              input: {
                ticketSystemId: system.id,
                term: requestedTerm,
                cursor,
                tracked: source === "tracked",
                ...filters,
              },
            }),
          ) as Promise<TicketSearchResult>,
        enabled: searchEnabled,
        retry: false,
        refetchOnWindowFocus: false,
      };
    });
  const trackedSearch = useQueries({ queries: searchOptions("tracked") });
  const liveSearch = useQueries({ queries: searchOptions("live") });
  const searchingTickets = [...trackedSearch, ...liveSearch].some(
    (q) => q.isFetching,
  );
  const searchTickets = () => {
    setTicketSearchActive(true);
    if (ticketSearchTimer.current) clearTimeout(ticketSearchTimer.current);
    setSearchCursors({});
    if (searchEnabled && !Object.keys(searchCursors).length)
      void cache.invalidateQueries({ queryKey: ["ticket-search"] });
    setRequestedTerm(ticketTerm.trim());
  };
  const [dialog, setDialog] = useState<DialogConfig | null>(null);
  const [notice, setNotice] = useState(() => {
    const result = document.getElementById("app")?.dataset.linear || null;
    switch (result) {
      case null:
        return "";
      case "connected":
        return "Linear connected for your account. Search for a ticket to get started.";
      case "configure_first":
        return "Linear OAuth isn't set up yet. An administrator must enter the OAuth app's client ID and secret in Settings → Tickets → OAuth app settings.";
      case "denied":
        return "Linear authorization was cancelled. Nothing changed.";
      default:
        return "Linear authorization did not complete. Check the OAuth app settings and reconnect; the server log names the cause.";
    }
  });
  // Notices other parts of the page ask for, e.g. that a linked session ended.
  useEffect(() => {
    const show = (event: Event) =>
      setNotice((event as CustomEvent<string>).detail);
    window.addEventListener(SHOW_NOTICE, show);
    return () => window.removeEventListener(SHOW_NOTICE, show);
  }, []);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), 5_000);
    return () => clearTimeout(timer);
  }, [notice]);
  const [busy, setBusy] = useState(false);
  const refresh = () => {
    void cache.invalidateQueries({ queryKey: ["dashboard"] });
  };
  function clearUnreservedFilter() {
    if (view === "work" && workspaceReservationFilter === "unreserved") {
      setWorkspaceReservationFilter("");
    }
  }
  async function refreshDashboard() {
    setManualRefreshing(true);
    try {
      await unwrap(
        rpc.refreshGitState({ headers: headers(), input: { force: true } }),
      );
      // Only queries on screen refetch, so the session lists cost nothing
      // on other views.
      await Promise.all([
        cache.invalidateQueries({ queryKey: ["dashboard"] }),
        cache.invalidateQueries({ queryKey: ["linear-teams"] }),
        cache.invalidateQueries({ queryKey: ["tmux-sessions"] }),
        cache.invalidateQueries({ queryKey: workspaceSessionsKey }),
      ]);
    } catch (error) {
      setNotice(
        error instanceof Error
          ? error.message
          : "Could not refresh the workspace",
      );
    } finally {
      setManualRefreshing(false);
    }
  }
  const run = async (fn: () => Promise<unknown>, message = "Updated") => {
    setBusy(true);
    setNotice("");
    try {
      await fn();
      setNotice(message);
      refresh();
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Action failed");
    } finally {
      setBusy(false);
    }
  };
  const d = query.data;
  const openSession = openSessionLabel(
    parseSessionPath(here.path),
    sessionSnapshot.data,
    d?.checkouts,
    harnesses,
  );
  const titleView = sessionOpen ? "tmux" : view;
  // The saved name of the open plan, or of the skill open in Settings' editor.
  const openName =
    route.view === "plans"
      ? openPlan?.name
      : route.view === "settings" && route.skillId
        ? skillDefinitions?.find(({ id }) => id === route.skillId)?.label
        : undefined;
  const tabLabel = sessionOpen
    ? openSession &&
      [openSession.checkout, openSession.name].filter(Boolean).join(" · ")
    : // A plan has tabs of its own; a skill is within its tab.
      (route.view === "plans"
        ? [openName, routeTabLabel(route)]
        : [routeTabLabel(route), openName]
      )
        .filter(Boolean)
        .join(" · ");
  const pageTitle = tabLabel
    ? `${VIEW_TITLES[titleView]} · ${tabLabel}`
    : VIEW_TITLES[titleView];
  // The browser tab names the page, so history and bookmarks can tell them apart.
  useEffect(() => {
    document.title = `${pageTitle} · ${appName}`;
  }, [pageTitle]);
  const hasDirectories = !!d?.roots.some((root) => root.enabled);
  // A session in a scan root links to that folder's record, which isn't in the
  // Checkouts table.
  const linkedScanRoot =
    route.view === "checkouts" &&
    isScanRoot(d?.checkouts.find((c) => c.id === route.checkoutId));
  useEffect(() => {
    if (linkedScanRoot)
      navigate(routePath({ view: "directories", tab: "active" }), {
        replace: true,
      });
  }, [linkedScanRoot]);
  const isWork = view === "work";
  const activeCheckoutSorts = checkoutSorts.filter(({ key }) =>
    [
      "ticket",
      "checkout",
      "root",
      "repository",
      "branch",
      "gitStatus",
    ].includes(key),
  );
  const checkoutTableFilters = {
    name: (isWork ? checkoutNameFilter : checkoutsNameFilter)
      .trim()
      .toLowerCase(),
    ticket: (isWork ? workspaceTicketFilter : checkoutsTicketFilter)
      .trim()
      .toLowerCase(),
    text: (isWork ? workspaceDescriptionFilter : checkoutsDescriptionFilter)
      .trim()
      .toLowerCase(),
    number: (isWork ? workspacePrFilter : checkoutsPrFilter)
      .trim()
      .replace(/^#/, ""),
    branch: (isWork ? workspaceBranchFilter : checkoutsBranchFilter)
      .trim()
      .toLowerCase(),
    repositories: filterValues(
      isWork ? workspaceRepositoryFilter : checkoutsRepositoryFilter,
    ),
    reservation: isWork
      ? workspaceReservationFilter
      : checkoutsReservationFilter,
    sessions: isWork ? workspaceSessionsFilter : checkoutsSessionsFilter,
    git: filterValues(isWork ? workspaceGitFilter : checkoutsGitFilter),
    statuses: filterValues(
      isWork ? workspaceStatusFilter : checkoutsStatusFilter,
    ).filter((status) => status in labels),
    prStatus: isWork ? filterValues(workspacePrStatusFilter) : [],
    checks: isWork ? workspaceChecksFilter : "",
    approval: isWork ? workspaceApprovalFilter : "",
    analysis: isWork ? workspaceAnalysisFilter : "",
    conflicts: isWork ? workspaceConflictsFilter : "",
    quick: isWork ? workspaceQuickFilter : null,
    approvalIds:
      isWork && approvalCheckouts ? [...approvalCheckouts].sort() : undefined,
  };
  const prTableFilters = {
    name: pullRequestsCheckoutFilter.trim().toLowerCase(),
    number: pullRequestsNumberFilter.trim().replace(/^#/, ""),
    text: pullRequestsTextFilter.trim().toLowerCase(),
    ticket: pullRequestsTicketFilter.trim().toLowerCase(),
    branch: pullRequestsBranchFilter.trim().toLowerCase(),
    repositories: filterValues(pullRequestsRepositoryFilter),
    git: filterValues(knownGitFilter(pullRequestsGitFilter)),
    prStatus: filterValues(knownPrStatusFilter(pullRequestsStatusFilter)),
    reservation: pullRequestsReservationFilter,
    sessions: pullRequestsSessionsFilter,
  };
  const tableInterval = (pages: { active?: boolean }[]) =>
    activeSessions ||
    pages.some((page) => page.active) ||
    d?.items.some((item) => item.preparation === "running")
      ? 5_000
      : 60_000;
  const checkoutTable = useCheckoutTable(
    isWork ? "work" : "checkouts",
    checkoutTableFilters,
    isWork ? checkoutSorts : activeCheckoutSorts,
    isWork || view === "checkouts",
    tableInterval,
  );
  const approvalRevision = JSON.stringify(checkoutTableFilters.approvalIds);
  useEffect(() => {
    if (isWork)
      void cache.invalidateQueries({
        queryKey: [
          "dashboard",
          "checkout-table",
          dashboardActor,
          { view: "work" },
        ],
      });
  }, [cache, isWork, approvalRevision]);
  const pullRequestsTable = useCheckoutTable(
    "pullRequests",
    prTableFilters,
    pullRequestSorts,
    view === "pullRequests",
    tableInterval,
  );
  const removedCheckoutsTable = useInfiniteTable<
    { id: string; path: string },
    {
      results: { id: string; path: string }[];
      offset: number;
      limit: number;
      count?: number | null;
      hasMore: boolean;
    }
  >({
    key: ["dashboard", "removed-checkouts", dashboardActor],
    enabled: view === "directories" && directoriesTab === "removed",
    interval: 60_000,
    loadPage: (offset, signal) =>
      unwrap(
        rpc.listRemovedCheckouts({
          headers: headers(),
          fields: ["id", "path"],
          fetchOptions: { signal },
          page: { offset, limit: TABLE_PAGE_SIZE, count: true },
        }),
      ),
  });
  const idleTimeoutMinutes = d?.session.idle_effective_minutes;
  useEffect(() => {
    if (typeof idleTimeoutMinutes === "number")
      setIdleTimeoutMinutes(idleTimeoutMinutes);
  }, [idleTimeoutMinutes]);
  // A row's PR health is its PR's report, keyed by URL, whether or not the
  // checkout holds a work item. DOM ids use the work item's id when there is one.
  const rowSubject = (dir: Checkout, item: WorkItem | undefined) =>
    reviewSubject(item?.id ?? dir.id, dir.report ?? undefined);
  const jumpTable = view === "pullRequests" ? pullRequestsTable : checkoutTable;
  const jumpFilters =
    view === "pullRequests" ? pullRequestsFilters : checkoutsFilters;
  const canJump =
    !!d && (view === "work" || view === "pullRequests" || view === "checkouts");
  useEffect(() => {
    if (!checkoutJump || !canJump) return;
    const controller = new AbortController();
    let frame = 0;
    const prefix =
      view === "work"
        ? "workspace-checkout-"
        : view === "pullRequests"
          ? "pull-request-row-"
          : "checkouts-checkout-";
    const anchor = prefix + checkoutJump.id;
    const focus = () => {
      scrollToWorkspaceCheckout(`#${anchor}`);
      setCheckoutJump(null);
    };
    if (document.getElementById(anchor)) frame = requestAnimationFrame(focus);
    else {
      void jumpTable
        .locate(checkoutJump.id, controller.signal)
        .then((found) => {
          if (controller.signal.aborted) return;
          if (found) {
            frame = requestAnimationFrame(focus);
          } else if (
            checkoutJump.linked &&
            view !== "work" &&
            Object.values(jumpFilters.filters).some(([value]) => !!value)
          ) {
            jumpFilters.lift();
          } else {
            setCheckoutJump(null);
          }
        })
        .catch((error: Error) => {
          if (controller.signal.aborted) return;
          setNotice(error.message);
          setCheckoutJump(null);
        });
    }
    return () => {
      controller.abort();
      cancelAnimationFrame(frame);
    };
  }, [canJump, checkoutJump, jumpTable.identity, view]);
  const description = useQuery({
    queryKey: [
      "dashboard",
      "ticket-detail",
      dashboardActor,
      descriptionTicketId,
    ],
    queryFn: ({ signal }) => loadTicketsById([descriptionTicketId!], signal),
    enabled: !!descriptionTicketId,
    initialData: () => {
      const ticket =
        trackedTickets.rows.find((t) => t.id === descriptionTicketId) ??
        d?.tickets.find((t) => t.id === descriptionTicketId);
      return ticket ? [ticket] : undefined;
    },
    staleTime: 0,
    gcTime: 0,
  });
  const descriptionTicket = descriptionTicketId
    ? (description.data?.[0] ??
      trackedTickets.rows.find((t) => t.id === descriptionTicketId) ??
      d?.tickets.find((t) => t.id === descriptionTicketId))
    : undefined;
  // Shows a tracked ticket by filtering the tracked tickets table to it.
  const showTrackedTicket = (identifier: string) =>
    navigate(ticketRowPath(identifier));
  const ticketItems = (t: Ticket) =>
    d?.items.filter(
      (i) =>
        i.ticketId === t.id ||
        i.additionalTickets.some((ticket) => ticket.id === t.id),
    ) || [];
  const ticketHasReservations = (ticket: Ticket) => {
    const itemIds = new Set(ticketItems(ticket).map((item) => item.id));
    return (
      d?.reservations.some((reservation) =>
        itemIds.has(reservation.workItemId),
      ) ?? false
    );
  };
  const deleteTicket = (ticket: Ticket) =>
    setDialog({
      title: `Delete ${ticket.identifier}?`,
      description:
        "This permanently deletes the ticket from the application and its unshared local workflow records. The original issue is unchanged. Tickets with current or past reservations cannot be deleted.",
      danger: true,
      submit: "Delete ticket",
      onSubmit: async () => {
        await unwrap(
          rpc.deleteTicket({
            headers: headers(),
            input: { ticketId: ticket.id },
          }),
        );
        await cache.invalidateQueries({ queryKey: ["ticket-search"] });
        setNotice("Ticket deleted");
      },
    });
  const filtered = trackedTickets.rows;
  const reservedCheckouts = (ticket: Ticket) => {
    const itemIds = new Set(ticketItems(ticket).map((item) => item.id));
    const checkoutIds = new Set(
      d?.reservations
        .filter(
          (reservation) =>
            !reservation.releasedAt && itemIds.has(reservation.workItemId),
        )
        .map((reservation) => reservation.checkoutId),
    );
    return (
      d?.checkouts.filter((checkout) => checkoutIds.has(checkout.id)) || []
    ).sort((left, right) =>
      (
        left.title ||
        left.path.split("/").filter(Boolean).at(-1) ||
        left.path
      ).localeCompare(
        right.title ||
          right.path.split("/").filter(Boolean).at(-1) ||
          right.path,
        undefined,
        { sensitivity: "base" },
      ),
    );
  };
  const openTicketWorkspace = (identifier: string) => {
    go({ view: "work", ticket: identifier });
    window.scrollTo({ top: 0, left: 0, behavior: "instant" });
  };
  const ticketSortHeader = (key: TicketSortKey, label: string) => {
    const index = ticketSorts.findIndex((sort) => sort.key === key);
    const sort = ticketSorts[index];
    return (
      <button
        id={
          key === "checkout"
            ? "sort-tickets-reserved-checkout"
            : `sort-tickets-${key}`
        }
        className="quiet small"
        title="Click to sort. Shift-click to add or change a secondary sort."
        aria-label={`Sort by ${label}${sort ? `, ${sort.descending ? "descending" : "ascending"}, order ${index + 1}` : ""}`}
        onClick={(event) => {
          setTicketSorts((current) =>
            toggleCheckoutSort(current, key, event.shiftKey),
          );
        }}
      >
        {label}
        {sort && (
          <span className="sort-precedence">
            {sort.descending ? "↓" : "↑"}
            {index + 1}
          </span>
        )}
      </button>
    );
  };
  const ticketAriaSort = (key: string) => {
    const index = ticketSorts.findIndex((sort) => sort.key === key);
    if (index < 0) return "none";
    if (index > 0) return "other";
    return ticketSorts[0].descending ? "descending" : "ascending";
  };
  const archiveTicket = (ticket: Ticket) =>
    void run(
      () =>
        unwrap(
          rpc.setTicketArchived({
            headers: headers(),
            identity: ticket.id,
            input: { archived: !ticket.archived },
          }),
        ),
      ticket.archived ? "Ticket unarchived" : "Ticket archived",
    );
  // One row per reserved checkout, or one row for a ticket without any.
  type TicketRow = {
    ticket: Ticket;
    checkout: Dashboard["checkouts"][number] | null;
    first: boolean;
    last: boolean;
  };
  const ticketRows = filtered.flatMap((ticket): TicketRow[] => {
    const checkouts = reservedCheckouts(ticket);
    return checkouts.length
      ? checkouts.map((checkout, index) => ({
          ticket,
          checkout,
          first: index === 0,
          last: index === checkouts.length - 1,
        }))
      : [{ ticket, checkout: null, first: true, last: true }];
  });
  const columns: {
    id: string;
    header: React.ReactNode;
    cell: (row: TicketRow) => React.ReactNode;
  }[] = [
    {
      id: "actions",
      header: "Actions",
      cell: (row) => {
        const checkout = row.checkout;
        const reservation =
          checkout &&
          d?.reservations.find(
            (r) => r.checkoutId === checkout.id && !r.releasedAt,
          );
        const item = d?.items.find((i) => i.id === reservation?.workItemId);
        return (
          <div className="stack-tight">
            {checkout && (
              <AgentActions
                checkout={checkout}
                ticket={d?.tickets.find((t) => t.id === item?.ticketId)}
                workItemId={item?.id}
                repository={
                  d?.repositories.find((r) => r.id === checkout.repositoryId)
                    ?.name || ""
                }
                disabled={
                  !checkout.available || item?.preparation === "running"
                }
                onUnreserve={item ? () => unreserveCheckout(item) : undefined}
              />
            )}
            {/* A ticket with several checkouts spans several rows; its own
                actions sit at the bottom of the last. */}
            {row.last && (
              <div className="row-actions">
                {historyButton(
                  `ticket-${row.ticket.id}`,
                  ticketItemIds(row.ticket),
                  row.ticket.identifier,
                )}
                <button
                  id={`archive-ticket-${row.ticket.id}`}
                  type="button"
                  className="secondary small"
                  aria-busy={busy}
                  disabled={busy}
                  aria-label={`${row.ticket.archived ? "Unarchive" : "Archive"} ${row.ticket.identifier}`}
                  onClick={() => archiveTicket(row.ticket)}
                >
                  {row.ticket.archived ? "Unarchive" : "Archive"}
                </button>
                <IconButton
                  id={`delete-ticket-${row.ticket.id}`}
                  icon="hero-trash"
                  danger
                  label={`Delete ${row.ticket.identifier}`}
                  tooltip={
                    ticketHasReservations(row.ticket)
                      ? "Tickets with current or past reservations cannot be deleted"
                      : `Delete ${row.ticket.identifier} from the application`
                  }
                  busy={busy}
                  disabled={busy || ticketHasReservations(row.ticket)}
                  onClick={() => deleteTicket(row.ticket)}
                />
              </div>
            )}
          </div>
        );
      },
    },
    {
      id: "identifier",
      header: ticketSortHeader("identifier", "ID"),
      cell: (row) => (
        <TicketLink
          ticket={row.ticket}
          to={routePath({ view: "work", ticket: row.ticket.identifier })}
        />
      ),
    },
    {
      id: "archived",
      header: ticketSortHeader("archived", "Archived"),
      cell: (row) =>
        row.ticket.archived ? (
          <span
            className="hero-check size-4"
            role="img"
            aria-label="Archived"
          />
        ) : null,
    },
    {
      id: "title",
      header: ticketSortHeader("title", "Title"),
      cell: (row) => (
        <span
          className="ticket-name"
          title={
            row.ticket.title.length > TICKET_NAME_MAX_LENGTH
              ? row.ticket.title
              : undefined
          }
        >
          {row.ticket.title.length > TICKET_NAME_MAX_LENGTH
            ? `${row.ticket.title.slice(0, TICKET_NAME_MAX_LENGTH)}…`
            : row.ticket.title}
        </span>
      ),
    },
    {
      id: "description",
      header: "Description",
      cell: (row) =>
        row.first && (
          <TicketDescriptionButton
            id={`view-ticket-description-${row.ticket.id}`}
            ticket={row.ticket}
            onOpen={() => setDescriptionTicketId(row.ticket.id)}
          />
        ),
    },
    {
      id: "cycle",
      header: ticketSortHeader("cycle", "Cycle"),
      cell: (row) =>
        row.ticket.cycle && (
          <CycleLink
            cycle={row.ticket.cycle}
            team={row.ticket.teamKey}
            url={row.ticket.cycleUrl}
          />
        ),
    },
    {
      id: "linear_created_at",
      header: ticketSortHeader("linear_created_at", "Created"),
      cell: (row) =>
        row.ticket.linearCreatedAt ? (
          date(row.ticket.linearCreatedAt)
        ) : (
          <span className="muted">Unknown</span>
        ),
    },
    {
      id: "checkout",
      header: ticketSortHeader("checkout", "Checkout"),
      cell: (row) => {
        const checkout = row.checkout;
        return checkout ? (
          <span className="external-link-actions">
            <a
              id={`ticket-checkout-${row.ticket.id}-${checkout.id}`}
              href={checkoutRowPath(checkout.id)}
              onClick={(event) => openCheckoutRow(event, checkout.id)}
              className="ticket-link ticket-checkout-link"
              data-tooltip={`${checkout.path}\n${CHECKOUTS_ROW_HINT}`}
              aria-label={`View ${checkout.title || checkout.path} in Checkouts for ${row.ticket.identifier}`}
            >
              <LinkIcon kind="checkout" />
              <strong>
                {checkout.title ||
                  checkout.path.split("/").filter(Boolean).at(-1) ||
                  checkout.path}
              </strong>
            </a>
            <CopyIconButton
              text={checkout.path}
              label={`Copy path of ${checkout.title || checkout.path}`}
              tooltip="Copy full path"
            />
          </span>
        ) : (
          <button
            id={`choose-ticket-checkout-${row.ticket.id}`}
            type="button"
            className="secondary"
            onClick={() => attach(row.ticket)}
          >
            Choose a repository or checkout
          </button>
        );
      },
    },
    {
      id: "comment",
      header: "Checkout notes",
      cell: (row) =>
        row.checkout && (
          <CheckoutCommentCell
            id={`ticket-comment-${row.ticket.id}-${row.checkout.id}`}
            checkoutId={row.checkout.id}
            comment={row.checkout.comment}
            wrap
          />
        ),
    },
    {
      id: "pull_request",
      header: "Pull request",
      cell: (row) => {
        const checkout = row.checkout;
        if (checkout) {
          // As in Workspace: the checkout's PR, else its work item's PR on
          // the checkout's branch.
          const reservation = d?.reservations.find(
            (r) => r.checkoutId === checkout.id && !r.releasedAt,
          );
          const pr = d?.prs.find(
            (pr) =>
              pr.workItemId === reservation?.workItemId &&
              pr.head === checkout.branch,
          );
          return checkout.prUrl ? (
            <PullRequestLink
              href={checkout.prUrl}
              title={checkout.prTitle}
              icon
            >
              #{checkout.prNumber}
            </PullRequestLink>
          ) : pr ? (
            <PullRequestLink href={pr.url} title={pr.title} icon>
              #{pr.number}
            </PullRequestLink>
          ) : (
            <span className="muted">No PR</span>
          );
        }
        // A ticket without a checkout shows its work items' PRs, if any.
        const itemIds = new Set(ticketItems(row.ticket).map((item) => item.id));
        const prs = d?.prs.filter((pr) => itemIds.has(pr.workItemId)) ?? [];
        return prs.length ? (
          <div className="stack-tight">
            {prs.map((pr) => (
              <PullRequestLink key={pr.url} href={pr.url} title={pr.title} icon>
                #{pr.number}
              </PullRequestLink>
            ))}
          </div>
        ) : null;
      },
    },
    {
      id: "workflow_status",
      header: ticketSortHeader("workflow_status", "Workflow status"),
      cell: ({ ticket, checkout }) => {
        // A checkout's row shows the work item reserved in it; a ticket
        // without a checkout shows all of its work items.
        const reservation =
          checkout &&
          d?.reservations.find(
            (r) => r.checkoutId === checkout.id && !r.releasedAt,
          );
        const items = ticketItems(ticket).filter(
          (item) => !checkout || item.id === reservation?.workItemId,
        );
        if (!items.length) return <span className="muted">No work item</span>;
        return (
          <div className="stack-tight">
            {items.map((item) => {
              const repository = d?.repositories.find(
                (r) => r.id === item.repositoryId,
              )?.name;
              return (
                <div key={item.id}>
                  {workflowStatusSelect(
                    item,
                    repository
                      ? `${ticket.identifier} in ${repository}`
                      : ticket.identifier,
                  )}
                  {items.length > 1 && <small>{repository}</small>}
                </div>
              );
            })}
          </div>
        );
      },
    },
    {
      id: "linear_status",
      header: ticketSortHeader("linear_status", "Status"),
      cell: (row) => <Badge>{row.ticket.linearStatus || "Unknown"}</Badge>,
    },
    {
      id: "assignee",
      header: ticketSortHeader("assignee", "Assignee"),
      cell: (row) => row.ticket.assignee,
    },
  ];
  const configure = () =>
    setDialog({
      title: "Linear OAuth app settings",
      description: `Register a Linear OAuth application with callback ${location.origin}/integrations/linear/callback. Credentials are encrypted locally using AshCloak. The client settings are shared by this local app. Each signed-in user connects their own Linear account.`,
      fields: [
        { name: "clientId", label: "OAuth client ID" },
        {
          name: "clientSecret",
          label: "OAuth client secret",
          type: "password",
        },
      ],
      submit: "Save encrypted credentials",
      onSubmit: (v) =>
        unwrap(
          rpc.configureLinear({
            headers: headers(),
            input: { clientId: v.clientId, clientSecret: v.clientSecret },
          }),
        ),
    });
  // Lists the branch's PRs so the user can choose one when several match it.
  const choosePullRequest = (
    target: { workItemId: string } | { checkoutId: string },
    title: string,
    current?: number | null,
  ) =>
    run(async () => {
      // Map results keep the server's snake_case keys.
      const { pull_requests } = (await unwrap(
        rpc.branchPullRequests({ headers: headers(), input: target }),
      )) as { pull_requests: unknown[] };
      const prs = pull_requests as {
        number: number;
        title: string;
        state: string;
        isDraft: boolean;
        updatedAt: string;
      }[];
      if (!prs.length && "checkoutId" in target)
        throw new Error("No PRs match this checkout's branch.");
      const save = (number: number) =>
        unwrap(
          "workItemId" in target
            ? rpc.linkPullRequest({
                headers: headers(),
                input: { workItemId: target.workItemId, number },
              })
            : rpc.chooseCheckoutPullRequest({
                headers: headers(),
                input: { checkoutId: target.checkoutId, number },
              }),
        );
      setDialog({
        title,
        description: prs.length
          ? "Several PRs can share a branch. Choose the one to track."
          : "No PRs match this branch. Enter a PR number to link.",
        fields: [
          prs.length
            ? {
                name: "number",
                label: "Pull request",
                type: "radio",
                value: current ? String(current) : undefined,
                options: prs.map((pr) => ({
                  value: String(pr.number),
                  label: `#${pr.number} · ${pr.isDraft && pr.state === "OPEN" ? "DRAFT" : pr.state} · ${pr.title} · updated ${formatDate(pr.updatedAt)}`,
                })),
              }
            : { name: "number", label: "Pull request number", type: "number" },
        ],
        submit: "Use this PR",
        onSubmit: (v) => save(Number(v.number)),
      });
    }, "Choose a PR");
  const configureWorkspace = (current: string | null | undefined) =>
    setDialog({
      title: "Linear workspace",
      description:
        "The slug in your Linear URLs, such as acme in linear.app/acme. Unqualified ticket IDs link there. Without a workspace they stay plain text. You can paste any Linear URL from the workspace. Leave blank to clear.",
      fields: [
        {
          name: "workspace",
          label: "Workspace slug",
          value: current ?? "",
          maxLength: 200,
        },
      ],
      submit: "Save workspace",
      onSubmit: (v) =>
        unwrap(
          rpc.configureLinearWorkspace({
            headers: headers(),
            input: { workspace: v.workspace ?? "" },
          }),
        ),
    });
  const configureApiKey = () =>
    setDialog({
      title: "Use a personal API key",
      description:
        "Create a personal API key in Linear’s Settings → Security & access with Read permission. This key is encrypted and saved only for your user. Saving a valid key switches your connection to API key authentication.",
      fields: [{ name: "apiKey", label: "Personal API key", type: "password" }],
      submit: "Verify & save key",
      onSubmit: (v) =>
        unwrap(
          rpc.configureLinearApiKey({
            headers: headers(),
            input: { apiKey: v.apiKey },
          }),
        ),
    });
  const connectJira = (site = "", email = "") =>
    setDialog({
      title: "Connect Jira Cloud",
      description:
        "Use your Atlassian account email and an API token for this site. Your token is encrypted and saved only for your account. Tracked tickets are shared with this workspace.",
      fields: [
        {
          name: "site",
          label: "Site (acme.atlassian.net)",
          value: site,
          maxLength: 120,
        },
        {
          name: "email",
          type: "email",
          label: "Atlassian email",
          value: email,
          maxLength: 320,
        },
        {
          name: "apiKey",
          type: "password",
          label: "API token",
          maxLength: 4096,
        },
      ],
      submit: "Verify & save",
      onSubmit: ({ site, email, apiKey }) =>
        unwrap(
          rpc.configureJira({
            headers: headers(),
            input: { site, email, apiKey },
          }),
        ),
    });
  const addIssuesRepository = () =>
    setDialog({
      title: "Add GitHub Issues repository",
      description:
        "Everyone in this workspace can search this repository using its configured gh account or the active gh login. Only add repositories you want to share.",
      fields: [
        {
          name: "repository",
          label: "Repository (owner/repository)",
          maxLength: 150,
        },
      ],
      submit: "Verify & add",
      onSubmit: ({ repository }) =>
        unwrap(
          rpc.configureGithubIssues({
            headers: headers(),
            input: { repository },
          }),
        ),
    });
  function systemControls(system: TicketSystem & { enabled: boolean }) {
    return (
      <>
        {!system.enabled && <Badge tone="neutral">Disabled</Badge>}
        {d?.session.admin && (
          <button
            type="button"
            className="secondary small"
            aria-label={
              (system.enabled ? "Disable " : "Enable ") +
              ticketSystemLabel(system)
            }
            onClick={() =>
              setDialog({
                title:
                  (system.enabled ? "Disable " : "Enable ") +
                  ticketSystemLabel(system) +
                  "?",
                description:
                  "This changes search and refresh for everyone in the workspace. Existing tracked tickets and links are kept.",
                submit: system.enabled ? "Disable" : "Enable",
                onSubmit: () =>
                  unwrap(
                    rpc.setTicketSystemEnabled({
                      headers: headers(),
                      input: {
                        ticketSystemId: system.id,
                        enabled: !system.enabled,
                      },
                    }),
                  ),
              })
            }
          >
            {system.enabled ? "Disable" : "Enable"}
          </button>
        )}
      </>
    );
  }
  const attach = (ticket: Ticket) => setWorkspaceTicket(ticket);
  function changeStatus(item: WorkItem, target: string) {
    if (!target || target === item.status) return;
    void run(
      () =>
        unwrap(
          rpc.transition({
            headers: headers(),
            input: {
              workItemId: item.id,
              expectedStatus: item.status,
              target,
            },
          }),
        ),
      "Status updated",
    );
  }
  // `subject` names what the status belongs to, for screen readers.
  function workflowStatusSelect(item: WorkItem, subject: string) {
    return (
      <select
        className="badge workflow-status-chip work-item-status-select"
        data-status={item.status}
        aria-label={`Change workflow status for ${subject}`}
        title="Change the work item status"
        value={item.status}
        disabled={busy}
        onChange={(event) => changeStatus(item, event.target.value)}
      >
        {Object.entries(labels).map(([value, label]) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </select>
    );
  }
  function editProfile() {
    if (!d) return;
    const idleDefault: number = d.session.idle_settings.default_idle_minutes;
    const idleMax: number = d.session.idle_settings.max_idle_minutes;
    setDialog({
      title: "Edit profile",
      description:
        "Your avatar uses the first letters of your first and last names.",
      fields: [
        {
          name: "firstName",
          label: "First name",
          value: d.session.first_name || "",
        },
        {
          name: "lastName",
          label: "Last name",
          value: d.session.last_name || "",
        },
        {
          name: "idleTimeoutMinutes",
          label: "Sign out after inactivity",
          value:
            d.session.idle_timeout_minutes == null
              ? "default"
              : String(d.session.idle_timeout_minutes),
          options: idleTimeoutOptions(
            idleDefault,
            idleMax,
            d.session.idle_timeout_minutes ?? null,
          ),
          warning: (value) => idleTimeoutWarning(value, idleDefault),
        },
      ],
      submit: "Save profile",
      onSubmit: async (values) => {
        const saved = await unwrap(
          rpc.updateUserProfile({
            headers: headers(),
            input: {
              firstName: values.firstName.trim(),
              lastName: values.lastName.trim(),
              idleTimeoutMinutes:
                values.idleTimeoutMinutes === "default"
                  ? null
                  : Number(values.idleTimeoutMinutes),
            },
          }),
        );
        setIdleTimeoutMinutes(saved.idle_effective_minutes as number);
        return saved;
      },
    });
  }
  function pullRequestsPanel() {
    if (!d) return null;
    const filtered = pullRequestsTable.rows.flatMap((dir) => {
      const pr = dir.pullRequest;
      if (!pr) return [];
      const item = d.items.find((item) => item.id === dir.workItemId);
      const ticket = d.tickets.find((ticket) => ticket.id === item?.ticketId);
      const tickets = [
        ...(ticket ? [ticket] : []),
        ...(item?.additionalTickets || []).filter(
          (other) => other.id !== ticket?.id,
        ),
      ];
      return [
        { dir, item, ticket, tickets, ...pr, health: rowSubject(dir, item) },
      ];
    });
    const {
      number: numberFilter,
      text: textFilter,
      ticket: ticketFilter,
      name: nameFilter,
      branch: branchFilter,
      reservation: reservationFilter,
    } = prTableFilters;
    const gitFilter = knownGitFilter(pullRequestsGitFilter);
    const prStatusFilter = knownPrStatusFilter(pullRequestsStatusFilter);
    const metadata = pullRequestsTable.pages.at(-1);
    const repositoryNames = (pullRequestsTable.metadata?.repositories ?? [])
      .slice()
      .sort((a, b) => a.localeCompare(b));
    const repositoryFilters = prTableFilters.repositories.filter((name) =>
      repositoryNames.includes(name),
    );
    const repositoryFilter = repositoryFilters.join(",");
    const sortHeader = (key: PullRequestSortKey, label: string) => {
      const index = pullRequestSorts.findIndex((sort) => sort.key === key);
      const sort = pullRequestSorts[index];
      return (
        <th
          aria-sort={
            index < 0
              ? "none"
              : index > 0
                ? "other"
                : sort.descending
                  ? "descending"
                  : "ascending"
          }
        >
          <button
            id={`sort-pull-requests-${key}`}
            className="quiet small"
            title="Click to sort. Shift-click to add or change a secondary sort."
            aria-label={`Sort by ${label}${sort ? `, ${sort.descending ? "descending" : "ascending"}, order ${index + 1}` : ""}`}
            onClick={(event) =>
              setPullRequestSorts((current) =>
                toggleCheckoutSort(current, key, event.shiftKey),
              )
            }
          >
            {label}
            {sort && (
              <span className="sort-precedence">
                {sort.descending ? "↓" : "↑"}
                {index + 1}
              </span>
            )}
          </button>
        </th>
      );
    };
    const filtering = !!(
      numberFilter ||
      textFilter ||
      ticketFilter ||
      nameFilter ||
      branchFilter ||
      repositoryFilter ||
      gitFilter ||
      prStatusFilter ||
      reservationFilter ||
      pullRequestsSessionsFilter
    );
    return (
      <section className="panel checkout-panel pull-requests-panel">
        <div className="toolbar toolbar-start">
          <div className="row-count-heading">
            <h2>
              <RowCount
                shown={pullRequestsTable.count ?? 0}
                total={metadata?.total ?? 0}
                filtering={!!filtering}
                noun="pull request"
              />
            </h2>
            <FilterCountChip
              id="clear-pull-requests-filters"
              count={
                [
                  pullRequestsNumberFilter,
                  pullRequestsTextFilter,
                  pullRequestsTicketFilter,
                  pullRequestsCheckoutFilter,
                  pullRequestsBranchFilter,
                  repositoryFilter,
                  gitFilter,
                  prStatusFilter,
                  reservationFilter,
                  pullRequestsSessionsFilter,
                ].filter(Boolean).length
              }
              clearLabel="Clear filters"
              onClear={() => {
                setPullRequestsNumberFilter("");
                setPullRequestsTextFilter("");
                setPullRequestsTicketFilter("");
                setPullRequestsCheckoutFilter("");
                setPullRequestsBranchFilter("");
                setPullRequestsRepositoryFilter("");
                setPullRequestsGitFilter("");
                setPullRequestsStatusFilter("");
                setPullRequestsReservationFilter("");
                setPullRequestsSessionsFilter("");
              }}
            />
          </div>
          <div id="pull-requests-filters" className="filters labelled-filters">
            <WorkspaceSearchFilter
              idPrefix="pull-requests"
              field="number"
              label="PR number"
              value={pullRequestsNumberFilter}
              onChange={setPullRequestsNumberFilter}
            />
            <WorkspaceSearchFilter
              idPrefix="pull-requests"
              field="text"
              label="PR title or description"
              value={pullRequestsTextFilter}
              onChange={setPullRequestsTextFilter}
            />
            <WorkspaceSearchFilter
              idPrefix="pull-requests"
              field="ticket"
              label="Ticket ID"
              value={pullRequestsTicketFilter}
              onChange={setPullRequestsTicketFilter}
            />
            <WorkspaceComboboxFilter
              idPrefix="pull-requests"
              field="checkout"
              label="Checkout"
              value={pullRequestsCheckoutFilter}
              onChange={setPullRequestsCheckoutFilter}
              options={pullRequestsTable.metadata?.names ?? []}
            />
            <WorkspaceSearchFilter
              idPrefix="pull-requests"
              field="branch"
              label="Branch"
              value={pullRequestsBranchFilter}
              onChange={setPullRequestsBranchFilter}
            />
            <WorkspaceMultiSelectFilter
              idPrefix="pull-requests"
              field="repository"
              label="Repository"
              value={repositoryFilters}
              onChange={(names) =>
                setPullRequestsRepositoryFilter(names.join(","))
              }
              options={repositoryNames.map((name) => ({
                value: name,
                label: name,
              }))}
            />
            <WorkspaceChoiceFilter
              idPrefix="pull-requests"
              field="reservation"
              label="Reservation"
              value={reservationFilter}
              onChange={setPullRequestsReservationFilter}
              options={[
                {
                  value: "reserved",
                  label: "Reserved",
                  title: "Show pull requests whose checkout is reserved",
                },
                {
                  value: "unreserved",
                  label: "Unreserved",
                  title: "Show pull requests whose checkout isn't reserved",
                },
              ]}
            />
            <SessionsFilter
              idPrefix="pull-requests"
              value={pullRequestsSessionsFilter}
              onChange={setPullRequestsSessionsFilter}
            />
            <WorkspaceChoiceFilter
              idPrefix="pull-requests"
              field="git"
              label="Git status"
              value={gitFilter}
              onChange={setPullRequestsGitFilter}
              options={gitStatusFilterOptions}
              multiple
            />
            <WorkspaceChoiceFilter
              idPrefix="pull-requests"
              field="pr-status"
              label="PR status"
              value={prStatusFilter}
              onChange={setPullRequestsStatusFilter}
              // Every row here has a PR.
              options={prStatusFilterOptions.filter(
                (option) => option.value !== "No PR",
              )}
              multiple
            />
          </div>
        </div>
        <JumpToFilters id="pull-requests-jump-to-filters" />
        <CheckoutJumpBar
          checkouts={pullRequestsTable.targets.map(({ id, label }) => ({
            anchor: `pull-request-row-${id}`,
            href: pullRequestRowPath(id),
            label,
          }))}
          onJump={(anchor) =>
            setCheckoutJump({ id: anchor.slice("pull-request-row-".length) })
          }
        />
        {pullRequestsTable.isPending ||
        (pullRequestsTable.isError && !pullRequestsTable.data) ? (
          <TableLoadState table={pullRequestsTable} label="pull requests" />
        ) : filtered.length ? (
          <TableScroll table={pullRequestsTable}>
            <table id="pull-requests-table">
              <thead>
                <tr className="table-reset-sorting-row">
                  <th colSpan={14}>
                    {pullRequestSorts.length > 0 && (
                      <button
                        id="reset-pull-requests-sorting"
                        type="button"
                        className="secondary small"
                        onClick={() => setPullRequestSorts([])}
                      >
                        Reset sorting
                      </button>
                    )}
                    <small>
                      Shift-click a column heading to sort by multiple columns.
                      Numbers show sort precedence.
                    </small>
                  </th>
                </tr>
                <tr>
                  <th className="checkout-actions-cell">Actions</th>
                  {sortHeader("number", "Pull request")}
                  {sortHeader("title", "Title")}
                  {sortHeader("ticket", "Tickets")}
                  {sortHeader("checkout", "Checkout")}
                  <th>Checkout notes</th>
                  {sortHeader("branch", "Branch")}
                  {sortHeader("gitStatus", "Git status")}
                  {sortHeader("status", "Status")}
                  {sortHeader("approval", "Approvals")}
                  <th title="Current GitHub approvers and approval dates">
                    Approved by
                  </th>
                  {sortHeader("checks", "Checks passed")}
                  {sortHeader("conflicts", "Merge conflicts")}
                  <th>Assessment</th>
                </tr>
              </thead>
              <tbody>
                <TableEdge
                  table={pullRequestsTable}
                  direction="previous"
                  columns={14}
                />
                {filtered.map((row) => (
                  <React.Fragment key={row.dir.id}>
                    <tr
                      id={`pull-request-row-${row.dir.id}`}
                      data-table-row={row.dir.id}
                      data-table-anchor={row.dir.id}
                      className="linked-row"
                      tabIndex={-1}
                    >
                      {/* The Checkouts table's actions menu. */}
                      <td className="checkout-actions-cell">
                        <div className="stack-tight checkout-actions">
                          <AgentActions
                            checkout={row.dir}
                            ticket={row.ticket}
                            workItemId={row.item?.id}
                            repository={row.dir.repositoryName || ""}
                            disabled={
                              !row.dir.available ||
                              row.item?.preparation === "running"
                            }
                            onReserve={
                              !row.item &&
                              row.dir.available &&
                              row.dir.repositoryId
                                ? () => setReserveCheckout(row.dir)
                                : undefined
                            }
                            onUnreserve={
                              row.item
                                ? () => unreserveCheckout(row.item!)
                                : undefined
                            }
                          />
                          <div className="row-actions">
                            {historyButton(
                              `pull-request-${row.dir.id}`,
                              pullRequestItemIds(row.dir, row.url),
                              `pull request #${row.number}`,
                            )}
                          </div>
                        </div>
                      </td>
                      <td>
                        <PullRequestLink
                          href={row.url}
                          title={row.title}
                          icon
                          to={routePath({
                            view: "work",
                            checkoutId: row.dir.id,
                          })}
                        >
                          #{row.number}
                        </PullRequestLink>
                      </td>
                      <td className="pull-request-title-cell">
                        {row.title || <span className="muted">—</span>}
                      </td>
                      <td>
                        {row.tickets.length ? (
                          <div className="stack-tight">
                            {row.tickets.map((ticket) => (
                              <span
                                className="ticket-with-description"
                                key={ticket.id}
                              >
                                <TicketLink ticket={ticket} />
                                <TicketDescriptionButton
                                  id={`pull-request-ticket-description-${row.dir.id}-${ticket.id}`}
                                  ticket={ticket}
                                  onOpen={() =>
                                    setDescriptionTicketId(ticket.id)
                                  }
                                />
                              </span>
                            ))}
                          </div>
                        ) : (
                          <Badge tone="red">No ticket</Badge>
                        )}
                      </td>
                      <td>
                        <span className="external-link-actions">
                          <a
                            id={`pull-request-checkout-${row.dir.id}`}
                            href={checkoutRowPath(row.dir.id)}
                            onClick={(event) =>
                              openCheckoutRow(event, row.dir.id)
                            }
                            className="ticket-link ticket-checkout-link"
                            data-tooltip={`${row.dir.path}\n${CHECKOUTS_ROW_HINT}`}
                            aria-label={`View ${row.dir.checkoutName} in Checkouts`}
                          >
                            <LinkIcon kind="checkout" />
                            <strong>{row.dir.checkoutName}</strong>
                          </a>
                          <CopyIconButton
                            text={row.dir.path}
                            label={`Copy path of ${row.dir.checkoutName}`}
                            tooltip="Copy full path"
                          />
                        </span>
                      </td>
                      <td>
                        <CheckoutCommentCell
                          id={`pull-request-comment-${row.dir.id}`}
                          checkoutId={row.dir.id}
                          comment={row.dir.comment}
                          wrap
                        />
                      </td>
                      <td>
                        {row.dir.repositoryId && row.dir.branch ? (
                          <IconLabeled kind="branch">
                            <BranchName
                              branch={row.dir.branch}
                              repositoryId={row.dir.repositoryId}
                              checkoutId={row.dir.id}
                            />
                          </IconLabeled>
                        ) : (
                          <span className="muted">—</span>
                        )}
                      </td>
                      <td>
                        <GitStatus checkout={row.dir} />
                      </td>
                      <td>
                        <PRStatus label={row.dir.prStatus} />
                      </td>
                      <td className="pr-approval-cell">
                        <PRApproval
                          checkout={row.dir}
                          reviewCheck={row.health}
                        />
                      </td>
                      <td className="reviewed-by-cell">
                        <ApprovedBy checkout={row.dir} />
                      </td>
                      <td>
                        <ChecksPassed
                          item={row.health}
                          prUrl={row.url}
                          headSha={row.headSha}
                        />
                      </td>
                      <td>
                        <MergeConflicts
                          item={row.health}
                          prUrl={row.url}
                          prState={row.state}
                          headSha={row.headSha}
                        />
                      </td>
                      <td className="review-check-cell">
                        <ReviewAnalysis
                          key={`analysis-${row.health.id}`}
                          item={row.health}
                          prUrl={row.url}
                          reviewDecision={
                            !row.dir.prError && row.dir.prApprovalSyncedAt
                              ? row.dir.prReviewDecision
                              : null
                          }
                          headSha={row.headSha}
                        />
                        <ReviewCheckCell
                          key={row.health.id}
                          item={row.health}
                          // The work item's PR is the one shown only on its
                          // branch; otherwise the row checks the checkout's PR.
                          target={
                            row.item && row.item.branch === row.dir.branch
                              ? { workItemId: row.item.id }
                              : { checkoutId: row.dir.id }
                          }
                          context={{
                            checkout: row.dir,
                            ticket: row.ticket,
                            prUrl: row.url,
                          }}
                          reviewDecision={
                            !row.dir.prError && row.dir.prApprovalSyncedAt
                              ? row.dir.prReviewDecision
                              : null
                          }
                        />
                      </td>
                    </tr>
                    {historyOpen(`pull-request-${row.dir.id}`) && (
                      <tr>
                        <td className="checkout-detail-cell" colSpan={14}>
                          {workItemHistory(
                            pullRequestItemIds(row.dir, row.url),
                            "Work items associated with this pull request",
                          )}
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                ))}
                <TableEdge
                  table={pullRequestsTable}
                  direction="next"
                  columns={14}
                />
              </tbody>
            </table>
          </TableScroll>
        ) : (
          <p className="muted" id="pull-requests-empty">
            {metadata?.total
              ? "No pull requests match these filters."
              : hasDirectories
                ? "No checkouts have a pull request."
                : "Add a directory on the Directories page to discover your checkouts and their pull requests."}
          </p>
        )}
      </section>
    );
  }
  function checkoutPanel() {
    if (!d) return null;
    const repositoriesById = new Map(
      d.repositories.map((repository) => [repository.id, repository]),
    );
    const activeSorts = view === "work" ? checkoutSorts : activeCheckoutSorts;
    const metadata = checkoutTable.pages.at(-1);
    const {
      name: nameFilter,
      text: descriptionFilter,
      number: prFilter,
      branch: branchFilter,
      ticket: ticketFilter,
      reservation: reservationFilter,
      checks: checksFilter,
      approval: approvalFilter,
      analysis: analysisFilter,
      conflicts: conflictsFilter,
    } = checkoutTableFilters;
    const gitFilter = view === "work" ? workspaceGitFilter : checkoutsGitFilter;
    const prStatusFilter = view === "work" ? workspacePrStatusFilter : "";
    const statusFilter = checkoutTableFilters.statuses;
    const workRepositoryNames = [
      ...new Set(
        d.items.flatMap((item) => {
          const name = repositoriesById.get(item.repositoryId || "")?.name;
          return name ? [name] : [];
        }),
      ),
    ].sort((a, b) => a.localeCompare(b));
    const checkoutsRepositoryNames = (
      checkoutTable.metadata?.repositories ?? []
    )
      .slice()
      .sort((a, b) => a.localeCompare(b));
    const repositoryFilters = checkoutTableFilters.repositories.filter((name) =>
      (view === "work"
        ? workRepositoryNames
        : checkoutsRepositoryNames
      ).includes(name),
    );
    const repositoryFilter = repositoryFilters.join(",");
    const quickFilter = view === "work" ? workspaceQuickFilter : null;
    const summary = view === "work" ? metadata?.summary : undefined;
    const checkouts = checkoutTable.rows;
    const activeFilterCount = [
      quickFilter,
      nameFilter,
      repositoryFilter,
      ticketFilter,
      descriptionFilter,
      prFilter,
      branchFilter,
      reservationFilter,
      checkoutTableFilters.sessions,
      checksFilter,
      approvalFilter,
      analysisFilter,
      gitFilter,
      prStatusFilter,
      conflictsFilter,
      statusFilter.length > 0,
    ].filter(Boolean).length;
    const cards = view === "work" && workspaceLayout === "cards";
    // Sits with the column names: the table's sticky header, or the cards' sort bar.
    const layoutToggle = (
      <div
        className="workspace-layout-toggle"
        role="group"
        aria-label="Workspace view"
      >
        <button
          id="workspace-table-view"
          type="button"
          aria-pressed={workspaceLayout === "table"}
          aria-label="Table view"
          title="Table view"
          onClick={() => setWorkspaceLayout("table")}
        >
          <WorkspaceLayoutIcon layout="table" />
        </button>
        <button
          id="workspace-cards-view"
          type="button"
          aria-pressed={workspaceLayout === "cards"}
          aria-label="Cards view"
          title="Cards view"
          onClick={() => setWorkspaceLayout("cards")}
        >
          <WorkspaceLayoutIcon layout="cards" />
        </button>
      </div>
    );
    const CheckoutControls = cards ? CardCheckoutControls : React.Fragment;
    const CollectionWrapper = cards ? "div" : TableScroll;
    const Collection = cards ? "div" : "table";
    const CollectionBody = cards ? "div" : "tbody";
    const ItemRow = cards ? "article" : "tr";
    const DetailRow = cards ? "div" : "tr";
    const DetailCell = cards ? "div" : "td";
    const SortHeading = cards ? "div" : "th";
    const sortHeader = (key: SortKey, label: string) => {
      const index = activeSorts.findIndex((sort) => sort.key === key);
      const sort = activeSorts[index];
      return (
        <SortHeading
          aria-sort={
            cards
              ? undefined
              : sort
                ? index === 0
                  ? sort.descending
                    ? "descending"
                    : "ascending"
                  : "other"
                : "none"
          }
        >
          <button
            className="quiet small"
            title="Click to sort. Shift-click to add or change a secondary sort."
            aria-label={`Sort by ${label}${sort ? `, ${sort.descending ? "descending" : "ascending"}, order ${index + 1}` : ""}`}
            onClick={(event) =>
              setCheckoutSorts((current) =>
                toggleCheckoutSort(current, key, event.shiftKey),
              )
            }
          >
            {label}
            {sort && (
              <span className="sort-precedence">
                {sort.descending ? "↓" : "↑"}
                {index + 1}
              </span>
            )}
          </button>
        </SortHeading>
      );
    };
    const columnHeaders = {
      priority: sortHeader("priority", "Priority"),
      checkout: sortHeader("checkout", "Checkout"),
      root: sortHeader("root", "Directory"),
      repository: sortHeader("repository", "Repository"),
      ticket: sortHeader("ticket", "Tickets"),
      status: sortHeader("status", "Workflow status"),
      recommended: <th>Next step</th>,
      next: <th>{view === "work" ? "Checkout notes" : "Notes"}</th>,
      analysis: <th>PR assessment</th>,
      pr: <th>Pull request</th>,
      prStatus: <th title="Open, Draft, Merged, or Closed">PR status</th>,
      conflicts: (
        <th title="Merge conflict status from the PR health check">
          Merge conflicts
        </th>
      ),
      checks: (
        <th title="Check status from the PR health snapshot">Checks passed</th>
      ),
      approval: sortHeader("approvals", "Approvals"),
      reviewers: (
        <th title="Current GitHub approvers and approval dates">Approved by</th>
      ),
      git: sortHeader("branch", "Branch"),
      gitStatus: sortHeader("gitStatus", "Git status"),
      actions: <th className="checkout-actions-cell">Actions</th>,
    };
    const columnOrder: (keyof typeof columnHeaders)[] =
      view === "work"
        ? [
            "actions",
            "priority",
            "checkout",
            "next",
            "ticket",
            "status",
            "recommended",
            "repository",
            "git",
            "gitStatus",
            "pr",
            "prStatus",
            "conflicts",
            "checks",
            "analysis",
            "approval",
            "reviewers",
          ]
        : [
            "actions",
            "checkout",
            "root",
            "next",
            "ticket",
            "gitStatus",
            "status",
            "repository",
            "git",
            "pr",
          ];
    const cardLabels: Record<keyof typeof columnHeaders, string> = {
      checkout: "Checkout",
      root: "Directory",
      repository: "Repository",
      ticket: "Tickets",
      priority: "Priority",
      status: "Workflow status",
      recommended: "Next step",
      next: view === "work" ? "Checkout notes" : "Notes",
      git: "Branch",
      gitStatus: "Git status",
      pr: "Pull request",
      prStatus: "PR status",
      conflicts: "Merge conflicts",
      checks: "Checks passed",
      analysis: "PR assessment",
      approval: "Approvals",
      reviewers: "Approved by",
      actions: "Actions",
    };
    return (
      <section className="panel checkout-panel">
        {summary && (
          <WorkspaceSummaryStrip
            counts={{
              testing: summary.testing,
              approval: approvalCheckouts ? summary.approval : undefined,
              development: summary.development,
            }}
            active={quickFilter}
            onChange={setWorkspaceQuickFilter}
            approvalPending={
              !workspaceInbox.isError &&
              !sessionSnapshot.isError &&
              (workspaceInbox.isPending || sessionSnapshot.isPending)
            }
          />
        )}
        <CheckoutControls>
          {view !== "work" && (
            <div className="toolbar toolbar-start">
              <div className="row-count-heading">
                <h2>
                  <RowCount
                    shown={checkoutTable.count ?? 0}
                    total={metadata?.total ?? 0}
                    filtering={
                      !!(
                        nameFilter ||
                        ticketFilter ||
                        descriptionFilter ||
                        prFilter ||
                        branchFilter ||
                        repositoryFilter ||
                        reservationFilter ||
                        checkoutsSessionsFilter ||
                        gitFilter ||
                        statusFilter.length > 0
                      )
                    }
                    noun="checkout"
                  />
                </h2>
                <FilterCountChip
                  id="clear-checkouts-filters"
                  count={
                    [
                      checkoutsNameFilter,
                      checkoutsTicketFilter,
                      checkoutsDescriptionFilter,
                      checkoutsPrFilter,
                      checkoutsBranchFilter,
                      repositoryFilter,
                      checkoutsReservationFilter,
                      checkoutsSessionsFilter,
                      checkoutsGitFilter,
                      statusFilter.length,
                    ].filter(Boolean).length
                  }
                  clearLabel="Clear filters"
                  onClear={() => {
                    setCheckoutsNameFilter("");
                    setCheckoutsTicketFilter("");
                    setCheckoutsDescriptionFilter("");
                    setCheckoutsPrFilter("");
                    setCheckoutsBranchFilter("");
                    setCheckoutsRepositoryFilter("");
                    setCheckoutsReservationFilter("");
                    setCheckoutsSessionsFilter("");
                    setCheckoutsGitFilter("");
                    setCheckoutsStatusFilter("");
                  }}
                />
                <div className="actions checkout-picker-actions">
                  <button
                    id="add-checkout"
                    type="button"
                    onClick={() => setAddingCheckout(true)}
                  >
                    + Add
                  </button>
                  <button
                    id="clone-repository"
                    type="button"
                    className="secondary"
                    onClick={() => setCreatingCheckout(true)}
                  >
                    Clone repository
                  </button>
                </div>
              </div>
              <div id="checkouts-filters" className="filters labelled-filters">
                <WorkspaceComboboxFilter
                  idPrefix="checkouts"
                  field="name"
                  label="Checkout"
                  value={checkoutsNameFilter}
                  onChange={setCheckoutsNameFilter}
                  options={checkoutTable.metadata?.names ?? []}
                />
                <WorkspaceSearchFilter
                  idPrefix="checkouts"
                  field="ticket"
                  label="Ticket ID"
                  value={checkoutsTicketFilter}
                  onChange={setCheckoutsTicketFilter}
                />
                <WorkspaceSearchFilter
                  idPrefix="checkouts"
                  field="description"
                  label="Ticket title or description"
                  value={checkoutsDescriptionFilter}
                  onChange={setCheckoutsDescriptionFilter}
                />
                <WorkspaceSearchFilter
                  idPrefix="checkouts"
                  field="pr"
                  label="PR number"
                  value={checkoutsPrFilter}
                  onChange={setCheckoutsPrFilter}
                />
                <WorkspaceSearchFilter
                  idPrefix="checkouts"
                  field="branch"
                  label="Branch"
                  value={checkoutsBranchFilter}
                  onChange={setCheckoutsBranchFilter}
                />
                <WorkspaceMultiSelectFilter
                  idPrefix="checkouts"
                  field="repository"
                  label="Repository"
                  value={repositoryFilters}
                  onChange={(names) =>
                    setCheckoutsRepositoryFilter(names.join(","))
                  }
                  options={checkoutsRepositoryNames.map((name) => ({
                    value: name,
                    label: name,
                  }))}
                />
                <WorkspaceStatusFilter
                  idPrefix="checkouts"
                  value={statusFilter}
                  onChange={(statuses) =>
                    setCheckoutsStatusFilter(statuses.join(","))
                  }
                />
                <WorkspaceChoiceFilter
                  idPrefix="checkouts"
                  field="reservation"
                  label="Reservation"
                  value={checkoutsReservationFilter}
                  onChange={setCheckoutsReservationFilter}
                  options={[
                    {
                      value: "reserved",
                      label: "Reserved",
                      title: "Show checkouts reserved for a ticket",
                    },
                    {
                      value: "unreserved",
                      label: "Unreserved",
                      title: "Show checkouts without a ticket",
                    },
                  ]}
                />
                <SessionsFilter
                  idPrefix="checkouts"
                  value={checkoutsSessionsFilter}
                  onChange={setCheckoutsSessionsFilter}
                />
                <WorkspaceChoiceFilter
                  idPrefix="checkouts"
                  field="git"
                  label="Git status"
                  value={checkoutsGitFilter}
                  onChange={setCheckoutsGitFilter}
                  options={gitStatusFilterOptions}
                  multiple
                />
              </div>
            </div>
          )}
          {view === "checkouts" && (
            <JumpToFilters id="checkouts-jump-to-filters" />
          )}
          {view === "work" && <JumpToFilters id="workspace-jump-to-filters" />}
          {view === "work" && (
            <div
              className="workspace-filters"
              role="group"
              aria-label="Workspace filters"
            >
              <div className="workspace-filters-heading">
                <h2 id="workspace-row-count">
                  <RowCount
                    shown={checkoutTable.count ?? 0}
                    total={metadata?.total ?? 0}
                    filtering={activeFilterCount > 0}
                    noun="item"
                  />
                </h2>
                {activeFilterCount > 0 && (
                  <FilterCountChip
                    id="clear-workspace-filters"
                    count={activeFilterCount}
                    clearLabel="Clear filters"
                    onClear={() => {
                      setCheckoutNameFilter("");
                      setWorkspaceRepositoryFilter("");
                      setWorkspaceTicketFilter("");
                      setWorkspaceDescriptionFilter("");
                      setWorkspacePrFilter("");
                      setWorkspaceBranchFilter("");
                      setWorkspaceReservationFilter("");
                      setWorkspaceSessionsFilter("");
                      setWorkspaceChecksFilter("");
                      setWorkspaceApprovalFilter("");
                      setWorkspaceAnalysisFilter("");
                      setWorkspaceGitFilter("");
                      setWorkspacePrStatusFilter("");
                      setWorkspaceConflictsFilter("");
                      setWorkspaceStatusFilter("");
                      setWorkspaceQuickFilter(null);
                    }}
                  />
                )}
              </div>
              <div
                id="workspace-filter-fields"
                className="workspace-filter-fields"
              >
                <div className="workspace-filter-row">
                  <WorkspaceChoiceFilter
                    field="reservation"
                    label="Reservation"
                    value={workspaceReservationFilter}
                    onChange={setWorkspaceReservationFilter}
                    options={[
                      {
                        value: "reserved",
                        label: "Reserved",
                        title: "Show checkouts reserved for a ticket",
                      },
                      {
                        value: "unreserved",
                        label: "Unreserved",
                        title: "Show checkouts without a ticket",
                      },
                    ]}
                  />
                  <SessionsFilter
                    idPrefix="workspace"
                    value={workspaceSessionsFilter}
                    onChange={setWorkspaceSessionsFilter}
                  />
                  <WorkspaceChoiceFilter
                    field="checks"
                    label="Checks passed"
                    value={workspaceChecksFilter}
                    onChange={setWorkspaceChecksFilter}
                    options={[
                      {
                        value: "yes",
                        label: "Yes",
                        title: "Show checkouts whose current PR checks passed",
                      },
                      {
                        value: "no",
                        label: "No",
                        title: "Show checkouts whose current PR checks failed",
                      },
                    ]}
                  />
                  <WorkspaceChoiceFilter
                    field="conflicts"
                    label="Merge conflicts"
                    value={workspaceConflictsFilter}
                    onChange={setWorkspaceConflictsFilter}
                    options={[
                      {
                        value: "yes",
                        label: "Yes",
                        title:
                          "Show checkouts whose current PR has merge conflicts",
                      },
                      {
                        value: "no",
                        label: "No",
                        title:
                          "Show checkouts whose current PR has no merge conflicts",
                      },
                    ]}
                  />
                  <WorkspaceChoiceFilter
                    field="approval"
                    label="Approvals"
                    value={workspaceApprovalFilter}
                    onChange={setWorkspaceApprovalFilter}
                    options={[
                      {
                        value: "none",
                        label: "None",
                        title:
                          "Show checkouts whose PR has no approvals and no required review",
                      },
                      {
                        value: "awaiting",
                        label: "Awaiting",
                        title:
                          "Show checkouts whose PR is awaiting a required approval",
                      },
                      {
                        value: "changes",
                        label: "Changes requested",
                        title: "Show checkouts whose PR has changes requested",
                      },
                      {
                        value: "approved",
                        label: "Approved",
                        title: "Show checkouts whose PR is approved",
                      },
                    ]}
                  />
                  <WorkspaceChoiceFilter
                    field="analysis"
                    label="PR assessment"
                    value={workspaceAnalysisFilter}
                    onChange={setWorkspaceAnalysisFilter}
                    options={[
                      {
                        value: "attention",
                        label: "Needs attention",
                        title:
                          "Show checkouts whose review analysis is flagged",
                      },
                      {
                        value: "clear",
                        label: "All accounted for",
                        title:
                          "Show checkouts whose review analysis found everything accounted for",
                      },
                    ]}
                  />
                  <WorkspaceChoiceFilter
                    field="git"
                    label="Git status"
                    value={workspaceGitFilter}
                    onChange={setWorkspaceGitFilter}
                    options={gitStatusFilterOptions}
                    multiple
                  />
                  <WorkspaceChoiceFilter
                    field="pr-status"
                    label="PR status"
                    value={workspacePrStatusFilter}
                    onChange={setWorkspacePrStatusFilter}
                    options={prStatusFilterOptions}
                    multiple
                  />
                </div>
                <div className="workspace-filter-row">
                  <WorkspaceStatusFilter
                    value={statusFilter}
                    onChange={(statuses) =>
                      setWorkspaceStatusFilter(statuses.join(","))
                    }
                  />
                  <WorkspaceComboboxFilter
                    field="checkout"
                    label="Checkout"
                    value={checkoutNameFilter}
                    onChange={setCheckoutNameFilter}
                    options={checkoutTable.metadata?.names ?? []}
                  />
                  <WorkspaceSearchFilter
                    field="ticket"
                    label="Ticket ID"
                    value={workspaceTicketFilter}
                    onChange={setWorkspaceTicketFilter}
                  />
                  <WorkspaceSearchFilter
                    field="description"
                    label="Ticket title or description"
                    value={workspaceDescriptionFilter}
                    onChange={setWorkspaceDescriptionFilter}
                  />
                  <WorkspaceSearchFilter
                    field="pr"
                    label="PR number"
                    value={workspacePrFilter}
                    onChange={setWorkspacePrFilter}
                  />
                  <WorkspaceSearchFilter
                    field="branch"
                    label="Branch"
                    value={workspaceBranchFilter}
                    onChange={setWorkspaceBranchFilter}
                  />
                  <WorkspaceMultiSelectFilter
                    field="repository"
                    label="Repository"
                    value={repositoryFilters}
                    onChange={(names) =>
                      setWorkspaceRepositoryFilter(names.join(","))
                    }
                    options={workRepositoryNames.map((name) => ({
                      value: name,
                      label: name,
                    }))}
                  />
                </div>
              </div>
            </div>
          )}
          {(view === "work" || view === "checkouts") &&
            checkoutTable.targets.length > 0 && (
              <CheckoutNavigation>
                {checkoutTable.targets.map((checkout) => (
                  <a
                    key={checkout.id}
                    href={
                      view === "work"
                        ? routePath({ view: "work", checkoutId: checkout.id })
                        : checkoutRowPath(checkout.id)
                    }
                    onClick={(event) => {
                      if (
                        event.button !== 0 ||
                        event.metaKey ||
                        event.ctrlKey ||
                        event.shiftKey ||
                        event.altKey
                      )
                        return;
                      // Jumping within the page leaves the URL alone.
                      event.preventDefault();
                      setCheckoutJump({ id: checkout.id });
                    }}
                  >
                    {checkout.label}
                  </a>
                ))}
              </CheckoutNavigation>
            )}
          {cards && (
            <div
              className="checkout-sort-controls"
              aria-label="Workspace sorting"
            >
              {layoutToggle}
              <div className="actions">
                Sort by {columnHeaders.priority}
                {columnHeaders.checkout}
                {columnHeaders.repository}
                {columnHeaders.ticket}
              </div>
              <small>
                Shift-click a sort button to sort by multiple columns. Numbers
                show sort precedence.
              </small>
              {checkoutSorts.length > 0 && (
                <button
                  className="quiet small"
                  onClick={() => setCheckoutSorts([])}
                >
                  Reset sorting
                </button>
              )}
            </div>
          )}
        </CheckoutControls>
        {checkoutTable.isPending ||
        (checkoutTable.isError && !checkoutTable.data) ? (
          <TableLoadState table={checkoutTable} label="checkouts" />
        ) : !metadata?.total ? (
          <div className="empty">
            <h3>No checkouts discovered</h3>
            <p>
              {hasDirectories
                ? "On the Directories page, tick Scan for repositories on a directory that contains GitHub checkouts, then choose Start scan."
                : "Add a directory on the Directories page to discover existing GitHub checkouts."}
            </p>
            <button onClick={() => setView("directories")}>
              {hasDirectories ? "Manage directories" : "Add directories"}
            </button>
          </div>
        ) : checkouts.length === 0 ? (
          <div className="empty" role="status">
            {quickFilter === "approval" && !approvalCheckouts
              ? "Tool approval status is unavailable."
              : quickFilter
                ? "No checkouts match this quick filter."
                : "No checkouts match these filters."}
          </div>
        ) : (
          <TableWindowScroll
            table={checkoutTable}
            className="table-window"
            layout={cards ? "cards" : "table"}
          >
            <CollectionWrapper>
              <Collection
                id={
                  cards
                    ? "workspace-cards"
                    : view === "work"
                      ? "development-table"
                      : "checkouts-table"
                }
                className={cards ? "workspace-cards" : undefined}
              >
                {!cards && (
                  <thead>
                    {/* Sits in the sticky header so it stays reachable while scrolled. */}
                    {(view === "work" || checkoutSorts.length > 0) && (
                      <tr className="table-reset-sorting-row">
                        <th colSpan={columnOrder.length}>
                          {view === "work" && layoutToggle}
                          {checkoutSorts.length > 0 && (
                            <button
                              id={
                                view === "work"
                                  ? "reset-workspace-sorting"
                                  : "reset-checkouts-sorting"
                              }
                              type="button"
                              className="secondary small"
                              onClick={() => setCheckoutSorts([])}
                            >
                              Reset sorting
                            </button>
                          )}
                          <small>
                            Shift-click a column heading to sort by multiple
                            columns. Numbers show sort precedence.
                          </small>
                        </th>
                      </tr>
                    )}
                    <tr>
                      {columnOrder.map((column) => (
                        <React.Fragment key={column}>
                          {columnHeaders[column]}
                        </React.Fragment>
                      ))}
                    </tr>
                  </thead>
                )}
                <CollectionBody>
                  <TableEdge
                    table={checkoutTable}
                    direction="previous"
                    columns={cards ? undefined : columnOrder.length}
                  />
                  {checkouts.map((dir) => {
                    const root = dir.rootPath;
                    const reservations = d.reservations.filter(
                      (r) => r.checkoutId === dir.id,
                    );
                    const active = !!dir.workItemId;
                    const item = d.items.find((i) => i.id === dir.workItemId);
                    const ticket = d.tickets.find(
                      (t) => t.id === item?.ticketId,
                    );
                    const pr = d.prs.find(
                      (pr) =>
                        pr.workItemId === item?.id && pr.head === dir.branch,
                    );
                    const prUrl = dir.pullRequest?.url;
                    const health = rowSubject(dir, item);
                    // The work item's PR is the one shown only on its branch;
                    // otherwise the row shows, and checks, the checkout's PR.
                    const checkTarget =
                      item && item.branch === dir.branch
                        ? { workItemId: item.id }
                        : { checkoutId: dir.id };
                    const historicalItems = d.items.filter((i) =>
                      reservations.some((r) => r.workItemId === i.id),
                    );
                    const cells = {
                      priority: (
                        <td className="work-item-priority-cell">
                          {item && (
                            <select
                              aria-label={`Priority for ${dir.checkoutName}`}
                              value={item.priority}
                              disabled={busy}
                              onChange={(event) => {
                                const priority = Number(event.target.value);
                                void run(
                                  () =>
                                    unwrap(
                                      rpc.setPriority({
                                        headers: headers(),
                                        input: {
                                          workItemId: item.id,
                                          priority,
                                        },
                                      }),
                                    ),
                                  "Priority updated",
                                );
                              }}
                            >
                              {priorities.map((priority) => (
                                <option
                                  key={priority.value}
                                  value={priority.value}
                                >
                                  {priority.label}
                                </option>
                              ))}
                            </select>
                          )}
                        </td>
                      ),
                      repository: (
                        <td className="checkout-repository-cell">
                          {(() => {
                            const name = repositoriesById.get(
                              dir.repositoryId || "",
                            )?.name;
                            return (
                              <span className="checkout-copy-value">
                                <span className="checkout-repository-value">
                                  {name ? (
                                    <a
                                      className="external-link"
                                      href={githubRepositoryUrl(name)}
                                      target="_blank"
                                      rel="noreferrer"
                                      aria-label={`Open repository ${name} on GitHub`}
                                    >
                                      {name.split("/").map((part, i) => (
                                        <React.Fragment key={i}>
                                          {i > 0 && (
                                            <>
                                              /<wbr />
                                            </>
                                          )}
                                          {part}
                                        </React.Fragment>
                                      ))}
                                      {"\u00a0"}
                                      <span aria-hidden="true">↗</span>
                                    </a>
                                  ) : (
                                    <button
                                      id={`clone-repository-${dir.id}`}
                                      type="button"
                                      className="secondary small"
                                      disabled={!dir.available}
                                      title="Clone a repository into this folder"
                                      onClick={() => setCloneTarget(dir)}
                                    >
                                      Clone repository
                                    </button>
                                  )}
                                </span>
                                {name && (
                                  <CopyIconButton
                                    text={name}
                                    label={`Copy repository ${name}`}
                                    tooltip="Copy repository"
                                  />
                                )}
                              </span>
                            );
                          })()}
                        </td>
                      ),
                      root: (
                        <td className="checkout-root-cell">
                          <span className="checkout-copy-value">
                            <code className="checkout-root-value">
                              {root
                                ? root.split("/").map((part, i) => (
                                    <React.Fragment key={i}>
                                      {i > 0 && (
                                        <>
                                          /<wbr />
                                        </>
                                      )}
                                      {part}
                                    </React.Fragment>
                                  ))
                                : "—"}
                            </code>
                            {root && (
                              <CopyIconButton
                                text={root}
                                label={`Copy root ${root}`}
                                tooltip="Copy root path"
                              />
                            )}
                          </span>
                        </td>
                      ),
                      checkout: (
                        <td className="checkout-identity-cell">
                          <CheckoutPath
                            path={dir.path}
                            title={dir.title}
                            nameClassName="checkout-parent-name"
                            link={
                              view === "checkouts"
                                ? {
                                    href: routePath({
                                      view: "work",
                                      checkoutId: dir.id,
                                    }),
                                    label: `View ${dir.checkoutName} in Workspace`,
                                    hint: WORKSPACE_ROW_HINT,
                                    onClick: (event) => followLink(event),
                                  }
                                : {
                                    href: checkoutRowPath(dir.id),
                                    label: `View ${dir.checkoutName} in Checkouts`,
                                    hint: CHECKOUTS_ROW_HINT,
                                    onClick: (event) => followLink(event),
                                  }
                            }
                          />
                          {/* Renaming lives in the Checkouts table only. */}
                          {view === "checkouts" && (
                            <div className="checkout-identity-actions">
                              <IconButton
                                id={`rename-checkout-${dir.id}`}
                                icon="hero-pencil-square"
                                label={`Rename ${dir.checkoutName}`}
                                tooltip="Rename"
                                onClick={() =>
                                  setDialog({
                                    title: "Rename checkout",
                                    description: dir.path,
                                    fields: [
                                      {
                                        name: "title",
                                        label: "Display title",
                                        value:
                                          dir.title ||
                                          dir.path
                                            .split("/")
                                            .filter(Boolean)
                                            .at(-1),
                                      },
                                    ],
                                    submit: "Save title",
                                    onSubmit: (values) =>
                                      unwrap(
                                        rpc.renameCheckout({
                                          headers: headers(),
                                          input: {
                                            checkoutId: dir.id,
                                            title: values.title,
                                          },
                                        }),
                                      ),
                                  })
                                }
                              />
                            </div>
                          )}
                          {dir.error && (
                            <small className="error">{dir.error}</small>
                          )}
                        </td>
                      ),
                      ticket: (
                        <td className="reserved-ticket-cell">
                          {item ? (
                            <div className="stack-tight">
                              {workItemTickets(
                                item,
                                "checkout",
                                <button
                                  id={`change-primary-ticket-${dir.id}`}
                                  type="button"
                                  className="secondary small"
                                  disabled={busy}
                                  aria-label="Change ticket"
                                  title="Choose a different primary ticket for this work item"
                                  onClick={() =>
                                    setPrimaryTicketItem({
                                      item,
                                      branch: dir.branch,
                                    })
                                  }
                                >
                                  Change
                                </button>,
                              )}
                            </div>
                          ) : (
                            <Badge tone="red">No ticket</Badge>
                          )}
                        </td>
                      ),
                      status: (
                        <td>
                          {item &&
                            ticket &&
                            workflowStatusSelect(item, dir.path)}
                        </td>
                      ),
                      recommended: (
                        <td className="recommended-step-cell">
                          {item && d.recommendations[item.id] && (
                            <div id={`recommended-step-${dir.id}`}>
                              {d.recommendations[item.id].text}
                              <small>{d.recommendations[item.id].owner}</small>
                            </div>
                          )}
                        </td>
                      ),
                      next: (
                        <td>
                          <CheckoutCommentCell
                            id={`checkouts-comment-${dir.id}`}
                            checkoutId={dir.id}
                            comment={dir.comment}
                            wrap={view === "work"}
                          />
                        </td>
                      ),
                      analysis: (
                        <td className="review-check-cell">
                          {prUrl && (
                            <>
                              <ReviewAnalysis
                                key={`analysis-${health.id}`}
                                item={health}
                                prUrl={prUrl}
                                reviewDecision={
                                  !dir.prError && dir.prApprovalSyncedAt
                                    ? dir.prReviewDecision
                                    : null
                                }
                                headSha={dir.pullRequest?.headSha}
                              />
                              <ReviewCheckCell
                                key={health.id}
                                item={health}
                                target={checkTarget}
                                context={{
                                  checkout: dir,
                                  ticket,
                                  prUrl,
                                }}
                                reviewDecision={
                                  !dir.prError && dir.prApprovalSyncedAt
                                    ? dir.prReviewDecision
                                    : null
                                }
                              />
                            </>
                          )}
                        </td>
                      ),
                      pr: (
                        <td className="review-check-cell pull-request-cell">
                          <div className="stack-tight">
                            {dir.pullRequest ? (
                              <PullRequestLink href={dir.pullRequest.url} icon>
                                #{dir.pullRequest.number}
                              </PullRequestLink>
                            ) : (
                              dir.prError && (
                                <span className="muted">{dir.prError}</span>
                              )
                            )}
                            {dir.repositoryId && dir.branch ? (
                              <button
                                type="button"
                                id={`choose-pr-${dir.id}`}
                                className="secondary small"
                                disabled={busy}
                                aria-label={
                                  dir.pullRequest ? "Change PR" : "Choose PR"
                                }
                                onClick={() =>
                                  // On its work item's branch, a checkout shows
                                  // the work item's PR, so choose it there.
                                  item?.branch === dir.branch
                                    ? choosePullRequest(
                                        { workItemId: item.id },
                                        `Choose PR · ${ticket?.identifier ?? dir.branch}`,
                                        pr?.number,
                                      )
                                    : choosePullRequest(
                                        { checkoutId: dir.id },
                                        `Choose PR · ${dir.branch}`,
                                        dir.prNumber,
                                      )
                                }
                              >
                                {dir.pullRequest ? "Change" : "Choose PR"}
                              </button>
                            ) : null}
                          </div>
                        </td>
                      ),
                      prStatus: (
                        <td>{prUrl && <PRStatus label={dir.prStatus} />}</td>
                      ),
                      conflicts: (
                        <td>
                          <MergeConflicts
                            item={health}
                            prUrl={prUrl}
                            prState={dir.pullRequest?.state}
                            headSha={dir.pullRequest?.headSha}
                          />
                        </td>
                      ),
                      checks: (
                        <td>
                          <ChecksPassed
                            item={health}
                            prUrl={prUrl}
                            headSha={dir.pullRequest?.headSha}
                          />
                        </td>
                      ),
                      approval: (
                        <td className="pr-approval-cell">
                          <PRApproval checkout={dir} reviewCheck={health} />
                        </td>
                      ),
                      reviewers: (
                        <td className="reviewed-by-cell">
                          <ApprovedBy checkout={dir} />
                        </td>
                      ),
                      git: (
                        <td
                          title={`Git state checked: ${date(dir.observedAt)}`}
                        >
                          {dir.repositoryId ? (
                            <IconLabeled kind="branch">
                              <BranchName
                                branch={dir.branch}
                                repositoryId={dir.repositoryId}
                                checkoutId={dir.id}
                              />
                            </IconLabeled>
                          ) : (
                            <span className="muted">No Git repository</span>
                          )}
                        </td>
                      ),
                      gitStatus: (
                        <td>
                          <GitStatus checkout={dir} />
                        </td>
                      ),
                      actions: (
                        <td className="checkout-actions-cell">
                          <div className="stack-tight checkout-actions">
                            <AgentActions
                              checkout={dir}
                              ticket={ticket}
                              workItemId={item?.id}
                              repository={
                                d.repositories.find(
                                  (r) => r.id === dir.repositoryId,
                                )?.name || ""
                              }
                              disabled={
                                !dir.available ||
                                item?.preparation === "running"
                              }
                              onReserve={
                                !active && dir.available && dir.repositoryId
                                  ? () => setReserveCheckout(dir)
                                  : undefined
                              }
                              onUnreserve={
                                item ? () => unreserveCheckout(item) : undefined
                              }
                            />
                            <div className="row-actions">
                              {historyButton(
                                `checkout-${dir.id}`,
                                historicalItems.map((i) => i.id),
                                dir.checkoutName,
                              )}
                              {/* The Checkouts table only. */}
                              {view === "checkouts" && (
                                <IconButton
                                  id={`remove-checkout-${dir.id}`}
                                  icon="hero-trash"
                                  danger
                                  label={`Remove ${dir.checkoutName}`}
                                  tooltip={
                                    active
                                      ? "Unreserve this checkout before removing it"
                                      : "Remove checkout; history is retained"
                                  }
                                  busy={busy}
                                  disabled={busy || !!active}
                                  onClick={() =>
                                    setDialog({
                                      title: "Remove checkout",
                                      description: `${dir.path}. This hides the checkout. Its files and history are kept, and you can restore it from Directories → Removed.`,
                                      danger: true,
                                      submit: "Remove checkout",
                                      onSubmit: () =>
                                        unwrap(
                                          rpc.removeCheckout({
                                            headers: headers(),
                                            input: { checkoutId: dir.id },
                                          }),
                                        ),
                                    })
                                  }
                                />
                              )}
                            </div>
                          </div>
                        </td>
                      ),
                    };
                    return (
                      <React.Fragment key={dir.id}>
                        <ItemRow
                          id={`${view === "work" ? "workspace" : "checkouts"}-checkout-${dir.id}`}
                          data-table-row={dir.id}
                          data-table-anchor={dir.id}
                          tabIndex={-1}
                          className={
                            cards
                              ? "workspace-card workspace-checkout-entry"
                              : "workspace-checkout-entry"
                          }
                          aria-label={cards ? dir.checkoutName : undefined}
                        >
                          {(cards
                            ? ([
                                ...(
                                  ["checkout", "root", "ticket"] as const
                                ).filter((column) =>
                                  columnOrder.includes(column),
                                ),
                                ...columnOrder.filter(
                                  (column) =>
                                    column !== "checkout" &&
                                    column !== "root" &&
                                    column !== "ticket",
                                ),
                              ] as typeof columnOrder)
                            : columnOrder
                          ).map((column) => {
                            const content = (
                              <>
                                {view === "work" &&
                                  !active &&
                                  column !== "actions" &&
                                  column !== "priority" &&
                                  column !== "checkout" &&
                                  column !== "next" &&
                                  column !== "root" &&
                                  column !== "repository" &&
                                  column !== "ticket" && (
                                    <div className="unreserved-ticket-notice">
                                      <Badge tone="red">No ticket</Badge>
                                    </div>
                                  )}
                                {cells[column].props.children}
                              </>
                            );

                            return cards ? (
                              <section
                                key={column}
                                className={`workspace-card-field workspace-card-${column}`}
                              >
                                {column !== "checkout" && (
                                  <h3>{cardLabels[column]}</h3>
                                )}
                                <div
                                  className={`workspace-card-value ${cells[column].props.className || ""}`}
                                  title={cells[column].props.title}
                                >
                                  {content}
                                </div>
                              </section>
                            ) : (
                              <React.Fragment key={column}>
                                {React.cloneElement(cells[column], {}, content)}
                              </React.Fragment>
                            );
                          })}
                        </ItemRow>
                        {historyOpen(`checkout-${dir.id}`) && (
                          <DetailRow
                            className={
                              cards ? "workspace-card-history" : undefined
                            }
                          >
                            <DetailCell
                              className="checkout-detail-cell"
                              colSpan={cards ? undefined : columnOrder.length}
                            >
                              {workItemHistory(
                                historicalItems.map((i) => i.id),
                                "Work items associated with this checkout",
                              )}
                            </DetailCell>
                          </DetailRow>
                        )}
                      </React.Fragment>
                    );
                  })}
                  <TableEdge
                    table={checkoutTable}
                    direction="next"
                    columns={cards ? undefined : columnOrder.length}
                  />
                </CollectionBody>
              </Collection>
            </CollectionWrapper>
            <TableRange table={checkoutTable} />
          </TableWindowScroll>
        )}
      </section>
    );
  }
  // `extraActions` renders on the same line as the Add ticket button, under the first ticket.
  function workItemTickets(
    item: WorkItem,
    location = "card",
    extraActions?: React.ReactNode,
  ) {
    if (!d) return null;
    const primary = d.tickets.find((t) => t.id === item.ticketId);
    const tickets = primary
      ? [primary, ...item.additionalTickets]
      : item.additionalTickets;
    const ticketActions = (
      <div className="actions">
        <button
          className="secondary small"
          id={`add-work-item-ticket-${location}-${item.id}`}
          aria-busy={busy}
          disabled={busy}
          aria-label="Add ticket"
          title="Add ticket"
          onClick={() => setAddTicketsItem(item)}
        >
          <AddTicketIcon />
        </button>
        {extraActions}
      </div>
    );
    return (
      <div
        className="work-item-tickets stack-tight"
        id={`work-item-tickets-${location}-${item.id}`}
      >
        {tickets.map((ticket, index) => (
          <div className="work-item-ticket" key={ticket.id}>
            <div className="stack-tight">
              <div className="actions">
                <TicketLink ticket={ticket} />
                <TicketDescriptionButton
                  id={`work-item-ticket-description-${location}-${item.id}-${ticket.id}`}
                  ticket={ticket}
                  onOpen={() => setDescriptionTicketId(ticket.id)}
                />
                {ticket.id === item.ticketId && <Badge>Primary</Badge>}
              </div>
              <button
                className="ticket-link"
                aria-label={`View the description of ${ticket.identifier}`}
                onClick={() => setDescriptionTicketId(ticket.id)}
              >
                {ticket.title}
              </button>
              {index === 0 && ticketActions}
              {ticket.id !== item.ticketId && (
                <div className="actions">
                  <IconButton
                    id={`remove-work-item-ticket-${location}-${item.id}-${ticket.id}`}
                    icon="hero-trash"
                    danger
                    busy={busy}
                    disabled={busy}
                    label={`Remove ${ticket.identifier} from work item`}
                    onClick={() =>
                      void run(
                        () =>
                          unwrap(
                            rpc.removeWorkItemTicket({
                              headers: headers(),
                              input: {
                                workItemId: item.id,
                                ticketId: ticket.id,
                              },
                            }),
                          ),
                        "Ticket removed from work item",
                      )
                    }
                  />
                </div>
              )}
            </div>
          </div>
        ))}
        {tickets.length === 0 && ticketActions}
      </div>
    );
  }
  function unreserveCheckout(item: WorkItem) {
    const ticket = d?.tickets.find((ticket) => ticket.id === item.ticketId);
    const reservation = d?.reservations.find(
      (reservation) =>
        reservation.workItemId === item.id && !reservation.releasedAt,
    );
    const checkout = d?.checkouts.find(
      (checkout) => checkout.id === reservation?.checkoutId,
    );
    const sessionsField = {
      name: "sessions",
      label: "Active sessions",
      type: "radio",
      options: [
        { value: "stop", label: "Close active sessions" },
        { value: "keep", label: "Leave active sessions running" },
      ],
    };
    const confirm = (hasSessions: boolean) =>
      setDialog({
        title: "Unreserve checkout",
        description: `${ticket ? `${ticket.identifier} · ${ticket.title}\n` : ""}${checkout?.path || ""}`,
        warning: hasSessions
          ? "The checkout contains active sessions."
          : undefined,
        fields: hasSessions ? [sessionsField] : undefined,
        submit: "Unreserve",
        onSubmit: async (values) => {
          const result = await unwrap(
            rpc.releaseCheckout({
              headers: headers(),
              input: {
                workItemId: item.id,
                confirmOpenSessions: values.sessions === "keep",
                stopOpenSessions: values.sessions === "stop",
              },
            }),
          );
          // Sessions started since the dialog opened still need a choice.
          if (result.requires_session_confirmation) {
            confirm(true);
            return false;
          }
          return result;
        },
      });
    const sessions = sessionSnapshot.data;
    confirm(
      !!checkout &&
        !!sessions &&
        (sessions.occupied_checkouts.includes(checkout.id) ||
          sessions.runs.some(
            (run) => run.checkout_id === checkout.id && !run.closed,
          ) ||
          sessions.terminals.some(
            (terminal) =>
              terminal.checkout_id === checkout.id && !terminal.closed,
          )),
    );
  }
  // Shows or hides a row's work item history: one row's at a time.
  // `subject` names the row, unique within the view.
  function historyButton(subject: string, itemIds: string[], label: string) {
    if (!itemIds.length) return null;
    const open = historyOpen(subject);
    return (
      <button
        id={`history-${subject}`}
        type="button"
        className="secondary small"
        aria-expanded={open}
        aria-label={`${open ? "Hide" : "Show"} work item history for ${label}`}
        onClick={() => setHistory(open ? null : { view, subject, itemIds })}
      >
        {open ? "Hide history" : "History"}
      </button>
    );
  }
  function historyOpen(subject: string) {
    return history?.view === view && history.subject === subject;
  }
  // A card for each of a row's work items. Shared by every table with a
  // History button.
  function workItemHistory(itemIds: string[], label: string) {
    if (!d) return null;
    return (
      <section className="checkout-detail" aria-label={label}>
        {d.items.filter((item) => itemIds.includes(item.id)).map(workItemCard)}
      </section>
    );
  }
  // The work items a PR belongs to: those with that PR, and those reserved in
  // its checkout on its branch.
  function pullRequestItemIds(
    dir: Dashboard["checkouts"][number],
    url: string,
  ) {
    if (!d) return [];
    return d.items
      .filter(
        (item) =>
          d.prs.some((pr) => pr.url === url && pr.workItemId === item.id) ||
          (item.branch === dir.branch &&
            d.reservations.some(
              (r) => r.checkoutId === dir.id && r.workItemId === item.id,
            )),
      )
      .map((item) => item.id);
  }
  function ticketItemIds(ticket: Ticket) {
    return (d?.items || [])
      .filter(
        (item) =>
          item.ticketId === ticket.id ||
          item.additionalTickets.some((t) => t.id === ticket.id),
      )
      .map((item) => item.id);
  }
  // A work item's tickets, state and actions beside its reviews and activity.
  function workItemCard(item: WorkItem) {
    if (!d) return null;
    const ticket = d.tickets.find((t) => t.id === item.ticketId);
    if (!ticket) return null;
    const repo = d.repositories.find((r) => r.id === item.repositoryId);
    const reservation = d.reservations.find(
      (r) => r.workItemId === item.id && !r.releasedAt,
    );
    const checkout = d.checkouts.find(
      (dir) => dir.id === reservation?.checkoutId,
    );
    const pr = d.prs.find((p) => p.workItemId === item.id);
    const rec = d.recommendations[item.id];
    const cycles = d.cycles
      .filter((c) => c.workItemId === item.id)
      .sort((a, b) => b.sequence - a.sequence);
    const events = d.events.filter((e) => e.workItemId === item.id);
    const pastReservations = d.reservations.filter(
      (r) => r.workItemId === item.id && r.releasedAt,
    );
    const checkoutName = (id: string) => {
      const dir = d.checkouts.find((dir) => dir.id === id);
      return (
        dir?.title ||
        dir?.path.split("/").filter(Boolean).at(-1) ||
        "Removed checkout"
      );
    };
    return (
      <article
        key={item.id}
        id={`work-item-history-${item.id}`}
        className="work-card"
      >
        <div className="work-card-overview">
          <div className="work-card-heading">
            {workItemTickets(item)}
            {workflowStatusSelect(item, ticket.identifier)}
          </div>
          <dl className="facts">
            {rec && (
              <div>
                <dt>Recommended step</dt>
                <dd>
                  {rec.text}{" "}
                  <span className="muted">· {rec.owner || item.owner}</span>
                </dd>
              </div>
            )}
            <div>
              <dt>Repository</dt>
              <dd>{repo?.name || "Unknown"}</dd>
            </div>
            <div>
              <dt>Checkout</dt>
              <dd>
                {checkout && reservation ? (
                  <>
                    <code>{checkout.path}</code>
                    <CopyIconButton
                      text={checkout.path}
                      label={`Copy path ${checkout.path}`}
                      tooltip="Copy path"
                    />
                    <small>Reserved {date(reservation.insertedAt)}</small>
                  </>
                ) : (
                  "Unreserved"
                )}
                {pastReservations.map((r) => (
                  <small key={r.id}>
                    Earlier: {checkoutName(r.checkoutId)}, {date(r.insertedAt)}{" "}
                    – {date(r.releasedAt)}
                  </small>
                ))}
              </dd>
            </div>
            <div>
              <dt>Branch</dt>
              <dd>
                {item.branch ? (
                  <>
                    <code>{item.branch}</code>
                    <CopyIconButton
                      text={item.branch}
                      label={`Copy branch name ${item.branch}`}
                      tooltip="Copy branch name"
                    />
                  </>
                ) : (
                  "Not prepared"
                )}
              </dd>
            </div>
            <div>
              <dt>Pull request</dt>
              <dd>
                {pr ? (
                  <>
                    <PullRequestLink href={pr.url} icon>
                      #{pr.number}
                    </PullRequestLink>{" "}
                    · {pr.state}
                    <small>Checked {date(pr.syncedAt)}</small>
                  </>
                ) : (
                  "None linked"
                )}
              </dd>
            </div>
            <div>
              <dt>Testing</dt>
              <dd>{sentence(item.testing)}</dd>
            </div>
          </dl>
          {(item.preparationError || pr?.error || checkout?.error) && (
            <p className="error">
              {item.preparationError || pr?.error || checkout?.error}
            </p>
          )}
          {item.preparation === "running" && (
            <p className="muted">
              Branch preparation is running or was interrupted. Inspect the
              checkout before retrying.{" "}
              <button
                className="quiet"
                onClick={() =>
                  setDialog({
                    title: "Reconcile interrupted preparation",
                    description:
                      "Inspect the current branch and record the outcome. This does not change Git files or unreserve the checkout.",
                    submit: "Inspect and reconcile",
                    onSubmit: () =>
                      unwrap(
                        rpc.reconcileBranch({
                          headers: headers(),
                          input: { workItemId: item.id },
                        }),
                      ),
                  })
                }
              >
                Reconcile
              </button>
            </p>
          )}
          <div className="actions work-card-actions">
            {reservation && checkout && (
              <AgentActions
                checkout={checkout}
                ticket={ticket}
                workItemId={item.id}
                repository={repo?.name || ""}
                disabled={!checkout.available || item.preparation === "running"}
                onUnreserve={() => unreserveCheckout(item)}
              />
            )}
            <button
              className="quiet small"
              onClick={() =>
                setDialog({
                  title: "Assign action owner",
                  fields: [
                    { name: "owner", label: "Owner", value: item.owner },
                  ],
                  submit: "Save owner",
                  onSubmit: (v) =>
                    unwrap(
                      rpc.setOwner({
                        headers: headers(),
                        input: { workItemId: item.id, owner: v.owner },
                      }),
                    ),
                })
              }
            >
              Assign owner
            </button>
            {!reservation ? (
              <button
                className="secondary small"
                onClick={() =>
                  setDialog({
                    title: `Reserve checkout · ${ticket.identifier}`,
                    description: ticket.title,
                    fields: [
                      {
                        name: "checkout",
                        label: repo?.name || "Checkout",
                        options: d.checkouts
                          .filter((x) => x.repositoryId === item.repositoryId)
                          .map((x) => ({
                            value: x.id,
                            label: `${x.path} · ${x.branch || "detached HEAD"}${x.dirty ? " · changes present" : ""}`,
                            disabled:
                              !x.available ||
                              d.reservations.some(
                                (r) => r.checkoutId === x.id && !r.releasedAt,
                              ),
                          })),
                      },
                    ],
                    submit: "Reserve without Git changes",
                    onSubmit: async (v) => {
                      await unwrap(
                        rpc.reserveCheckout({
                          headers: headers(),
                          input: {
                            workItemId: item.id,
                            checkoutId: v.checkout,
                          },
                        }),
                      );
                      clearUnreservedFilter();
                      setReservedCheckoutId(v.checkout);
                    },
                  })
                }
              >
                Reserve
              </button>
            ) : (
              <>
                {/* With a checkout, AgentActions above has this button. */}
                {!checkout && (
                  <button
                    className="secondary small"
                    onClick={() => unreserveCheckout(item)}
                  >
                    Unreserve
                  </button>
                )}
                <button
                  className="secondary small"
                  aria-busy={item.preparation === "running"}
                  disabled={
                    item.preparation === "running" ||
                    item.preparation === "succeeded"
                  }
                  onClick={() =>
                    setDialog({
                      title: "Prepare ticket branch",
                      description: `Fetch origin/main, fast-forward local main, then create and check out ${ticket.identifier} in ${checkout?.path}. Existing branches and unsafe working trees are refused.`,
                      submit: "Prepare branch",
                      onSubmit: () =>
                        unwrap(
                          rpc.prepareBranch({
                            headers: headers(),
                            input: { workItemId: item.id },
                          }),
                        ),
                    })
                  }
                >
                  Prepare branch
                </button>
                <button
                  className="secondary small"
                  aria-busy={busy}
                  disabled={busy}
                  onClick={() =>
                    run(async () => {
                      const result = await unwrap(
                        rpc.developmentHelper({
                          headers: headers(),
                          input: { workItemId: item.id },
                        }),
                      );
                      setDialog({
                        title: `Start development · ${ticket.identifier}`,
                        description: ticket.title,
                        text: result.text,
                      });
                    }, "Instructions ready; status unchanged")
                  }
                >
                  Start development
                </button>
              </>
            )}
            <button
              className="quiet small"
              onClick={() =>
                choosePullRequest(
                  { workItemId: item.id },
                  `Choose PR · ${ticket.identifier}`,
                  d.prs.find((pr) => pr.workItemId === item.id)?.number,
                )
              }
            >
              Choose PR
            </button>
            {(item.status === "ready_for_review" ||
              (item.status === "awaiting_reviews" &&
                (!cycles[0] ||
                  cycles[0].completedAt ||
                  cycles[0].expectedReviewers.length === 0))) && (
              <button
                className="secondary small"
                onClick={() =>
                  setDialog({
                    title: "Register reviews requested",
                    description:
                      item.status === "awaiting_reviews"
                        ? "Optionally track individual reviewers in the current round. Enter GitHub logins or names, separated by commas. This does not send requests."
                        : "Send requests externally first. Enter GitHub logins or names, separated by commas. This starts a tracked review round.",
                    fields: [
                      { name: "reviewers", label: "Expected reviewers" },
                    ],
                    submit: "Track reviewers",
                    onSubmit: (v) =>
                      unwrap(
                        rpc.requestReviews({
                          headers: headers(),
                          input: {
                            workItemId: item.id,
                            reviewers: v.reviewers
                              .split(",")
                              .map((s) => s.trim())
                              .filter(Boolean),
                          },
                        }),
                      ),
                  })
                }
              >
                Track expected reviewers
              </button>
            )}
            <GithubIdentitySelect
              id={`work-item-identity-${item.id}`}
              label="GitHub identity"
              target={{ workItemId: item.id }}
              value={item.githubLogin}
              fallback={`Repository default${repo?.githubLogin ? ` (${repo.githubLogin})` : ""}`}
            />
          </div>
        </div>
        <div className="work-card-history">
          {cycles.length > 0 && (
            <section>
              <h4>Reviews</h4>
              {cycles.map((c) => (
                <div className="review-round" key={c.id}>
                  <strong>Round {c.sequence}</strong>{" "}
                  <span className="muted">{date(c.insertedAt)}</span>
                  <ul>
                    {c.expectedReviewers.map((reviewer) => {
                      const review = c.manualReviews[reviewer];
                      return (
                        <li key={reviewer}>
                          {reviewer}{" "}
                          <span className="muted">
                            ·{" "}
                            {review
                              ? `${sentence(review.decision.toLowerCase())}, ${date(review.at)}`
                              : "No review recorded"}
                          </span>
                          {review?.rationale && <p>{review.rationale}</p>}
                        </li>
                      );
                    })}
                  </ul>
                  {c.expectedReviewers.length > 0 && (
                    <button
                      className="quiet small"
                      onClick={() =>
                        setDialog({
                          title: `Record review · round ${c.sequence}`,
                          fields: [
                            {
                              name: "reviewer",
                              label: "Reviewer",
                              options: c.expectedReviewers.map((r) => ({
                                value: r,
                                label: r,
                              })),
                            },
                            {
                              name: "decision",
                              label: "Review outcome",
                              options: [
                                { value: "APPROVED", label: "Approved" },
                                {
                                  value: "CHANGES_REQUESTED",
                                  label: "Changes requested",
                                },
                                { value: "COMMENTED", label: "Comments only" },
                              ],
                            },
                            {
                              name: "rationale",
                              label: "Evidence / reference",
                              type: "textarea",
                            },
                          ],
                          submit: "Record evidence (status unchanged)",
                          onSubmit: (v) =>
                            unwrap(
                              rpc.recordReview({
                                headers: headers(),
                                input: {
                                  cycleId: c.id,
                                  reviewer: v.reviewer,
                                  decision: v.decision,
                                  rationale: v.rationale,
                                },
                              }),
                            ),
                        })
                      }
                    >
                      Record manual review
                    </button>
                  )}
                </div>
              ))}
            </section>
          )}
          <section>
            <h4>Activity</h4>
            {events.length === 0 && (
              <p className="muted">No recorded activity yet.</p>
            )}
            <ol className="work-item-activity">
              {events.map((e) => {
                const moved = e.previousStatus !== e.newStatus;
                return (
                  <li key={e.id}>
                    <strong>
                      {e.kind === "checkout_released"
                        ? "Checkout unreserved"
                        : sentence(e.kind)}
                    </strong>
                    {moved && (
                      <span>
                        {" "}
                        {historyStatusLabel(e.previousStatus)} →{" "}
                        {historyStatusLabel(e.newStatus)}
                      </span>
                    )}
                    <small>
                      {date(e.insertedAt)} · {e.source} · {e.actor}
                    </small>
                    {e.rationale && <p>{e.rationale}</p>}
                    {Object.keys(e.evidence).length > 0 && (
                      <details>
                        <summary>Evidence</summary>
                        <pre>{JSON.stringify(e.evidence, null, 2)}</pre>
                      </details>
                    )}
                  </li>
                );
              })}
            </ol>
          </section>
        </div>
      </article>
    );
  }
  return React.createElement(
    TerminalHistoryProvider,
    { dashboard: d },
    <div
      className="app-shell"
      // Workspace, Checkouts and Pull Requests have no tab bar, so their
      // panels keep the page's top margin under the app header while they
      // scroll.
      style={
        {
          "--panel-gap":
            view === "work" || view === "checkouts" || view === "pullRequests"
              ? "24px"
              : "0px",
        } as React.CSSProperties
      }
    >
      <aside id="sidebar" className="sidebar">
        <div className="brand">
          <a
            id="nav-repository"
            className={["brand-link", brandIntro && "brand-link-intro"]
              .filter(Boolean)
              .join(" ")}
            onAnimationEnd={() => setBrandIntro(false)}
            href="https://github.com/dev-guy/minions"
            target="_blank"
            rel="noopener noreferrer"
            title="Minions on GitHub"
          >
            {appName}
          </a>
          <BrandMark animate={generalSettings.animate_logo} />
          <SidebarResetButton />
        </div>
        <nav aria-label="Main navigation">
          {(
            [
              ["documents", "✎", VIEW_TITLES.documents],
              [
                "plans",
                <span className="hero-map size-4" />,
                VIEW_TITLES.plans,
              ],
              [
                "directories",
                <span className="hero-folder size-4" />,
                VIEW_TITLES.directories,
              ],
              [
                "checkouts",
                <LinkIcon kind="checkout" />,
                VIEW_TITLES.checkouts,
              ],
              [
                "pullRequests",
                <LinkIcon kind="pr" />,
                VIEW_TITLES.pullRequests,
              ],
              ["tickets", <LinkIcon kind="ticket" />, VIEW_TITLES.tickets],
              [
                "work",
                <span className="hero-rocket-launch size-4" />,
                VIEW_TITLES.work,
              ],
              ["tmux", null, VIEW_TITLES.tmux],
            ] as const
          ).map(([key, icon, title]) => (
            <React.Fragment key={key}>
              {key === "tmux" ? (
                <div className="sidebar-nav-sessions">
                  <a
                    id="nav-tmux"
                    className="nav-link"
                    href={viewPath(key)}
                    title={SESSIONS_NAV_HINT}
                    aria-current={
                      view === key && !sessionOpen ? "page" : undefined
                    }
                    onClick={(event) => {
                      if (modifiedClick(event)) return;
                      event.preventDefault();
                      closeSessionPanels();
                      setView(key);
                    }}
                  >
                    <span aria-hidden />
                    {title}
                  </a>
                  <TerminalHistoryMenu id="nav-session-history" />
                </div>
              ) : (
                <a
                  id={`nav-${key}`}
                  className="nav-link"
                  href={viewPath(key)}
                  aria-current={
                    view === key && !sessionOpen ? "page" : undefined
                  }
                  onClick={(event) => {
                    if (modifiedClick(event)) return;
                    event.preventDefault();
                    closeSessionPanels();
                    setView(key);
                  }}
                >
                  <span aria-hidden>{icon}</span>
                  {title}
                </a>
              )}
              {key === "tmux" && (
                <>
                  <SessionNavButton />
                  <RecentSessionLinks />
                </>
              )}
            </React.Fragment>
          ))}
        </nav>
      </aside>
      <SidebarResizer sidebarId="sidebar" />
      <main>
        <header ref={topbarRef} className="topbar">
          <h1 id="page-title" className="topbar-title">
            {sessionOpen && openSession ? (
              <>
                {[VIEW_TITLES.tmux, openSession.checkout, ""]
                  .filter((part) => part !== undefined)
                  .join(" · ")}
                {openSession.harness ? (
                  <SessionHarnessIcon
                    harnessKey={openSession.harness}
                    size={18}
                  />
                ) : (
                  <span
                    className="session-harness-icon"
                    role="img"
                    aria-label="Terminal"
                    title="Terminal"
                  >
                    <HarnessIcon name="terminal" size={18} />
                  </span>
                )}
                {openSession.name}
              </>
            ) : (
              pageTitle
            )}
          </h1>
          <div className="topbar-account">
            {!sessionOpen &&
              view !== "settings" &&
              view !== "documents" &&
              view !== "plans" && (
                <RefreshButton
                  id={`refresh-${view}`}
                  busy={manualRefreshing || query.isFetching}
                  receivedAt={receivedAt}
                  failed={query.isError}
                  onClick={() => void refreshDashboard()}
                />
              )}
            <AgentInbox />
            <RemindersButton />
            <button
              id="nav-settings"
              type="button"
              className="header-settings-button"
              aria-label="Settings"
              title="Settings"
              aria-current={
                view === "settings" && !sessionOpen ? "page" : undefined
              }
              onClick={() => {
                closeSessionPanels();
                setView("settings");
              }}
            >
              <span className="hero-cog-6-tooth size-5" aria-hidden="true" />
            </button>
            <a
              id="nav-user-guide"
              className="header-settings-button"
              href={routePath({ view: "guide" })}
              aria-label="User guide"
              title="User guide"
              aria-current={
                view === "guide" && !sessionOpen ? "page" : undefined
              }
              onClick={(event) => {
                if (modifiedClick(event)) return;
                event.preventDefault();
                closeSessionPanels();
                setView("guide");
              }}
            >
              <span className="header-help-mark" aria-hidden="true">
                ?
              </span>
            </a>
            {(d?.session.username || d?.session.email) && (
              <UserMenu
                username={d.session.username || d.session.email}
                admin={d.session.admin}
                firstName={d.session.first_name}
                lastName={d.session.last_name}
                editProfile={editProfile}
              />
            )}
          </div>
        </header>
        <div
          className={view === "settings" ? "content" : "content content-inset"}
        >
          {(notice || query.error) && (
            <div role="status" className="notice">
              {query.error?.message || notice}
            </div>
          )}
          {query.isPending ? (
            <div
              id="workspace-loader"
              className="workspace-loader"
              role="status"
            >
              <span className="workspace-spinner" aria-hidden="true" />
              <span className="sr-only">Loading your workspace…</span>
            </div>
          ) : !d ? (
            <div className="empty">
              <h2>Could not load the workspace</h2>
              <button onClick={refresh}>Try again</button>
            </div>
          ) : (
            <>
              {view === "work" && <>{checkoutPanel()}</>}
              {view === "pullRequests" && pullRequestsPanel()}
              {view === "tmux" && <TmuxSessions />}
              {view === "directories" && (
                <DirectoriesView
                  tab={directoriesTab}
                  onTab={(tab) => go({ view: "directories", tab })}
                  bar={directoriesBar}
                  nameFilter={directoriesNameFilter}
                  onNameFilter={setDirectoriesNameFilter}
                  sessionsFilter={directoriesSessionsFilter}
                  onSessionsFilter={setDirectoriesSessionsFilter}
                  removed={
                    <section
                      className="panel removed-checkouts"
                      id="directories-removed-panel"
                      role="tabpanel"
                      aria-labelledby="directories-removed-tab"
                    >
                      <div className="toolbar">
                        <h2>
                          <RowCount
                            shown={removedCheckoutsTable.count ?? 0}
                            total={removedCheckoutsTable.count ?? 0}
                            filtering={false}
                            noun="removed directory"
                            plural="removed directories"
                          />
                        </h2>
                      </div>
                      {removedCheckoutsTable.isPending ||
                      (removedCheckoutsTable.isError &&
                        !removedCheckoutsTable.data) ? (
                        <TableLoadState
                          table={removedCheckoutsTable}
                          label="removed directories"
                        />
                      ) : removedCheckoutsTable.rows.length === 0 ? (
                        <div className="empty">
                          <p>No removed directories.</p>
                        </div>
                      ) : (
                        <TableWindowScroll
                          table={removedCheckoutsTable}
                          className="table-window"
                        >
                          <TableEdge
                            table={removedCheckoutsTable}
                            direction="previous"
                          />
                          {removedCheckoutsTable.rows.map((checkout) => (
                            <div
                              className="root-row"
                              key={checkout.id}
                              data-table-row={checkout.id}
                              data-table-anchor={checkout.id}
                            >
                              <span className="checkout-copy-value">
                                <code>{checkout.path}</code>
                                <CopyIconButton
                                  text={checkout.path}
                                  label={`Copy path ${checkout.path}`}
                                  tooltip="Copy path"
                                />
                              </span>
                              <button
                                id={`restore-checkout-${checkout.id}`}
                                className="secondary small"
                                aria-busy={busy}
                                disabled={busy}
                                onClick={() =>
                                  void run(
                                    () =>
                                      unwrap(
                                        rpc.restoreCheckout({
                                          headers: headers(),
                                          input: { checkoutId: checkout.id },
                                        }),
                                      ),
                                    "Checkout restored",
                                  )
                                }
                              >
                                Restore
                              </button>
                            </div>
                          ))}
                          <TableEdge
                            table={removedCheckoutsTable}
                            direction="next"
                          />
                          <TableRange table={removedCheckoutsTable} />
                        </TableWindowScroll>
                      )}
                    </section>
                  }
                  onScanChange={(root, scan) =>
                    void run(
                      () =>
                        unwrap(
                          rpc.updateScanRoot({
                            headers: headers(),
                            input: { id: root.id, scan },
                          }),
                        ),
                      scan
                        ? "Scans will look for repositories here"
                        : "Scans will skip this directory",
                    )
                  }
                  dashboard={d}
                  busy={busy}
                  onScan={() =>
                    void run(
                      () => unwrap(rpc.rescan({ headers: headers() })),
                      "Scan complete",
                    )
                  }
                  onAdd={() => setScanRootPicker({ scan: false })}
                  onRemove={(root) =>
                    setDialog({
                      title: "Remove directory",
                      description: `${root.path}. New sessions can't start here or in checkouts beneath it, unless another directory contains them. Files, checkout history and running sessions are kept.`,
                      danger: true,
                      submit: "Remove directory",
                      onSubmit: () =>
                        unwrap(
                          rpc.removeScanRoot({
                            headers: headers(),
                            input: { id: root.id },
                          }),
                        ),
                    })
                  }
                />
              )}
              {view === "documents" &&
                (localFile ? (
                  <React.Suspense
                    fallback={<p role="status">Loading the file…</p>}
                  >
                    {localFile.kind === "json" ? (
                      <JsonFileView
                        key={localFile.file}
                        file={localFile.file}
                        full={localFile.full}
                      />
                    ) : (
                      <MarkdownFileView
                        key={localFile.file}
                        file={localFile.file}
                        full={localFile.full}
                      />
                    )}
                  </React.Suspense>
                ) : (
                  <DocumentsView />
                ))}
              {route.view === "plans" && route.planId && (
                <PlanView
                  key={route.planId}
                  dashboard={d}
                  tab={route.tab ?? "queue"}
                  planId={route.planId}
                  adding={addingToPlan === route.planId}
                  onAddingStarted={addingStarted}
                  onTab={(tab) =>
                    go({ view: "plans", tab, planId: route.planId })
                  }
                />
              )}
              {route.view === "plans" && !route.planId && (
                <PlansList
                  onOpen={(planId) => go({ view: "plans", planId })}
                  onAddTicket={(planId) => {
                    setAddingToPlan(planId);
                    go({ view: "plans", tab: "edit", planId });
                  }}
                  summary={
                    <div className="stats plan-stats">
                      <div>
                        <small>IN DEVELOPMENT</small>
                        <strong>
                          {
                            d.items.filter((i) => i.status === "in_development")
                              .length
                          }
                        </strong>
                      </div>
                      <div>
                        <small>IN REVIEW</small>
                        <strong>
                          {
                            d.items.filter((i) =>
                              [
                                "awaiting_reviews",
                                "reviews_returned",
                                "addressing_reviews",
                                "awaiting_human_approval",
                              ].includes(i.status),
                            ).length
                          }
                        </strong>
                      </div>
                      <div>
                        <small>RESERVED CHECKOUTS</small>
                        <strong>
                          {d.reservations.filter((r) => !r.releasedAt).length}
                          <span>
                            {" / "}
                            {d.checkouts.filter((c) => !isScanRoot(c)).length}
                          </span>
                        </strong>
                      </div>
                      <div id="approved-pr-checkouts-count">
                        <small>APPROVED PR CHECKOUTS</small>
                        <strong>
                          {d.checkouts.filter(checkoutPrApproved).length}
                        </strong>
                      </div>
                    </div>
                  }
                />
              )}
              {view === "guide" && (
                <React.Suspense
                  fallback={<p role="status">Loading the user guide…</p>}
                >
                  <UserGuide />
                </React.Suspense>
              )}
              {view === "tickets" && (
                <>
                  <div
                    ref={ticketsBar}
                    className="terminal-view-tabs settings-tabs tickets-tab-bar sticky-tab-bar joined-tabs tabs-attached"
                    role="tablist"
                    aria-label="Ticket views"
                  >
                    {["tracked", "search"].map((tab, index) => (
                      <button
                        key={tab}
                        id={`tickets-${tab}-tab`}
                        role="tab"
                        aria-selected={ticketsTab === tab}
                        aria-controls={`tickets-${tab}-panel`}
                        tabIndex={ticketsTab === tab ? 0 : -1}
                        onClick={() => setTicketsTab(tab)}
                        onKeyDown={(event) => {
                          if (
                            ![
                              "ArrowLeft",
                              "ArrowRight",
                              "Home",
                              "End",
                            ].includes(event.key)
                          )
                            return;
                          event.preventDefault();
                          const next =
                            event.key === "Home"
                              ? "tracked"
                              : event.key === "End"
                                ? "search"
                                : index === 0
                                  ? "search"
                                  : "tracked";
                          setTicketsTab(next);
                          document
                            .getElementById(`tickets-${next}-tab`)
                            ?.focus();
                        }}
                      >
                        {tab === "tracked" ? (
                          ticketTabLabels.tracked
                        ) : (
                          <>
                            <LinkIcon kind="ticket" />
                            {ticketTabLabels.search}
                          </>
                        )}
                      </button>
                    ))}
                  </div>
                  <div
                    id="tickets-search-panel"
                    role="tabpanel"
                    aria-labelledby="tickets-search-tab"
                    hidden={ticketsTab !== "search"}
                  >
                    <section className="panel ticket-search-panel">
                      {!searchSystems.available.length ? (
                        <p role="status">
                          Connect or enable a ticket system in Settings →
                          Tickets to search.
                        </p>
                      ) : (
                        <>
                          {includesLinear && (
                            <div className="ticket-search-filter-count">
                              <FilterCountChip
                                id="clear-ticket-search-filters"
                                count={
                                  Object.values(ticketSearchFilters).filter(
                                    (ids) => ids.length > 0,
                                  ).length
                                }
                                clearLabel="Clear filters"
                                onClear={() => {
                                  setTicketSearchFilters({
                                    teamPrefixes: [],
                                    assigneeIds: [],
                                    cycleIds: [],
                                    statusIds: [],
                                  });
                                  setTicketSearchActive(true);
                                  setSearchCursors({});
                                  setRequestedTerm(ticketTerm.trim());
                                }}
                              />
                            </div>
                          )}
                          <div
                            className="ticket-search-filter-bar"
                            role="group"
                            aria-label="Ticket search filters"
                          >
                            <SearchSystemsFilter
                              systems={searchSystems}
                              onChange={() => setSearchCursors({})}
                            />
                            {includesLinear && (
                              <>
                                {(
                                  [
                                    {
                                      kind: "team",
                                      label: "Team",
                                      field: "teamPrefixes",
                                    },
                                    {
                                      kind: "assignee",
                                      label: "Assignee",
                                      field: "assigneeIds",
                                    },
                                    {
                                      kind: "cycle",
                                      label: "Cycle",
                                      field: "cycleIds",
                                    },
                                    {
                                      kind: "status",
                                      label: "Status",
                                      field: "statusIds",
                                    },
                                  ] as const
                                ).map(({ kind, label, field }) => (
                                  <TicketSearchFilter
                                    key={
                                      kind === "team" || kind === "assignee"
                                        ? kind
                                        : `${kind}-${ticketSearchFilters.teamPrefixes.join(",")}`
                                    }
                                    kind={kind}
                                    label={label}
                                    teamPrefixes={
                                      ticketSearchFilters.teamPrefixes
                                    }
                                    selected={ticketSearchFilters[field]}
                                    onChange={(ids) => {
                                      setTicketSearchFilters((current) => ({
                                        ...current,
                                        [field]: ids,
                                        ...(kind === "team"
                                          ? { cycleIds: [], statusIds: [] }
                                          : {}),
                                      }));
                                      setTicketSearchActive(true);
                                      setSearchCursors({});
                                      setRequestedTerm(ticketTerm.trim());
                                      if (ticketSearchTimer.current)
                                        clearTimeout(ticketSearchTimer.current);
                                    }}
                                  />
                                ))}
                                {searchSystems.selected.length > 1 && (
                                  <small>
                                    These filters apply only to Linear.
                                  </small>
                                )}
                              </>
                            )}
                          </div>
                        </>
                      )}
                      <form
                        className="actions"
                        onSubmit={(event) => {
                          event.preventDefault();
                          searchTickets();
                        }}
                      >
                        <input
                          id="ticket-search-query"
                          maxLength={200}
                          aria-label="Search tickets"
                          placeholder="Ticket ID or keywords…"
                          value={ticketTerm}
                          onChange={(event) => {
                            setTicketSearchActive(true);
                            setTicketTerm(event.target.value);
                          }}
                        />
                        <button
                          aria-busy={busy || searchingTickets}
                          disabled={
                            busy || searchingTickets || !searchTargets.length
                          }
                        >
                          Search
                        </button>
                        {ticketSearchActive && (
                          <button
                            id="close-ticket-search-results"
                            type="button"
                            className="quiet small"
                            aria-label="Close results"
                            title="Close results"
                            onClick={() => {
                              if (ticketSearchTimer.current)
                                clearTimeout(ticketSearchTimer.current);
                              setTicketSearchActive(false);
                            }}
                          >
                            ×
                          </button>
                        )}
                      </form>
                      <JumpToFilters id="ticket-search-jump-to-filters" />
                      {ticketSearchActive &&
                        searchTargets.length > 0 &&
                        [
                          {
                            key: "tracked",
                            title: "Tracked",
                            search: trackedSearch,
                          },
                          {
                            key: "live",
                            title: "Live results",
                            search: liveSearch,
                          },
                        ].map(({ key, title, search }) => (
                          <section
                            className="ticket-search-results"
                            key={key}
                            aria-labelledby={`ticket-search-${key}-heading`}
                          >
                            <h3 id={`ticket-search-${key}-heading`}>{title}</h3>
                            {searchTargets.map((system, index) => {
                              const results = search[index];
                              const waiting =
                                ticketTerm.trim() !== requestedTerm;
                              const result = waiting ? undefined : results.data;
                              return (
                                <div key={system.id}>
                                  {searchTargets.length > 1 && (
                                    <h4>{ticketSystemLabel(system)}</h4>
                                  )}
                                  {(waiting || results.isFetching) && (
                                    <p role="status">Searching…</p>
                                  )}
                                  {!waiting && results.isError && (
                                    <p role="alert">{results.error.message}</p>
                                  )}
                                  {result?.nodes.length === 0 &&
                                    !results.isFetching && (
                                      <p>No matching tickets.</p>
                                    )}
                                  {result?.nodes.map((ticket) => {
                                    const trackedId = ticket.trackedTicketId;
                                    return (
                                      <div
                                        className="actions ticket-search-result"
                                        key={ticket.id}
                                      >
                                        <button
                                          aria-busy={busy}
                                          disabled={busy}
                                          onClick={() => {
                                            if (trackedId) {
                                              showTrackedTicket(
                                                ticket.identifier,
                                              );
                                              return;
                                            }
                                            void run(async () => {
                                              await unwrap(
                                                rpc.trackProviderTicket({
                                                  headers: headers(),
                                                  input: {
                                                    ticketSystemId: system.id,
                                                    reference: ticket.id,
                                                  },
                                                }),
                                              );
                                              void cache.invalidateQueries({
                                                queryKey: ["ticket-search"],
                                              });
                                              showTrackedTicket(
                                                ticket.identifier,
                                              );
                                            }, "Ticket added to workspace");
                                          }}
                                        >
                                          {trackedId
                                            ? "Show tracked ticket"
                                            : "Track"}
                                        </button>
                                        <TicketLink
                                          ticket={{
                                            ...ticket,
                                            ticketSystem: system,
                                          }}
                                          to={false}
                                        >
                                          <strong>{ticket.identifier}</strong>
                                        </TicketLink>
                                        <div className="ticket-search-result-content">
                                          <span>{ticket.title}</span>
                                          {ticket.parent && (
                                            <p className="ticket-search-result-parent">
                                              Subtask of{" "}
                                              <TicketLink
                                                ticket={ticket.parent}
                                                to={false}
                                              />
                                            </p>
                                          )}
                                          {key === "live" && (
                                            <dl className="ticket-search-result-meta">
                                              <div>
                                                <dt>Assignee</dt>
                                                <dd>
                                                  {ticket.assignee
                                                    ?.displayName ||
                                                    ticket.assignee?.name ||
                                                    "Unassigned"}
                                                </dd>
                                              </div>
                                              <div>
                                                <dt>Cycle</dt>
                                                <dd>
                                                  {ticket.cycle?.name ||
                                                    (ticket.cycle?.number !=
                                                    null
                                                      ? `Cycle ${ticket.cycle.number}`
                                                      : "No cycle")}
                                                </dd>
                                              </div>
                                              <div>
                                                <dt>Status</dt>
                                                <dd>
                                                  {ticket.state?.name ||
                                                    "Unknown"}
                                                </dd>
                                              </div>
                                            </dl>
                                          )}
                                        </div>
                                        {trackedId && (
                                          <button
                                            type="button"
                                            className="quiet small"
                                            aria-label={`View ${ticket.identifier} in Workspace`}
                                            onClick={() =>
                                              openTicketWorkspace(
                                                ticket.identifier,
                                              )
                                            }
                                          >
                                            View in Workspace
                                          </button>
                                        )}
                                      </div>
                                    );
                                  })}
                                  {result?.pageInfo.hasNextPage &&
                                    result.pageInfo.endCursor && (
                                      <button
                                        aria-busy={busy || results.isFetching}
                                        disabled={busy || results.isFetching}
                                        onClick={() =>
                                          setSearchCursors((current) => ({
                                            ...current,
                                            [key + system.id]:
                                              result.pageInfo.endCursor!,
                                          }))
                                        }
                                      >
                                        Next results
                                      </button>
                                    )}
                                </div>
                              );
                            })}
                          </section>
                        ))}
                    </section>
                  </div>
                  <div
                    id="tickets-tracked-panel"
                    role="tabpanel"
                    aria-labelledby="tickets-tracked-tab"
                    hidden={ticketsTab !== "tracked"}
                  >
                    <section className="panel checkout-panel">
                      <div className="toolbar toolbar-start">
                        <div className="row-count-heading">
                          <h2>
                            <RowCount
                              shown={trackedTickets.count ?? 0}
                              total={
                                ticketMetadata.data?.total ??
                                trackedTickets.count ??
                                0
                              }
                              filtering={
                                !!(
                                  search ||
                                  ticketIdentifier ||
                                  ticketLinearStatus ||
                                  ticketTeam ||
                                  ticketCycle ||
                                  ticketArchived ||
                                  ticketHasCheckout ||
                                  ticketSessions
                                )
                              }
                              noun="ticket"
                            />
                          </h2>
                          <FilterCountChip
                            id="clear-ticket-filters"
                            count={
                              [
                                search,
                                ticketIdentifier,
                                ticketLinearStatus,
                                ticketTeam,
                                ticketCycle,
                                ticketArchived,
                                ticketHasCheckout,
                                ticketSessions,
                              ].filter(Boolean).length
                            }
                            clearLabel="Clear filters"
                            onClear={() => {
                              setSearch("");
                              setTicketIdentifier("");
                              setTicketLinearStatus("");
                              setTicketTeam("");
                              setTicketCycle("");
                              setTicketArchived("");
                              setTicketHasCheckout("");
                              setTicketSessions("");
                            }}
                          />
                        </div>
                        <div
                          id="tickets-filters"
                          className="filters labelled-filters"
                        >
                          <WorkspaceSearchFilter
                            idPrefix="tickets"
                            field="identifier"
                            label="Ticket ID"
                            value={ticketIdentifier}
                            onChange={(value) => {
                              setTicketIdentifier(value);
                            }}
                          />
                          <WorkspaceSearchFilter
                            idPrefix="tickets"
                            field="text"
                            label="Ticket title or description"
                            value={search}
                            onChange={(value) => {
                              setSearch(value);
                            }}
                          />
                          <WorkspaceSelectFilter
                            idPrefix="tickets"
                            field="linear-status"
                            label="Status"
                            value={ticketLinearStatus}
                            onChange={(value) => {
                              setTicketLinearStatus(value);
                            }}
                            options={(
                              ticketMetadata.data?.linearStatuses ?? []
                            ).map((status) => ({
                              value: status,
                              label: status,
                            }))}
                          />
                          <WorkspaceMultiSelectFilter
                            idPrefix="tickets"
                            field="team"
                            label="Team"
                            value={ticketTeams}
                            onChange={(teams) => {
                              setTicketTeam(
                                teams.length ? JSON.stringify(teams) : "",
                              );
                            }}
                            options={(
                              ticketMetadata.data?.teamOptions ?? []
                            ).map((team) => ({ value: team, label: team }))}
                          />
                          <WorkspaceMultiSelectFilter
                            idPrefix="tickets"
                            field="cycle"
                            label="Cycle"
                            value={ticketCycles}
                            onChange={(cycles) => {
                              setTicketCycle(
                                cycles.length ? JSON.stringify(cycles) : "",
                              );
                            }}
                            options={[
                              { value: "__none__", label: "No cycle" },
                              ...(ticketMetadata.data?.cycleOptions ?? []).map(
                                (cycle) => ({
                                  value: cycle,
                                  label: cycle,
                                }),
                              ),
                            ]}
                          />
                          <WorkspaceChoiceFilter
                            idPrefix="tickets"
                            field="archived"
                            label="Archived"
                            value={ticketArchived}
                            onChange={(value) => {
                              setTicketArchived(value);
                            }}
                            options={[
                              {
                                value: "true",
                                label: "Archived",
                                title: "Show archived tickets",
                              },
                              {
                                value: "false",
                                label: "Not archived",
                                title: "Show tickets that aren't archived",
                              },
                            ]}
                          />
                          <WorkspaceChoiceFilter
                            idPrefix="tickets"
                            field="reservation"
                            label="Reservation"
                            value={ticketHasCheckout}
                            onChange={(value) => {
                              setTicketHasCheckout(value);
                            }}
                            options={[
                              {
                                value: "true",
                                label: "Reserved",
                                title: "Show tickets with a reserved checkout",
                              },
                              {
                                value: "false",
                                label: "Unreserved",
                                title: "Show tickets without a checkout",
                              },
                            ]}
                          />
                          <SessionsFilter
                            idPrefix="tickets"
                            value={ticketSessions}
                            onChange={setTicketSessions}
                          />
                        </div>
                      </div>
                      <JumpToFilters id="tickets-jump-to-filters" />
                      <CheckoutJumpBar
                        checkouts={ticketRows.flatMap(({ checkout }) =>
                          checkout
                            ? [
                                {
                                  anchor: `tickets-checkout-${checkout.id}`,
                                  label:
                                    checkout.title ||
                                    checkout.path
                                      .split("/")
                                      .filter(Boolean)
                                      .at(-1) ||
                                    checkout.path,
                                },
                              ]
                            : [],
                        )}
                      />
                      {trackedTickets.isPending ||
                      (trackedTickets.isError && !trackedTickets.data) ? (
                        <TableLoadState
                          table={trackedTickets}
                          label="tickets"
                        />
                      ) : filtered.length ? (
                        <TableScroll table={trackedTickets}>
                          <table id="tickets-table">
                            <thead>
                              <tr className="table-reset-sorting-row">
                                <th colSpan={columns.length}>
                                  {ticketSorts.length > 0 && (
                                    <button
                                      id="reset-tickets-sorting"
                                      type="button"
                                      className="secondary small"
                                      onClick={() => {
                                        setTicketSorts([]);
                                      }}
                                    >
                                      Reset sorting
                                    </button>
                                  )}
                                  <small>
                                    Shift-click a column heading to sort by
                                    multiple columns. Numbers show sort
                                    precedence.
                                  </small>
                                </th>
                              </tr>
                              <tr>
                                {columns.map((column) => (
                                  <th
                                    key={column.id}
                                    aria-sort={ticketAriaSort(column.id)}
                                  >
                                    {column.header}
                                  </th>
                                ))}
                              </tr>
                            </thead>
                            <tbody>
                              <TableEdge
                                table={trackedTickets}
                                direction="previous"
                                columns={columns.length}
                              />
                              {ticketRows.map((row) => (
                                <React.Fragment
                                  key={`${row.ticket.id}:${row.checkout?.id ?? ""}`}
                                >
                                  <tr
                                    data-table-row={row.ticket.id}
                                    data-table-anchor={`${row.ticket.id}:${row.checkout?.id ?? ""}`}
                                    id={
                                      row.checkout
                                        ? `tickets-checkout-${row.checkout.id}`
                                        : undefined
                                    }
                                  >
                                    {columns.map((column) => (
                                      <td
                                        key={column.id}
                                        className={`ticket-col-${column.id}`}
                                      >
                                        {column.cell(row)}
                                      </td>
                                    ))}
                                  </tr>
                                  {row.last &&
                                    historyOpen(`ticket-${row.ticket.id}`) && (
                                      <tr>
                                        <td
                                          className="checkout-detail-cell"
                                          colSpan={columns.length}
                                        >
                                          {workItemHistory(
                                            ticketItemIds(row.ticket),
                                            "Work items associated with this ticket",
                                          )}
                                        </td>
                                      </tr>
                                    )}
                                </React.Fragment>
                              ))}
                              <TableEdge
                                table={trackedTickets}
                                direction="next"
                                columns={columns.length}
                              />
                            </tbody>
                          </table>
                        </TableScroll>
                      ) : (
                        <div className="empty">
                          <div className="empty-icon">◫</div>
                          <h3>
                            {search ||
                            ticketIdentifier ||
                            ticketCycle ||
                            ticketLinearStatus ||
                            ticketArchived ||
                            ticketHasCheckout ||
                            ticketSessions ||
                            ticketMetadata.data?.total
                              ? "No matching tickets"
                              : "Your next project starts here"}
                          </h3>
                          <p>
                            {search ||
                            ticketIdentifier ||
                            ticketCycle ||
                            ticketLinearStatus ||
                            ticketArchived ||
                            ticketHasCheckout ||
                            ticketSessions ||
                            ticketMetadata.data?.total
                              ? "Try another search or adjust the filters."
                              : "Connect a ticket system in Settings → Tickets, then search for tickets to track. To discover your repositories, add their folders on the Directories page."}
                          </p>
                          {!search &&
                            !ticketIdentifier &&
                            !ticketCycle &&
                            !ticketLinearStatus &&
                            !ticketArchived &&
                            !ticketHasCheckout &&
                            !ticketSessions &&
                            !ticketMetadata.data?.total && (
                              <div className="actions empty-actions">
                                <button
                                  className="secondary"
                                  onClick={() => {
                                    setSettingsTab("tickets");
                                  }}
                                >
                                  Set up tickets →
                                </button>
                                {!hasDirectories && (
                                  <button
                                    id="tickets-add-directories"
                                    type="button"
                                    className="secondary"
                                    onClick={() => setView("directories")}
                                  >
                                    Add directories →
                                  </button>
                                )}
                              </div>
                            )}
                        </div>
                      )}
                    </section>
                  </div>
                </>
              )}
              {view === "checkouts" && checkoutPanel()}
              {view === "settings" && (
                <div className="settings-page">
                  <div
                    ref={measureSettingsBar}
                    className="terminal-view-tabs settings-tabs sticky-tab-bar"
                    role="tablist"
                    aria-label="Settings"
                  >
                    {settingsTabs.map(({ id: tab, label }, index) => (
                      <button
                        key={tab}
                        id={`settings-${tab}-tab`}
                        type="button"
                        role="tab"
                        aria-selected={settingsTab === tab}
                        aria-controls={`settings-${tab}-panel`}
                        tabIndex={settingsTab === tab ? 0 : -1}
                        onClick={() => setSettingsTab(tab)}
                        onKeyDown={(event) => {
                          if (
                            ![
                              "ArrowLeft",
                              "ArrowRight",
                              "Home",
                              "End",
                            ].includes(event.key)
                          )
                            return;
                          event.preventDefault();
                          const nextIndex =
                            event.key === "Home"
                              ? 0
                              : event.key === "End"
                                ? settingsTabs.length - 1
                                : (index +
                                    (event.key === "ArrowRight" ? 1 : -1) +
                                    settingsTabs.length) %
                                  settingsTabs.length;
                          const next = settingsTabs[nextIndex].id;
                          setSettingsTab(next);
                          document
                            .getElementById(`settings-${next}-tab`)
                            ?.focus();
                        }}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <div
                    className="settings-panel"
                    id="settings-roots-panel"
                    role="tabpanel"
                    aria-labelledby="settings-roots-tab"
                    hidden={settingsTab !== "roots"}
                  >
                    <RefreshIntervals
                      id="checkout-refresh"
                      title="Refresh"
                      fields={[
                        "git_active_seconds",
                        "git_idle_seconds",
                        "checkout_scan_minutes",
                      ]}
                    >
                      Git state refreshes while Workspace or Checkouts is
                      visible and pauses when the browser tab is in the
                      background. Checkouts without an open session always use
                      the idle interval. Full scans of the directories you chose
                      to scan run in the background while someone is signed in
                      and use a new interval within a minute.
                    </RefreshIntervals>
                  </div>
                  <div
                    id="settings-prompt-panel"
                    className="settings-panel"
                    role="tabpanel"
                    aria-labelledby="settings-prompt-tab"
                    hidden={settingsTab !== "prompt"}
                    tabIndex={0}
                  >
                    <PromptSettings />
                  </div>
                  <div
                    id="settings-skills-panel"
                    className="settings-panel"
                    role="tabpanel"
                    aria-labelledby="settings-skills-tab"
                    hidden={settingsTab !== "skills"}
                    tabIndex={0}
                  >
                    <SkillSettings skillId={lastSkillId.current} />
                  </div>
                  <div
                    id="settings-harnesses-panel"
                    className="settings-panel"
                    role="tabpanel"
                    aria-labelledby="settings-harnesses-tab"
                    hidden={settingsTab !== "harnesses"}
                    tabIndex={0}
                  >
                    <RefreshIntervals
                      id="harness-usage-refresh"
                      title="Usage checks"
                      fields={["harness_usage_minutes"]}
                    >
                      Each check starts every enabled harness briefly to read
                      its usage command, such as <code>/usage</code>, and shows
                      the result in its Usage box below. Checks run while
                      someone is signed in.
                    </RefreshIntervals>
                    <HarnessSettings />
                  </div>
                  <div
                    id="settings-models-panel"
                    className="settings-panel"
                    role="tabpanel"
                    aria-labelledby="settings-models-tab"
                    hidden={settingsTab !== "models"}
                    tabIndex={0}
                  >
                    <ModelSettings />
                  </div>
                  <div
                    id="settings-pr-assessment-panel"
                    className="settings-panel"
                    role="tabpanel"
                    aria-labelledby="settings-pr-assessment-tab"
                    hidden={settingsTab !== "pr-assessment"}
                    tabIndex={0}
                  >
                    <PrAssessmentSettings
                      settings={d.agentSettings}
                      savedHarness={d.reviewCheck?.harness ?? null}
                    />
                  </div>
                  <div
                    id="settings-terminal-panel"
                    className="settings-panel"
                    role="tabpanel"
                    aria-labelledby="settings-terminal-tab"
                    hidden={settingsTab !== "terminal"}
                    tabIndex={0}
                  >
                    <TerminalSettings />
                  </div>
                  <div
                    id="settings-tmux-panel"
                    className="settings-panel"
                    role="tabpanel"
                    aria-labelledby="settings-tmux-tab"
                    hidden={settingsTab !== "tmux"}
                    tabIndex={0}
                  >
                    <TmuxSettings />
                  </div>
                  <div
                    id="settings-session-panel"
                    className="settings-panel"
                    role="tabpanel"
                    aria-labelledby="settings-session-tab"
                    hidden={settingsTab !== "session"}
                    tabIndex={0}
                  >
                    <SessionSettings
                      admin={!!d?.session.admin}
                      choice={d?.session.idle_timeout_minutes ?? null}
                      onSaved={() => void query.refetch()}
                    />
                  </div>
                  <div
                    id="settings-general-panel"
                    className="settings-panel"
                    role="tabpanel"
                    aria-labelledby="settings-general-tab"
                    hidden={settingsTab !== "general"}
                    tabIndex={0}
                  >
                    <GeneralSettings />
                  </div>
                  <div
                    id="settings-agent-access-panel"
                    className="settings-panel"
                    role="tabpanel"
                    aria-labelledby="settings-agent-access-tab"
                    hidden={settingsTab !== "agent-access"}
                    tabIndex={0}
                  >
                    <AgentAccessSettings />
                  </div>
                  <div
                    id="settings-inbox-panel"
                    className="settings-panel"
                    role="tabpanel"
                    aria-labelledby="settings-inbox-tab"
                    hidden={settingsTab !== "inbox"}
                    tabIndex={0}
                  >
                    <InboxSettings />
                  </div>
                  {(
                    [
                      ["tickets", "linear"],
                      ["git", "github"],
                    ] as const
                  ).map(([tab, name]) => (
                    <div
                      key={tab}
                      id={`settings-${tab}-panel`}
                      className="settings-panel"
                      role="tabpanel"
                      aria-labelledby={`settings-${tab}-tab`}
                      hidden={settingsTab !== tab}
                      tabIndex={0}
                    >
                      <div className="settings-grid">
                        {name === "linear" && (
                          <RefreshIntervals
                            id="ticket-refresh"
                            title="Refresh"
                            fields={["ticket_minutes"]}
                          >
                            Applies to every enabled ticket system. Each tracked
                            ticket refreshes its title, description, status,
                            assignee and cycle where available. Completed and
                            canceled tickets refresh once a day until you
                            archive them. Refreshes run in the background while
                            someone is signed in and use a new interval within a
                            minute.
                          </RefreshIntervals>
                        )}
                        {(() => {
                          const integration =
                            name === "linear"
                              ? {
                                  status: d.session.linear.status,
                                  error: d.session.linear.error,
                                  syncedAt: d.session.linear.synced_at,
                                  workspace: d.ticketSystems.find(
                                    (s) => s.provider === "linear",
                                  )?.scope,
                                }
                              : d.integrations.find((i) => i.name === name);
                          return (
                            <section
                              className="panel integration-card"
                              key={name}
                            >
                              <div className="section-heading">
                                <h2>
                                  {name === "linear" ? "Linear" : "Connection"}
                                </h2>
                                <Badge
                                  tone={
                                    integration?.status === "connected"
                                      ? "green"
                                      : "neutral"
                                  }
                                >
                                  {integration?.status || "Not connected"}
                                </Badge>
                              </div>
                              {name === "linear" && (
                                <p>
                                  Search Linear on demand and choose tickets to
                                  track.
                                </p>
                              )}
                              {name === "linear" && (
                                <p className="muted">
                                  Choose a personal API key or OAuth. Active
                                  method:{" "}
                                  {d.session.linear.auth_type === "api_key"
                                    ? "Personal API key"
                                    : d.session.linear.auth_type === "oauth"
                                      ? "OAuth"
                                      : "None"}
                                  .
                                </p>
                              )}
                              {name === "linear" && (
                                <p className="muted" id="linear-workspace">
                                  Workspace for ticket links:{" "}
                                  {integration?.workspace
                                    ? `linear.app/${integration.workspace}`
                                    : "not set"}
                                </p>
                              )}
                              {integration?.error && (
                                <p className="error">{integration.error}</p>
                              )}
                              <div className="actions">
                                {name === "linear" ? (
                                  <>
                                    <button
                                      id="linear-workspace-settings"
                                      className="secondary"
                                      onClick={() =>
                                        configureWorkspace(
                                          integration?.workspace,
                                        )
                                      }
                                    >
                                      Workspace
                                    </button>
                                    {d.ticketSystems
                                      .filter((s) => s.provider === "linear")
                                      .map((system) => (
                                        <React.Fragment key={system.id}>
                                          {systemControls(system)}
                                        </React.Fragment>
                                      ))}
                                    <button
                                      className="secondary"
                                      onClick={configureApiKey}
                                    >
                                      Use personal API key
                                    </button>
                                    {d.session.admin && (
                                      <button
                                        className="secondary"
                                        onClick={configure}
                                      >
                                        OAuth app settings
                                      </button>
                                    )}
                                    <form
                                      method="post"
                                      action="/integrations/linear/connect"
                                    >
                                      <input
                                        type="hidden"
                                        name="_csrf_token"
                                        value={
                                          document.querySelector<HTMLMetaElement>(
                                            'meta[name="csrf-token"]',
                                          )?.content || ""
                                        }
                                      />
                                      <button>Connect with OAuth ↗</button>
                                    </form>
                                  </>
                                ) : (
                                  <button
                                    aria-busy={busy}
                                    disabled={busy}
                                    onClick={() =>
                                      run(
                                        () =>
                                          unwrap(
                                            rpc.syncGithub({
                                              headers: headers(),
                                            }),
                                          ),
                                        "GitHub observations updated",
                                      )
                                    }
                                  >
                                    Check connection & sync
                                  </button>
                                )}
                              </div>
                              {name === "github" && (
                                <p className="footnote">
                                  If needed, run <code>gh auth login</code> in
                                  your terminal.
                                </p>
                              )}
                            </section>
                          );
                        })()}
                        {name === "linear" &&
                          (["jira", "github"] as const).map((provider) => {
                            const jira = provider === "jira";
                            const systems = d.ticketSystems.filter(
                              (s) => s.provider === provider,
                            );
                            return (
                              <section
                                key={provider}
                                id={"settings-" + provider + "-tickets"}
                                className="panel integration-card"
                              >
                                <div className="section-heading">
                                  <h2>
                                    {jira ? "Jira Cloud" : "GitHub Issues"}
                                  </h2>
                                  <Badge tone="neutral">
                                    {systems.length}{" "}
                                    {jira
                                      ? systems.length === 1
                                        ? "site"
                                        : "sites"
                                      : systems.length === 1
                                        ? "repository"
                                        : "repositories"}
                                  </Badge>
                                </div>
                                <p>
                                  {jira
                                    ? "Connect your account for each Jira site you want to search. Tracked tickets are shared."
                                    : "Add repositories to search for issues. Each uses its configured gh account or the active gh login."}
                                </p>
                                {systems.map((system) => {
                                  const email =
                                    d.session.jira_accounts?.[system.id];
                                  return (
                                    <div
                                      key={system.id}
                                      className="ticket-system-row"
                                    >
                                      <span>
                                        <strong>{system.scope}</strong>
                                        {jira && (
                                          <small>
                                            {email || "Not connected"}
                                          </small>
                                        )}
                                      </span>
                                      {jira && (
                                        <button
                                          className="secondary small"
                                          onClick={() =>
                                            connectJira(
                                              system.scope ?? "",
                                              email,
                                            )
                                          }
                                        >
                                          {email ? "Update token" : "Connect"}
                                        </button>
                                      )}
                                      {jira && email && (
                                        <button
                                          className="quiet small"
                                          onClick={() =>
                                            setDialog({
                                              title:
                                                "Disconnect " +
                                                system.scope +
                                                "?",
                                              description:
                                                "Remove your saved token for this site. Other accounts and tracked tickets will be kept.",
                                              submit: "Disconnect",
                                              danger: true,
                                              onSubmit: () =>
                                                unwrap(
                                                  rpc.disconnectJira({
                                                    headers: headers(),
                                                    input: {
                                                      ticketSystemId: system.id,
                                                    },
                                                  }),
                                                ),
                                            })
                                          }
                                        >
                                          Disconnect
                                        </button>
                                      )}
                                      {systemControls(system)}
                                    </div>
                                  );
                                })}
                                {(jira || d.session.admin) && (
                                  <div className="actions">
                                    <button
                                      id={"add-" + provider + "-tickets"}
                                      onClick={
                                        jira
                                          ? () => connectJira()
                                          : addIssuesRepository
                                      }
                                    >
                                      {jira
                                        ? "Connect Jira site"
                                        : "+ Add repository"}
                                    </button>
                                  </div>
                                )}
                              </section>
                            );
                          })}
                        {name === "github" && (
                          <RefreshIntervals
                            id="github-refresh"
                            title="Refresh"
                            fields={["github_minutes"]}
                            status={
                              <small id="github-last-sync" className="muted">
                                Last sync:{" "}
                                {date(
                                  d.integrations.find(
                                    (i) => i.name === "github",
                                  )?.syncedAt,
                                )}
                              </small>
                            }
                          >
                            Pull request, review and merge checks run in the
                            background while someone is signed in and use a new
                            interval within a minute.
                          </RefreshIntervals>
                        )}
                        {name === "github" && (
                          <RepositoryIdentities repositories={d.repositories} />
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </main>
      {descriptionTicket && (
        <React.Suspense fallback={null}>
          <TicketDescription
            ticket={descriptionTicket}
            busy={busy}
            refresh={() =>
              void run(
                () =>
                  unwrap(
                    rpc.refreshTicket({
                      headers: headers(),
                      input: { ticketId: descriptionTicket.id },
                    }),
                  ),
                "Ticket refreshed",
              )
            }
            close={() => setDescriptionTicketId(null)}
          />
        </React.Suspense>
      )}
      {(workspaceTicket || creatingCheckout || addingCheckout || cloneTarget) &&
        d && (
          <TicketWorkspace
            ticket={workspaceTicket || undefined}
            mode={cloneTarget ? "checkout" : addingCheckout ? "add" : "create"}
            initialPath={cloneTarget?.path}
            dashboard={d}
            // Opened to find repositories, so scanning starts ticked.
            onAddDirectory={() => setScanRootPicker({ scan: true })}
            close={() => {
              setWorkspaceTicket(null);
              setCreatingCheckout(false);
              setAddingCheckout(false);
              setCloneTarget(null);
            }}
            done={(checkoutId) => {
              refresh();
              if (checkoutId) setReservedCheckoutId(checkoutId);
            }}
          />
        )}
      {scanRootPicker && (
        <ScanRootPicker
          initialScan={scanRootPicker.scan}
          close={() => setScanRootPicker(null)}
          done={refresh}
        />
      )}
      {reserveCheckout && (
        <ReserveExisting
          checkout={reserveCheckout}
          close={() => setReserveCheckout(null)}
          done={(checkoutId) => {
            clearUnreservedFilter();
            refresh();
            if (checkoutId) setReservedCheckoutId(checkoutId);
          }}
        />
      )}
      {reservedCheckoutId && (
        <ShowReservedDialog
          path={d?.checkouts.find((c) => c.id === reservedCheckoutId)?.path}
          onShow={() => {
            closeSessionPanels();
            go({ view: "work", checkoutId: reservedCheckoutId });
          }}
          onClose={() => setReservedCheckoutId(null)}
        />
      )}
      {addTicketsItem && (
        <ReserveExisting
          workItem={addTicketsItem}
          close={() => setAddTicketsItem(null)}
          done={refresh}
        />
      )}
      {primaryTicketItem && (
        <ReserveExisting
          workItem={primaryTicketItem.item}
          branch={primaryTicketItem.branch}
          currentTicket={
            d?.tickets.find((t) => t.id === primaryTicketItem.item.ticketId)
              ?.identifier
          }
          primary
          close={() => setPrimaryTicketItem(null)}
          done={refresh}
        />
      )}
      {dialog && (
        <Modal config={dialog} close={() => setDialog(null)} done={refresh} />
      )}
      <ReminderAlerts />
      <CommentViewer />
    </div>,
  );
}
const client = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 30_000,
      refetchOnWindowFocus: true,
      refetchIntervalInBackground: false,
    },
  },
});
window.addEventListener(DASHBOARD_ACTOR_CHANGED, () => client.clear());
startIdleLogout();
redirectLegacyLocation();

createRoot(document.getElementById("app")!).render(
  <React.StrictMode>
    <QueryClientProvider client={client}>
      <App />
    </QueryClientProvider>
  </React.StrictMode>,
);

function WorkspaceLayoutIcon({ layout }: { layout: "table" | "cards" }) {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {layout === "table" ? (
        <>
          <rect x="3" y="4" width="18" height="16" rx="2" />
          <path d="M3 9.5h18M3 14.5h18M9 9.5V20" />
        </>
      ) : (
        <>
          <rect x="3" y="3" width="7.5" height="7.5" rx="1.5" />
          <rect x="13.5" y="3" width="7.5" height="7.5" rx="1.5" />
          <rect x="3" y="13.5" width="7.5" height="7.5" rx="1.5" />
          <rect x="13.5" y="13.5" width="7.5" height="7.5" rx="1.5" />
        </>
      )}
    </svg>
  );
}
