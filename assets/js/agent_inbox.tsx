import React, { useEffect, useRef, useState } from "react";
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import { headers, rpc, unwrap } from "./api";
import {
  TABLE_PAGE_SIZE,
  useInfiniteTable,
  type TablePage,
  type TableWindow,
} from "./infinite_table";
import {
  TableEdge,
  TableLoadState,
  TableRange,
  TableWindowScroll,
} from "./table_window";
import type { Run } from "./agent_actions";
import { ElapsedTime } from "./elapsed_time";
import { navigate } from "./routes";
import { SessionHeaderLinks, useOpenSession } from "./terminal_history_menu";
import type { TerminalVisit } from "./terminal_history";
import { agentSessionName } from "./workspace_session_switcher";
import { harnessLabel, useHarnesses, type Harness } from "./harnesses";
import { HarnessChip } from "./harness_chip";
import { useSessionSnapshot } from "./workspace_sessions";
import {
  agentAction,
  ResumeCheckoutConversation,
  unavailable,
  type Conversation,
} from "./resume_conversation";
import { useTopBarPopup, useTopBarPopupOpened } from "./top_bar_popups";
import { SHOW_CHECKOUT_ROW } from "./checkout_path";
import { useTerminalPreview } from "./terminal_preview";
import { shownSession } from "./session_panel";
import { newlyArrived } from "./workflow_motion";

type TerminalPreviewControl = ReturnType<typeof useTerminalPreview>;

// One thing an agent is waiting on: an approval, a question asked mid-turn, or a
// finished turn awaiting the next prompt. The inbox, not a toast, is the record: an item stays until the
// operator closes it or the agent moves on, and closing it never reaches the
// terminal.
export type InboxItem = {
  id: string;
  eventId: string;
  provider: string;
  // The launch's harness key, which the chip shows.
  harness: string;
  kind: string;
  toolLabel: string | null;
  // The last lines of the agent's terminal when the event was saved.
  context: string | null;
  occurredAt: string;
  receivedAt: string;
  seenAt: string | null;
  closedAt: string | null;
  closeReason: string | null;
  sessionId: string | null;
};
type Health = {
  enabled: boolean;
  degraded: boolean;
  backlog: number;
  quarantined: number;
  message: string | null;
};

const FIELDS = [
  "id",
  "eventId",
  "provider",
  "harness",
  "kind",
  "toolLabel",
  "context",
  "occurredAt",
  "receivedAt",
  "seenAt",
  "closedAt",
  "closeReason",
  "sessionId",
] as const;
const attentionKey = ["agent-inbox", "attention"] as const;
const attentionWindowKey = ["agent-inbox", "attention-window"] as const;
const historyKey = ["agent-inbox", "history"] as const;
const healthKey = ["agent-inbox", "health"] as const;
const conversationsKey = ["agent-inbox", "conversations"] as const;
// The drainer runs every half second, so new items show within two seconds.
const LIVE_POLL_MS = 1_500;
const TOAST_MS = 20_000;

const NOTICES: Record<string, string> = {
  approval_requested: "is asking for approval",
  question_asked: "is asking you a question",
};
const TITLES: Record<string, string> = {
  approval_requested: "Tool approval requested",
  question_asked: "Question for you",
};

// "Antigravity is asking you a question", from the item's harness label.
const itemNotice = (item: InboxItem, harnesses: Harness[] | undefined) =>
  `${harnessLabel(harnesses, item.harness)} ${
    NOTICES[item.kind] ?? "is waiting for your input"
  }`;

// Browser notifications reach the operator when this tab is not in front. They
// need the operator's permission; the in-page toasts show either way.
type Permission = NotificationPermission | "unsupported";
const notificationsSupported = () =>
  typeof Notification !== "undefined" && window.isSecureContext;
const currentPermission = (): Permission =>
  notificationsSupported() ? Notification.permission : "unsupported";

function useNotificationPermission() {
  const [permission, setPermission] = useState(currentPermission);
  useEffect(() => {
    // Picks up a change made in the browser's site settings.
    const sync = () => setPermission(currentPermission());
    window.addEventListener("focus", sync);
    document.addEventListener("visibilitychange", sync);
    return () => {
      window.removeEventListener("focus", sync);
      document.removeEventListener("visibilitychange", sync);
    };
  }, []);
  const request = async () => {
    if (!notificationsSupported()) return;
    setPermission(await Notification.requestPermission());
  };
  return { permission, request };
}

// The system notification for each item, by item ID, so it can be closed once
// the item leaves the inbox.
const browserNotices = new Map<string, Notification>();

function showBrowserNotice(
  item: InboxItem,
  title: string,
  body: string,
  onClick: () => void,
) {
  if (currentPermission() !== "granted") return;
  // The page is in front, so its own toast is enough.
  if (!document.hidden && document.hasFocus()) return;
  try {
    const notice = new Notification(
      item.toolLabel ? `${title} · ${item.toolLabel}` : title,
      { body, tag: `agent-inbox-${item.id}` },
    );
    notice.onclick = () => {
      window.focus();
      onClick();
      notice.close();
    };
    notice.onclose = () => browserNotices.delete(item.id);
    browserNotices.set(item.id, notice);
  } catch {
    /* Some browsers allow notifications only from a service worker. */
  }
}

function closeBrowserNotices(keep: Set<string>) {
  for (const [id, notice] of browserNotices)
    if (!keep.has(id)) {
      notice.close();
      browserNotices.delete(id);
    }
}

function NotificationOptIn({
  id,
  permission,
  request,
}: {
  id: string;
  permission: Permission;
  request: () => Promise<void>;
}) {
  if (permission === "unsupported" || permission === "granted") return null;
  if (permission === "denied")
    return (
      <p id={id} className="agent-inbox-notify">
        Browser notifications are blocked. Allow them in this site's browser
        settings to get alerts while you're in another tab or app.
      </p>
    );
  return (
    <p id={id} className="agent-inbox-notify">
      <button
        id={`${id}-enable`}
        type="button"
        className="secondary small"
        onClick={() => void request()}
      >
        Turn on browser notifications
      </button>
      <span>Get alerts while you're in another tab or app.</span>
    </p>
  );
}

function useHealth() {
  return useQuery({
    queryKey: healthKey,
    queryFn: async () =>
      (await unwrap(
        rpc.agentNotificationHealth({ headers: headers() }),
      )) as Health,
    refetchInterval: 5_000,
    staleTime: 0,
  });
}

// Open items stay readable after the feature is turned off; only live polling stops.
function useInbox(live: boolean, enabled = true) {
  const interval = live ? LIVE_POLL_MS : 60_000;
  return useQuery({
    queryKey: attentionKey,
    queryFn: () =>
      unwrap(
        rpc.listAgentNotificationsNeedingAttention({
          headers: headers(),
          fields: [...FIELDS],
        }),
      ) as Promise<InboxItem[]>,
    enabled,
    refetchInterval: enabled ? interval : false,
    staleTime: 0,
  });
}

// Terminal tabs subscribe to the top bar's existing inbox cache; they do not poll.
export function useInboxAttentionSnapshot() {
  return useInbox(false, false);
}

const unseenCount = (items: InboxItem[]) =>
  items.filter((item) => !item.seenAt).length;

function replaceItem(cache: QueryClient, item: InboxItem) {
  cache.setQueryData<InboxItem[]>(attentionKey, (items) =>
    items?.map((old) => (old.id === item.id ? item : old)),
  );
}

function useInboxActions() {
  const cache = useQueryClient();
  const refresh = () => cache.invalidateQueries({ queryKey: ["agent-inbox"] });
  const seen = useMutation({
    mutationFn: (id: string) =>
      unwrap(
        rpc.markAgentNotificationSeen({
          headers: headers(),
          identity: id,
          fields: [...FIELDS],
        }),
      ) as Promise<InboxItem>,
    onSuccess: (item) => replaceItem(cache, item),
    onSettled: refresh,
  });
  const unread = useMutation({
    mutationFn: (id: string) =>
      unwrap(
        rpc.markAgentNotificationUnread({
          headers: headers(),
          identity: id,
          fields: [...FIELDS],
        }),
      ) as Promise<InboxItem>,
    onSuccess: (item) => replaceItem(cache, item),
    onSettled: refresh,
  });
  const close = useMutation({
    mutationFn: (id: string) =>
      unwrap(
        rpc.closeAgentNotification({
          headers: headers(),
          identity: id,
          fields: [...FIELDS],
        }),
      ) as Promise<InboxItem>,
    onSettled: refresh,
  });
  // Moves an item the operator watched arrive straight to History. Taken out of
  // the cached list first, so the badge never counts it.
  const closeSeenInTerminal = useMutation({
    mutationFn: (id: string) =>
      unwrap(
        rpc.closeAgentNotificationSeenInTerminal({
          headers: headers(),
          identity: id,
          fields: [...FIELDS],
        }),
      ) as Promise<InboxItem>,
    onMutate: (id) =>
      cache.setQueryData<InboxItem[]>(attentionKey, (items) =>
        items?.filter((item) => item.id !== id),
      ),
    onSettled: refresh,
  });
  // Dismisses every read item in Needs attention at once; unread ones stay.
  const dismissRead = useMutation({
    mutationFn: () =>
      unwrap(
        rpc.dismissReadAgentNotifications({ headers: headers() }),
      ) as Promise<number>,
    onSettled: refresh,
  });
  return { seen, unread, close, closeSeenInTerminal, dismissRead };
}

// The item's own agent terminal is on screen in a visible tab that has the
// keyboard, so the operator is already looking at what it asks.
const watchingItsTerminal = (item: InboxItem) =>
  !!item.sessionId &&
  !document.hidden &&
  document.hasFocus() &&
  shownSession() === `agent:${item.sessionId}`;

// Items no longer waiting on the operator, most recent first, whose
// terminal's name contains `search`.
async function loadHistoryPage(
  search: string,
  offset: number,
  signal: AbortSignal,
): Promise<TablePage<InboxItem>> {
  const page = (await unwrap(
    rpc.listAgentNotificationHistory({
      headers: headers(),
      fetchOptions: { signal },
      input: { search },
      fields: [...FIELDS],
      page: { limit: TABLE_PAGE_SIZE, offset, count: true },
    }),
  )) as { results: InboxItem[]; count: number; hasMore: boolean };
  return {
    results: page.results,
    offset,
    limit: TABLE_PAGE_SIZE,
    hasMore: page.hasMore,
    count: page.count,
  };
}

// The badge, toasts and terminal tabs need every open item, and a session
// keeps only its newest, so Needs attention is one list. The window pages
// through it here.
function useAttentionWindow(attention: InboxItem[]) {
  const latest = useRef(attention);
  latest.current = attention;
  const table = useInfiniteTable<InboxItem, TablePage<InboxItem>>({
    key: attentionWindowKey,
    loadPage: async (offset) => {
      const items = byUnreadThenTime(latest.current);
      return {
        results: items.slice(offset, offset + TABLE_PAGE_SIZE),
        offset,
        limit: TABLE_PAGE_SIZE,
        hasMore: offset + TABLE_PAGE_SIZE < items.length,
        count: items.length,
      };
    },
  });
  const { refetch } = table;
  useEffect(() => {
    void refetch({ cancelRefetch: false });
  }, [attention, refetch]);
  return table;
}

// An ended session's conversation as its newest launch, with the checkout it
// ran in.
type ItemConversation = Conversation & {
  for_session_id: string;
  checkout_id: string;
};
type ConversationLookup = {
  find: (item: InboxItem) => ItemConversation | undefined;
  pending: boolean;
};

// The conversations behind the items whose own terminal has ended, so each can
// open its newest launch or resume.
function useConversations(items: InboxItem[]): ConversationLookup {
  const runs = useSessionSnapshot().data?.runs;
  const ids = runs
    ? [
        ...new Set(
          items
            .map((item) => item.sessionId)
            .filter(
              (id): id is string =>
                !!id &&
                runs.find((run) => run.session_id === id)?.closed !== false,
            ),
        ),
      ].sort()
    : [];
  const query = useQuery({
    queryKey: [...conversationsKey, ids],
    queryFn: () =>
      agentAction<{ rows: ItemConversation[] }>("session_conversations", {
        session_ids: ids,
      }),
    enabled: ids.length > 0,
    placeholderData: keepPreviousData,
  });
  return {
    find: (item) =>
      query.data?.rows.find((row) => row.for_session_id === item.sessionId),
    pending: !runs || (ids.length > 0 && query.isPending),
  };
}

// The agent session an item came from, its checkout, ticket, branch and PR,
// and whether its terminal can still open or be previewed. An ended session
// whose conversation runs in a newer launch stands for that launch.
function useItemSession() {
  const harnesses = useHarnesses().data;
  const snapshot = useSessionSnapshot();
  const openSession = useOpenSession();
  return (item: InboxItem, conversation?: ItemConversation) => {
    const sessionId =
      conversation?.conversation_action === "open"
        ? conversation.session_id
        : item.sessionId;
    const run: Run | undefined = snapshot.data?.runs.find(
      (r) => r.session_id === sessionId,
    );
    const checkout = run && openSession?.checkout(run.checkout_id);
    const visit = (): TerminalVisit | undefined =>
      run && checkout
        ? {
            sessionId: run.session_id,
            kind: "agent",
            checkoutId: checkout.id,
            checkoutName:
              checkout.title ||
              checkout.path.split("/").filter(Boolean).at(-1) ||
              checkout.path,
            path: checkout.path,
            name: run.name || agentSessionName(run, harnesses),
            ticket: run.ticket || undefined,
            visitedAt: Date.now(),
          }
        : undefined;
    const entry = visit();
    const open =
      run && !run.closed && entry && openSession
        ? () => openSession.open(visit()!)
        : undefined;
    return {
      name: run ? run.name || agentSessionName(run, harnesses) : null,
      ticket: run?.ticket ?? null,
      links: entry && (
        <SessionHeaderLinks
          entry={entry}
          dashboard={openSession?.dashboard}
          refreshable={false}
        />
      ),
      loading: snapshot.isPending,
      open,
      previewId: open && run ? run.session_id : undefined,
    };
  };
}

function InboxIcon({ size = 18 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M22 12h-6l-2 3h-4l-2-3H2" />
      <path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z" />
    </svg>
  );
}

// The top bar's agent inbox: a count of items waiting on the operator, the inbox
// window, and one toast per newly arrived item.
export function AgentInbox() {
  const health = useHealth();
  const enabled = health.data?.enabled ?? false;
  const attention = useInbox(enabled);
  const [open, setOpen] = useState(false);
  const observed = useRef<Set<string> | undefined>(undefined);
  const [nudge, setNudge] = useState(0);
  useEffect(() => {
    const { known, arrived } = newlyArrived(observed.current, attention.data);
    observed.current = known;
    if (
      enabled &&
      arrived.some((item) => !item.seenAt && !watchingItsTerminal(item))
    ) {
      setNudge((count) => count + 1);
    }
  }, [attention.data, enabled]);
  useTopBarPopup(
    "agent-inbox",
    open,
    () => setOpen(false),
    "#agent-inbox-dialog, #open-agent-inbox, .terminal-preview",
  );
  // Following an item's checkout link leaves the inbox for that row.
  useEffect(() => {
    const close = () => setOpen(false);
    window.addEventListener(SHOW_CHECKOUT_ROW, close);
    return () => window.removeEventListener(SHOW_CHECKOUT_ROW, close);
  }, []);
  const waiting = attention.data ?? [];
  if (!enabled && waiting.length === 0) return null;
  // Read items stay listed until the agent moves on, but the badge counts unread.
  const unseen = unseenCount(waiting);
  const degraded = !!health.data?.degraded;
  const hint =
    `Inbox: ${unseen} need${unseen === 1 ? "s" : ""} attention` +
    (degraded ? `. ${health.data?.message ?? "Ingestion is degraded."}` : "");
  return (
    <>
      <button
        id="open-agent-inbox"
        type="button"
        className="agent-inbox-button"
        aria-label={hint}
        aria-expanded={open}
        aria-controls={open ? "agent-inbox-dialog" : undefined}
        title="Inbox"
        onClick={() => setOpen((wasOpen) => !wasOpen)}
      >
        <span
          key={nudge}
          className={nudge ? "minions-inbox-pop" : undefined}
          aria-hidden="true"
        >
          <InboxIcon />
        </span>
        {unseen > 0 && (
          <span
            id="agent-inbox-count"
            className="agent-inbox-count"
            aria-hidden="true"
          >
            {unseen}
          </span>
        )}
        {degraded && (
          <span className="agent-inbox-degraded" aria-hidden="true" />
        )}
      </button>
      {open && (
        <InboxDialog
          attention={waiting}
          loading={attention.isPending}
          loadError={attention.error?.message}
          health={health.data}
          close={() => setOpen(false)}
        />
      )}
      {/* The open inbox shows every item, so its notices step aside. */}
      {enabled && attention.data && !open && (
        <InboxToasts items={attention.data} openInbox={() => setOpen(true)} />
      )}
    </>
  );
}

function HealthNote({ health }: { health?: Health }) {
  if (!health) return null;
  if (!health.enabled)
    return (
      <p id="agent-inbox-health" className="agent-inbox-health muted">
        Agent notifications are off. Open items stay here.
      </p>
    );
  return (
    <p
      id="agent-inbox-health"
      className={`agent-inbox-health ${health.degraded ? "agent-inbox-health-degraded" : ""}`}
      role={health.degraded ? "status" : undefined}
    >
      <span className="agent-inbox-health-dot" aria-hidden="true" />
      {health.degraded
        ? health.message || "Ingestion is degraded."
        : "Receiving harness events"}
      {health.backlog > 0 && ` · ${health.backlog} waiting`}
      {health.quarantined > 0 && ` · ${health.quarantined} rejected`}
    </p>
  );
}

function InboxDialog({
  attention,
  loading,
  loadError,
  health,
  close,
}: {
  attention: InboxItem[];
  loading: boolean;
  loadError?: string;
  health?: Health;
  close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  // The inbox sits at the window's right edge, so previews open to its left.
  const preview = useTerminalPreview(dialog, "left");
  const attentionTable = useAttentionWindow(attention);
  const conversations = useConversations(attentionTable.rows);
  // The ended conversation whose run settings are being chosen.
  const [resuming, setResuming] = useState<ItemConversation>();
  const [confirmingDismissRead, setConfirmingDismissRead] = useState(false);
  const [showingHelp, setShowingHelp] = useState(false);
  const read = attention.filter((item) => item.seenAt);
  const readCount = read.length;
  const readApprovalCount = read.filter(
    (item) => item.kind === "approval_requested",
  ).length;
  const notify = useNotificationPermission();
  useEffect(() => {
    const current = dialog.current;
    if (!current?.open) current?.show();
    return () => current?.close();
  }, []);
  return (
    <dialog
      ref={dialog}
      id="agent-inbox-dialog"
      className="agent-inbox-dialog"
      aria-labelledby="agent-inbox-title"
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
    >
      <div className="dialog-heading agent-inbox-heading">
        <h2 id="agent-inbox-title">
          Inbox{" "}
          <button
            id="agent-inbox-help"
            type="button"
            className="table-icon-button table-icon-button-small help-tip"
            aria-label="About the inbox"
            aria-haspopup="dialog"
            data-tooltip="About the inbox"
            onClick={() => setShowingHelp(true)}
          >
            <span
              className="hero-question-mark-circle size-3.5"
              aria-hidden="true"
            />
          </button>
        </h2>
        <button
          id="close-agent-inbox"
          type="button"
          className="close-x"
          aria-label="Close inbox"
          title="Close inbox"
          onClick={close}
        >
          ×
        </button>
      </div>
      {resuming && (
        <ResumeItem
          conversation={resuming}
          cancel={() => setResuming(undefined)}
          done={close}
        />
      )}
      {/* Hidden, not unmounted, so History keeps its page while settings show. */}
      <div className="agent-inbox-body" hidden={!!resuming}>
        <HealthNote health={health} />
        {health?.enabled && (
          <NotificationOptIn id="agent-inbox-notify" {...notify} />
        )}
        {loadError && (
          <p role="alert" className="error">
            {loadError}
          </p>
        )}
        <section
          className="agent-inbox-section agent-inbox-attention"
          aria-labelledby="agent-inbox-attention-title"
        >
          <h3 id="agent-inbox-attention-title">
            Needs attention
            <span className="agent-inbox-section-count">
              {unseenCount(attention)}
            </span>
            {readCount > 0 && (
              <button
                id="agent-inbox-dismiss-read"
                type="button"
                className="secondary small agent-inbox-dismiss-read"
                data-tooltip="Dismiss every read item"
                onClick={() => setConfirmingDismissRead(true)}
              >
                Dismiss all read
              </button>
            )}
          </h3>
          <InboxWindow
            id="agent-inbox-attention"
            table={attentionTable}
            empty={loading ? undefined : "No agent is waiting on you."}
          >
            {attentionTable.rows.map((item) => (
              <InboxRow
                key={item.id}
                item={item}
                onOpen={close}
                preview={preview}
                conversations={conversations}
                onResume={setResuming}
              />
            ))}
          </InboxWindow>
        </section>
        <HistorySection
          onOpen={close}
          preview={preview}
          onResume={setResuming}
          attention={attention}
        />
        {health?.enabled && notify.permission === "granted" && (
          <p id="agent-inbox-notify-on" className="agent-inbox-footnote">
            Browser notifications are on when minions isn't in front.
          </p>
        )}
      </div>
      {preview.element}
      {showingHelp && (
        <InboxHelpDialog
          onClose={() => setShowingHelp(false)}
          onGuide={() => {
            setShowingHelp(false);
            close();
            navigate(GUIDE_ALERTS_PATH);
          }}
        />
      )}
      {confirmingDismissRead && (
        <DismissReadDialog
          count={readCount}
          approvalCount={readApprovalCount}
          onClose={() => setConfirmingDismissRead(false)}
        />
      )}
    </dialog>
  );
}

const GUIDE_ALERTS_PATH = "/guide/where-alerts-are-set-up";

// How the inbox behaves, and where each harness's alerts are set up.
function InboxHelpDialog({
  onClose,
  onGuide,
}: {
  onClose: () => void;
  onGuide: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      id="agent-inbox-help-dialog"
      className="agent-inbox-help-dialog"
      aria-labelledby="agent-inbox-help-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <h2 id="agent-inbox-help-title">About the inbox</h2>
      <p>
        Opening an item marks it read; it stays in Needs attention until you
        dismiss it or the agent moves on. Each session keeps only its newest
        item. Resume reopens a conversation whose terminal has ended.
      </p>
      <h3>Where alerts are set up</h3>
      <p>
        Each harness reports to the inbox through hooks. There's nothing to set
        up in the inbox itself.
      </p>
      <ul>
        <li>
          <strong>Claude Code and Codex:</strong> minions adds the hooks to each
          session it starts, so there's nothing to configure. Codex runs only
          hooks you've approved: the first time, type <code>/hooks</code> in the
          session and trust the three <code>minions-agent-hook</code> entries.
          If Codex alerts stop, check <code>/hooks</code> first. Sessions
          started before alerts worked need a restart.
        </li>
        <li>
          <strong>Antigravity:</strong> it reads hooks only from its own
          configuration, so choose <strong>Connect to the inbox</strong> on its
          row in Settings → Harnesses. That adds a <code>minions-inbox</code>{" "}
          entry to <code>~/.gemini/config/hooks.json</code>. If that file was
          edited and alerts stopped, disconnect and connect again.
        </li>
        <li>
          <strong>Every harness:</strong> alerts are on unless{" "}
          <code>MINIONS_AGENT_NOTIFICATIONS</code> is exactly <code>false</code>
          . The line under the Inbox title shows whether events are arriving.
        </li>
      </ul>
      <div className="dialog-footer">
        <button
          id="agent-inbox-help-guide"
          type="button"
          className="secondary agent-inbox-help-guide"
          onClick={onGuide}
        >
          Open the user guide
        </button>
        <button id="agent-inbox-help-close" type="button" onClick={onClose}>
          Close
        </button>
      </div>
    </dialog>
  );
}

// Confirms dismissing every read item in Needs attention.
// Dismissed items move to History and can't be brought back. Dismissing an
// approval request doesn't answer it, so the dialog says its agent stays paused.
function DismissReadDialog({
  count,
  approvalCount,
  onClose,
}: {
  count: number;
  approvalCount: number;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const { dismissRead } = useInboxActions();
  const [error, setError] = useState("");
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  const confirm = () => {
    setError("");
    dismissRead.mutate(undefined, {
      onSuccess: onClose,
      onError: (e) => setError(e.message || "Could not dismiss read items"),
    });
  };
  const items = `${count} read item${count === 1 ? "" : "s"}`;
  return (
    <dialog
      ref={ref}
      id="agent-inbox-dismiss-read-dialog"
      aria-labelledby="agent-inbox-dismiss-read-title"
      aria-describedby={
        approvalCount > 0
          ? "agent-inbox-dismiss-read-description agent-inbox-dismiss-read-approvals"
          : "agent-inbox-dismiss-read-description"
      }
      onCancel={(event) => {
        event.preventDefault();
        if (!dismissRead.isPending) onClose();
      }}
    >
      <h2 id="agent-inbox-dismiss-read-title">Dismiss all read items?</h2>
      <p id="agent-inbox-dismiss-read-description">
        {items} will move to History. Unread items stay in Needs attention.
      </p>
      {approvalCount > 0 && (
        <p id="agent-inbox-dismiss-read-approvals">
          {approvalCount === count
            ? approvalCount === 1
              ? "It's an approval request. Its agent stays paused"
              : "They're all approval requests. Their agents stay paused"
            : approvalCount === 1
              ? "1 of these is an approval request. Its agent stays paused"
              : `${approvalCount} of these are approval requests. Their agents stay paused`}{" "}
          until you answer in the terminal.
        </p>
      )}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <div className="dialog-footer">
        <button
          id="agent-inbox-dismiss-read-cancel"
          type="button"
          className="secondary"
          disabled={dismissRead.isPending}
          onClick={onClose}
        >
          Cancel
        </button>
        <button
          id="agent-inbox-dismiss-read-confirm"
          type="button"
          className="danger"
          aria-busy={dismissRead.isPending}
          disabled={dismissRead.isPending}
          onClick={confirm}
        >
          {dismissRead.isPending ? "Dismissing…" : `Dismiss ${items}`}
        </button>
      </div>
    </dialog>
  );
}

// The run settings for resuming an ended conversation. Resuming opens its new
// terminal and closes the inbox.
function ResumeItem({
  conversation,
  cancel,
  done,
}: {
  conversation: ItemConversation;
  cancel: () => void;
  done: () => void;
}) {
  return (
    <section className="agent-inbox-section agent-inbox-resume">
      <ResumeCheckoutConversation
        id="agent-inbox"
        conversation={conversation}
        cancel={cancel}
        done={done}
      />
    </section>
  );
}

// A section's cards in their own scroll window, which loads the next or
// previous page as either end comes into view.
function InboxWindow({
  id,
  table,
  empty,
  stickyHeader,
  children,
}: {
  id: string;
  table: TableWindow;
  empty?: string;
  // Scroll with the dialog under this sticky heading rather than in a window
  // of its own.
  stickyHeader?: string;
  children: React.ReactNode;
}) {
  const rows = table.start > 0;
  return (
    <>
      <TableWindowScroll
        table={table}
        localScroll={!stickyHeader}
        scrollParent={stickyHeader && "#agent-inbox-dialog"}
        stickyHeader={stickyHeader}
        className={`${stickyHeader ? "agent-inbox-flow" : "agent-inbox-window"} table-window`}
      >
        {rows && <TableEdge table={table} direction="previous" />}
        <ul id={id} className="agent-inbox-list">
          {children}
          {!rows && empty && table.data && (
            <li className="agent-inbox-empty muted">{empty}</li>
          )}
        </ul>
        {rows && <TableEdge table={table} direction="next" />}
      </TableWindowScroll>
      {rows && <TableRange table={table} />}
    </>
  );
}

function HistorySection({
  onOpen,
  preview,
  onResume,
  attention,
}: {
  onOpen: () => void;
  preview: TerminalPreviewControl;
  onResume: (conversation: ItemConversation) => void;
  attention: InboxItem[];
}) {
  const [search, setSearch] = useState("");
  const term = useDebounced(search.trim(), SEARCH_DELAY_MS);
  const history = useInfiniteTable<InboxItem, TablePage<InboxItem>>({
    key: [...historyKey, term],
    loadPage: (offset, signal) => loadHistoryPage(term, offset, signal),
  });
  const conversations = useConversations(history.rows);
  // Items leave Needs attention for History.
  const { refetch } = history;
  useEffect(() => {
    void refetch({ cancelRefetch: false });
  }, [attention, refetch]);
  const sectionRef = useRef<HTMLElement>(null);
  const atTop = useHistoryAtTop(sectionRef);
  useHistoryScrollbarTop(sectionRef, history.rows);
  return (
    <section
      ref={sectionRef}
      className="agent-inbox-section agent-inbox-history"
      aria-labelledby="agent-inbox-history-title"
    >
      {/* Sticks at the dialog's top while its cards scroll under it. A click
          brings it there, and once it's there, back to Needs attention. */}
      <h3 id="agent-inbox-history-title" className="agent-inbox-sticky-title">
        <button
          id="agent-inbox-history-jump"
          type="button"
          className="agent-inbox-title-button"
          data-tooltip={
            atTop
              ? "Scroll back to Needs attention"
              : "Scroll History to the top"
          }
          aria-label={
            atTop
              ? "History, scroll back to Needs attention"
              : "History, scroll to the top"
          }
          onClick={(event) => {
            const behavior = matchMedia("(prefers-reduced-motion: reduce)")
              .matches
              ? "instant"
              : "smooth";
            if (atTop) {
              event.currentTarget
                .closest("dialog")
                ?.scrollTo({ top: 0, behavior });
            } else {
              event.currentTarget
                .closest("section")
                ?.scrollIntoView({ block: "start", behavior });
            }
          }}
        >
          History
          <span className="agent-inbox-title-arrow" aria-hidden="true">
            <span
              className={
                atTop ? "hero-arrow-down size-3.5" : "hero-arrow-up size-3.5"
              }
            />
          </span>
        </button>
        <input
          id="agent-inbox-history-search"
          className="agent-inbox-history-search"
          type="search"
          aria-label="Filter History by terminal name"
          placeholder="Terminal name…"
          maxLength={80}
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
      </h3>
      {(history.isPending || (history.error && !history.data)) && (
        <TableLoadState table={history} label="history" />
      )}
      <InboxWindow
        id="agent-inbox-history"
        table={history}
        empty={term ? "No terminal by that name." : "Nothing here yet."}
        stickyHeader="#agent-inbox-history-title"
      >
        {history.rows.map((item) => (
          <InboxRow
            key={item.id}
            item={item}
            onOpen={onOpen}
            preview={preview}
            conversations={conversations}
            onResume={onResume}
            past
          />
        ))}
      </InboxWindow>
    </section>
  );
}

const SEARCH_DELAY_MS = 250;

// `value` once it has stopped changing for `delay` ms.
function useDebounced(value: string, delay: number) {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setSettled(value), delay);
    return () => window.clearTimeout(timer);
  }, [value, delay]);
  return settled;
}

// Whether History has scrolled as far up the dialog as it can go: its heading
// is stuck at the top, or the dialog can't scroll any further.
function useHistoryAtTop(sectionRef: React.RefObject<HTMLElement | null>) {
  const [atTop, setAtTop] = useState(false);
  useEffect(() => {
    const section = sectionRef.current;
    const dialog = section?.closest("dialog");
    if (!section || !dialog) return;
    const update = () => {
      const scrolled = dialog.scrollTop > 0;
      const pinned =
        section.getBoundingClientRect().top <=
        dialog.getBoundingClientRect().top + dialog.clientTop + 1;
      const bottom =
        dialog.scrollTop + dialog.clientHeight >= dialog.scrollHeight - 1;
      setAtTop(scrolled && (pinned || bottom));
    };
    update();
    dialog.addEventListener("scroll", update, { passive: true });
    const resize = new ResizeObserver(update);
    resize.observe(dialog);
    resize.observe(section);
    return () => {
      dialog.removeEventListener("scroll", update);
      resize.disconnect();
    };
  }, [sectionRef]);
  return atTop;
}

// The inbox scrolls History with itself, so its scrollbar starts where
// History's first card sits once History is at the top: below the sticky
// title and the Start of results chip.
function useHistoryScrollbarTop(
  sectionRef: React.RefObject<HTMLElement | null>,
  rows: unknown,
) {
  useEffect(() => {
    const section = sectionRef.current;
    const dialog = section?.closest("dialog");
    if (!section || !dialog) return;
    const update = () => {
      const card = section.querySelector("[data-table-row]");
      const top = card
        ? card.getBoundingClientRect().top - section.getBoundingClientRect().top
        : 0;
      dialog.style.setProperty(
        "--inbox-scrollbar-top",
        `${Math.max(0, Math.round(top))}px`,
      );
    };
    update();
    const resize = new ResizeObserver(update);
    resize.observe(section);
    return () => {
      resize.disconnect();
      dialog.style.removeProperty("--inbox-scrollbar-top");
    };
  }, [sectionRef, rows]);
}

// Why an item is in History.
function historyState(item: InboxItem) {
  if (item.closeReason === "superseded") return "Agent moved on";
  if (item.closeReason === "seen_in_terminal") return "Seen in terminal";
  if (item.closeReason) return "Dismissed";
  return "Terminal closed";
}

function itemTitle(item: InboxItem) {
  return TITLES[item.kind] ?? "Waiting for your input";
}

// A click on a card's background opens its item; its own buttons and links
// keep their meaning, and selecting text doesn't open anything.
function cardClick(open: (() => void) | undefined) {
  if (!open) return undefined;
  return (event: React.MouseEvent) => {
    const target = event.target as Element;
    if (target.closest("a, button, input, select, textarea, summary, label"))
      return;
    if (window.getSelection()?.toString()) return;
    open();
  };
}

// Unread items first, then read ones, each newest first by when it happened.
function byUnreadThenTime(items: InboxItem[]) {
  return [...items].sort(
    (a, b) =>
      Number(!!a.seenAt) - Number(!!b.seenAt) ||
      Date.parse(b.occurredAt) - Date.parse(a.occurredAt),
  );
}

function InboxRow({
  item,
  onOpen,
  preview,
  conversations,
  onResume,
  past = false,
}: {
  item: InboxItem;
  onOpen: () => void;
  preview: TerminalPreviewControl;
  conversations: ConversationLookup;
  onResume: (conversation: ItemConversation) => void;
  past?: boolean;
}) {
  const conversation = conversations.find(item);
  const session = useItemSession()(item, conversation);
  const { seen, unread, close } = useInboxActions();
  const [error, setError] = useState("");
  const approval = item.kind === "approval_requested";
  const busy = close.isPending || unread.isPending;
  const openTerminal = () => {
    if (!session.open) return;
    if (!item.seenAt) seen.mutate(item.id);
    session.open();
    onOpen();
  };
  const previewTarget = session.previewId && {
    kind: "agent" as const,
    sessionId: session.previewId,
    open: openTerminal,
  };
  // What the terminal showed when this happened, which the live preview no
  // longer does once the agent moves on.
  const contextTarget = item.context
    ? {
        kind: "saved" as const,
        sessionId: item.id,
        output: item.context,
        open: session.open ? openTerminal : undefined,
      }
    : undefined;
  const dismiss = () => {
    setError("");
    close.mutate(item.id, {
      onError: (e) => setError(e.message || "Could not update this item"),
    });
  };
  const markUnread = () => {
    setError("");
    unread.mutate(item.id, {
      onError: (e) => setError(e.message || "Could not update this item"),
    });
  };
  const markRead = () => {
    setError("");
    seen.mutate(item.id, {
      onError: (e) => setError(e.message || "Could not update this item"),
    });
  };
  return (
    <li
      id={`agent-inbox-item-${item.id}`}
      data-table-row={item.id}
      data-table-anchor={item.id}
      className={[
        "agent-inbox-item",
        approval && !past && "agent-inbox-item-approval",
        past && "agent-inbox-item-past",
        !past && !item.seenAt && "agent-inbox-item-unseen",
        session.open && "agent-inbox-card-openable",
      ]
        .filter(Boolean)
        .join(" ")}
      onClick={cardClick(session.open ? openTerminal : undefined)}
    >
      <div className="agent-inbox-item-main">
        <p className="agent-inbox-item-title">
          <HarnessChip harnessKey={item.harness} />
          <strong>{itemTitle(item)}</strong>
          {item.toolLabel && (
            <code className="agent-inbox-tool">{item.toolLabel}</code>
          )}
        </p>
        {session.links && (
          <div className="agent-inbox-links">{session.links}</div>
        )}
        {/* Who, when and the read chip, with the item's buttons on the right. */}
        <div className="agent-inbox-item-footer">
          <p className="agent-inbox-item-meta">
            {!session.links && session.ticket && (
              <span className="agent-inbox-ticket">
                {session.ticket.identifier}
              </span>
            )}
            {session.name ? (
              <span>{session.name}</span>
            ) : (
              !session.loading && <span>Unknown session</span>
            )}
            <ElapsedTime since={Date.parse(item.occurredAt)} />
            {past ? (
              <span className="agent-inbox-state">{historyState(item)}</span>
            ) : (
              // The chip toggles the item between read and unread.
              <button
                id={`agent-inbox-${item.seenAt ? "unread" : "read"}-${item.id}`}
                type="button"
                className={`agent-inbox-state agent-inbox-state-${item.seenAt ? "read" : "unread"}`}
                data-tooltip={
                  item.seenAt
                    ? "You've seen this. Click to mark it unread."
                    : "New since you last looked. Click to mark it read."
                }
                aria-label={
                  item.seenAt ? "Read. Mark unread" : "Unread. Mark read"
                }
                disabled={busy || seen.isPending}
                onClick={item.seenAt ? markUnread : markRead}
              >
                {item.seenAt ? "Read" : "Unread"}
              </button>
            )}
          </p>
          <div className="agent-inbox-actions">
            {previewTarget && (
              <button
                id={`agent-inbox-preview-${item.id}`}
                type="button"
                className="table-icon-button table-icon-button-small terminal-history-peek"
                aria-label="Preview terminal"
                aria-pressed={
                  preview.showing === `agent:${previewTarget.sessionId}`
                }
                data-tooltip="Preview"
                {...preview.hoverProps(previewTarget)}
                onClick={(event) =>
                  preview.toggle(previewTarget, event.currentTarget)
                }
              >
                <span className="hero-eye size-3.5" aria-hidden="true" />
              </button>
            )}
            {contextTarget && (
              <button
                id={`agent-inbox-context-${item.id}`}
                type="button"
                className="table-icon-button table-icon-button-small terminal-history-peek"
                aria-label="Terminal when this happened"
                aria-pressed={preview.showing === `saved:${item.id}`}
                data-tooltip="Terminal when this happened"
                {...preview.hoverProps(contextTarget)}
                onClick={(event) =>
                  preview.toggle(contextTarget, event.currentTarget)
                }
              >
                <span className="hero-clock size-3.5" aria-hidden="true" />
              </button>
            )}
            {/* The main action, Open, comes last on the right. */}
            {!past && (
              <button
                id={`agent-inbox-dismiss-${item.id}`}
                type="button"
                className="secondary small"
                disabled={busy}
                onClick={dismiss}
              >
                Dismiss
              </button>
            )}
            {session.open ? (
              <button
                id={`agent-inbox-open-${item.id}`}
                type="button"
                title="Open this session's terminal"
                className="small"
                onClick={openTerminal}
              >
                Open
              </button>
            ) : conversation?.conversation_action === "resume" ? (
              <button
                id={`agent-inbox-resume-${item.id}`}
                type="button"
                className="table-icon-button table-icon-button-small agent-inbox-resume-button"
                aria-label="Resume session"
                data-tooltip="Resume session"
                onClick={() => onResume(conversation)}
              >
                <span className="hero-play size-3.5" aria-hidden="true" />
              </button>
            ) : (
              !session.loading &&
              !conversations.pending && (
                <span
                  id={`agent-inbox-unavailable-${item.id}`}
                  className="agent-inbox-unavailable"
                  title={
                    conversation &&
                    unavailable[conversation.conversation_action]
                  }
                >
                  Session unavailable
                </span>
              )
            )}
          </div>
        </div>
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
      </div>
    </li>
  );
}

// One nudge per item that arrives while this page is open. Items already in
// the queue when the page loads are not replayed, and a toast going away leaves
// its inbox item untouched. An item that arrives while its own terminal is on
// screen and focused gets no nudge; approvals are read but stay open.
function InboxToasts({
  items,
  openInbox,
}: {
  items: InboxItem[];
  openInbox: () => void;
}) {
  const known = useRef<Set<string> | null>(null);
  const [toasts, setToasts] = useState<InboxItem[]>([]);
  const { closeSeenInTerminal, seen } = useInboxActions();
  const closeWatched = useRef(closeSeenInTerminal.mutate);
  closeWatched.current = closeSeenInTerminal.mutate;
  const readWatched = useRef(seen.mutate);
  readWatched.current = seen.mutate;
  useEffect(() => {
    const ids = new Set(items.map((item) => item.id));
    closeBrowserNotices(ids);
    if (known.current === null) {
      known.current = ids;
      return;
    }
    const arrived = items.filter((item) => !known.current!.has(item.id));
    arrived.forEach((item) => known.current!.add(item.id));
    // Don't nudge the foreground terminal. A pending approval stays open
    // even if the operator has already seen it.
    const watched = arrived.filter(watchingItsTerminal);
    watched.forEach((item) => {
      if (item.kind === "approval_requested") readWatched.current(item.id);
      else closeWatched.current(item.id);
    });
    const nudges = arrived.filter((item) => !watched.includes(item));
    setToasts((current) => [
      ...current.filter((toast) => ids.has(toast.id)),
      ...nudges,
    ]);
  }, [items]);
  const remove = (id: string) =>
    setToasts((current) => current.filter((toast) => toast.id !== id));
  // Opening reminders or the account menu dismisses the toasts, as opening the
  // inbox does.
  useTopBarPopupOpened(() => setToasts([]));
  // A manual popover sits in the top layer, so a toast shows above open modals.
  // Reopening it on each arrival keeps it above a modal opened since.
  const layer = useRef<HTMLDivElement>(null);
  const newest = toasts.at(-1)?.id;
  useEffect(() => {
    const element = layer.current;
    if (!element || !newest) return;
    try {
      if (element.matches(":popover-open")) element.hidePopover();
      element.showPopover();
    } catch {
      /* Without popover support the toasts still render in the page. */
    }
  }, [newest]);
  if (toasts.length === 0) return null;
  return (
    <div
      ref={layer}
      id="agent-inbox-toasts"
      className="agent-inbox-toasts"
      popover="manual"
      aria-live="polite"
    >
      {toasts.slice(-3).map((toast) => (
        <InboxToast
          key={toast.id}
          item={toast}
          dismiss={() => remove(toast.id)}
          openInbox={openInbox}
        />
      ))}
    </div>
  );
}

function InboxToast({
  item,
  dismiss,
  openInbox,
}: {
  item: InboxItem;
  dismiss: () => void;
  openInbox: () => void;
}) {
  const session = useItemSession()(item);
  const harnesses = useHarnesses().data;
  const notice = itemNotice(item, harnesses);
  const { seen, close } = useInboxActions();
  const [error, setError] = useState("");
  const { permission, request } = useNotificationPermission();
  // For a notice that arrives while you're already in that agent's terminal.
  const dismissItem = () => {
    setError("");
    close.mutate(item.id, {
      onSuccess: dismiss,
      onError: (e) => setError(e.message || "Could not dismiss this item"),
    });
  };
  const meta =
    [session.ticket?.identifier, session.name].filter(Boolean).join(" · ") ||
    "Agent session";
  const openItem = () => {
    if (session.open) {
      if (!item.seenAt) seen.mutate(item.id);
      session.open();
    } else openInbox();
  };
  const openRef = useRef(openItem);
  openRef.current = openItem;
  useEffect(() => {
    const timer = window.setTimeout(dismiss, TOAST_MS);
    // Outlives the toast: it stays until clicked or the item leaves the inbox.
    showBrowserNotice(item, notice, meta, () => openRef.current());
    return () => window.clearTimeout(timer);
    // The timer belongs to this toast; a new dismiss callback must not restart it.
  }, []);
  return (
    <div
      id={`agent-inbox-toast-${item.id}`}
      className="agent-inbox-toast agent-inbox-card-openable"
      role="status"
      onClick={cardClick(() => {
        openItem();
        dismiss();
      })}
    >
      {/* Hides the notice; the item stays in the inbox. */}
      <button
        id={`agent-inbox-toast-close-${item.id}`}
        type="button"
        className="agent-inbox-toast-close"
        aria-label="Hide this notice; the item stays in the inbox"
        title="Hide (stays in the inbox)"
        onClick={dismiss}
      >
        ×
      </button>
      <p className="agent-inbox-toast-title">
        {notice}
        {item.toolLabel && (
          <>
            {" "}
            · <code>{item.toolLabel}</code>
          </>
        )}
      </p>
      {session.links && (
        <div className="agent-inbox-links">{session.links}</div>
      )}
      {/* Who, with the notice's buttons on the right; Open comes last. */}
      <div className="agent-inbox-toast-footer">
        <p className="agent-inbox-toast-meta">
          {session.links ? session.name || "Agent session" : meta}
        </p>
        <div className="agent-inbox-toast-actions">
          <button
            id={`agent-inbox-toast-inbox-${item.id}`}
            type="button"
            className="agent-inbox-toast-inbox"
            aria-label="Open the inbox"
            title="Open the inbox"
            onClick={() => {
              openInbox();
              dismiss();
            }}
          >
            <InboxIcon size={16} />
          </button>
          <button
            id={`agent-inbox-toast-dismiss-${item.id}`}
            type="button"
            title="Dismiss this item in the inbox"
            className="secondary small"
            disabled={close.isPending}
            aria-busy={close.isPending}
            onClick={dismissItem}
          >
            Dismiss
          </button>
          {session.open ? (
            <button
              id={`agent-inbox-toast-open-${item.id}`}
              type="button"
              title="Open this session's terminal"
              className="small"
              onClick={() => {
                openItem();
                dismiss();
              }}
            >
              Open
            </button>
          ) : null}
        </div>
      </div>
      {permission === "default" && (
        <button
          id={`agent-inbox-toast-notify-${item.id}`}
          type="button"
          className="agent-inbox-toast-notify"
          onClick={() => void request()}
        >
          Get these as browser notifications
        </button>
      )}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
    </div>
  );
}
