import { approvalSessionIds, unreadSessionIds } from "./workspace_summary";
import { useInboxAttentionSnapshot, useReadSessionItems } from "./agent_inbox";
import { SessionHistoryButtons } from "./terminal_history_menu";
import { CheckoutConversations } from "./checkout_conversations";
import { useOpenShell } from "./new_workspace_terminal";
import { AgentDialog, AgentRunError } from "./agent_actions";
import { useSkillDefinitions, type ActionKind } from "./skills";
import { harnessLabel, useHarnesses } from "./harnesses";
import { useWorkspaceSessions, sessionKey } from "./workspace_session_switcher";
import { useRecentlyLeft } from "./recently_left";
import { useSessionSnapshot } from "./workspace_sessions";
import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { SessionTabs } from "./session_tabs";
import { lastVisitedSession } from "./terminal_history";
import {
  isNewShellShortcut,
  sessionTypes,
  type SessionType,
} from "./new_session_menu";
import { TerminalViewTabs, type TerminalView } from "./terminal_view_tabs";
import { TerminalHelp } from "./terminal_help";
import { TerminalComment } from "./terminal_comment";
import { loadWorkspace, type Dashboard } from "./api";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ReserveExisting } from "./reserve_existing";
import { EmbeddedTerminal } from "./embedded_terminal";
import { SessionPlan, SessionPlanPicker, useHeaderPlan } from "./session_plan";
import { WorkItemStatusSelect } from "./work_item_status";
import { registerSessionPanel, showingSession } from "./session_panel";
import {
  navigate,
  parseSessionPath,
  sessionPath,
  useLocationPath,
} from "./routes";
import { IconButton } from "./icon_button";
import {
  setSessionFullScreen,
  useBrowserFullScreen,
  useSessionFullScreen,
} from "./session_full_screen";
import { CopyIconButton, checkoutRowLink } from "./checkout_path";
import {
  WorkspaceContextHeader,
  type WorkspaceContext,
} from "./workspace_context";

type Shell = {
  session_id: string;
  name: string;
  status: string;
  closed: boolean;
};
type Checkout = Pick<
  Dashboard["checkouts"][number],
  "id" | "title" | "path" | "hasGit"
> & {
  kind?: string;
  prUrl?: string | null;
  branch?: string | null;
  repositoryId?: string | null;
};
export function WorkspaceTerminals({
  workItemId,
  repository = "",
  checkout,
  ticket,
  openNew = false,
  launch,
  onClose,
  disabled = false,
  initialSession,
}: {
  initialSession?: { sessionId: string; kind: "agent" | "shell" };
  workItemId?: string | null;
  repository?: string;
  checkout: Checkout;
  ticket?: WorkspaceContext["ticket"];
  openNew?: boolean;
  // Opens the launch form; a new sequence reopens the same kind.
  launch?: { kind: ActionKind; sequence: number } | null;
  onClose?: () => void;
  disabled?: boolean;
}) {
  const [launchKind, setLaunchKind] = useState<ActionKind | null>(null);
  const skills = useSkillDefinitions();
  const harnesses = useHarnesses();
  const workspaceSessions = useWorkspaceSessions(checkout.id);
  // The tabs' output flags come from the snapshot, so it keeps polling while
  // they show, on pages whose App poll is off.
  useSessionSnapshot(true);
  const [selectedAgent, setSelectedAgent] = useState<string | null>(
    initialSession?.kind === "agent" ? initialSession.sessionId : null,
  );
  const sessions = workspaceSessions.query;
  const attention = useInboxAttentionSnapshot();
  const approvals = approvalSessionIds(attention.data ?? []);
  const unread = unreadSessionIds(attention.data ?? []);
  const readSessionItems = useReadSessionItems();
  const [endedSessions, setEndedSessions] = useState<Set<string>>(
    () => new Set(),
  );
  function noteEnded(key: string) {
    setEndedSessions((previous) =>
      previous.has(key) ? previous : new Set([...previous, key]),
    );
  }

  const [browsing, setBrowsing] = useState(!!initialSession);
  const [selected, setSelected] = useState<string | null>(
    initialSession?.kind === "shell" ? initialSession.sessionId : null,
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const cache = useQueryClient();
  const [addingTicket, setAddingTicket] = useState(false);
  // Shares the dashboard's workspace query, so a reservation made here
  // reaches the parent's props too.
  const workspace = useQuery({
    queryKey: ["dashboard", "workspace"],
    queryFn: loadWorkspace,
    enabled: addingTicket,
  });
  const reservedItem = workItemId
    ? workspace.data?.items.find((item) => item.id === workItemId)
    : undefined;
  // Before the path names a session, the view is kept here.
  const [localView, setLocalView] = useState<TerminalView>("terminal");
  const here = useLocationPath();
  const fullScreen = useSessionFullScreen();
  const viewId = `workspace-terminal-${checkout.id}`;
  const terminals = workspaceSessions.terminals;
  const current =
    terminals.find((terminal) => terminal.session_id === selected) ||
    terminals[0];
  const agent = workspaceSessions.sessions.find(
    (session) =>
      session.kind === "agent" && session.sessionId === selectedAgent,
  );
  const activeSession = agent
    ? { session_id: agent.sessionId, name: agent.name, status: agent.status }
    : current;
  const visible = (openNew || browsing) && !launchKind;
  const headerPlan = useHeaderPlan({
    sessionId: (visible && activeSession?.session_id) || "",
    startedPlanId: agent?.planId || "",
    // The same work item the header's ticket comes from.
    workItemId: (agent?.ticket ? agent.workItemId : workItemId) || "",
  });
  const { planId, showPlan } = headerPlan;
  const dialog = useRef<HTMLDivElement>(null);
  const overlay = useRef<HTMLDivElement>(null);
  const selectSession = (key: string) => {
    showTerminal();
    if (key.startsWith("agent:")) setSelectedAgent(key.slice(6));
    else {
      setSelectedAgent(null);
      setSelected(key.slice(6));
    }
  };
  const openShell = useOpenShell(checkout.id);
  const startSession = async (type: SessionType["id"]) => {
    if (type !== "shell") {
      setLaunchKind(type);
      return;
    }
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const terminal = await openShell();
      selectSession(`shell:${terminal.session_id}`);
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const close = () => {
    setBrowsing(false);
    onClose?.();
    setError("");
  };

  const closeRef = useRef(close);
  closeRef.current = close;
  const startSessionRef = useRef(startSession);
  startSessionRef.current = startSession;
  // The new-shell shortcut runs in capture, before the terminal sees the key;
  // preventDefault keeps the browser's own action (such as Save) away.
  useEffect(() => {
    if (!visible) return;
    const handle = (event: KeyboardEvent) => {
      if (isNewShellShortcut(event)) {
        event.preventDefault();
        event.stopPropagation();
        if (!event.repeat) void startSessionRef.current("shell");
      }
    };
    document.addEventListener("keydown", handle, true);
    return () => document.removeEventListener("keydown", handle, true);
  }, [visible]);
  useEffect(() => {
    if (visible) return registerSessionPanel(() => closeRef.current());
  }, [visible]);
  useEffect(() => {
    if (launch) setLaunchKind(launch.kind);
  }, [launch]);
  useEffect(() => {
    if (openNew) {
      setBrowsing(true);
      void startSession("shell");
    }
  }, [openNew]);
  useBrowserFullScreen(visible && fullScreen);
  const fullScreenRef = useRef(fullScreen);
  fullScreenRef.current = fullScreen;
  useEffect(() => {
    if (!visible) return;
    const previous = document.activeElement as HTMLElement | null;
    const panel = dialog.current;
    panel?.focus();
    const handle = (event: KeyboardEvent) => {
      // Esc never closes the panel in full screen; use the button or Close.
      // Nor does it from the terminal or its toolbar, where it is meant for
      // the terminal.
      if (
        event.key === "Escape" &&
        !fullScreenRef.current &&
        !(event.target as Element)?.closest(".agent-terminal-section")
      ) {
        event.preventDefault();
        close();
      }
      // The panel is a page section beside the sidebar; only full screen
      // keeps focus inside it.
      if (event.key !== "Tab" || !fullScreenRef.current || !dialog.current)
        return;
      const elements = Array.from(
        dialog.current.querySelectorAll<HTMLElement>(
          'summary:not([aria-disabled="true"]), button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea, a[href], [tabindex="0"]',
        ),
      ).filter((element) => element.getClientRects().length > 0);
      const first = elements[0],
        last = elements[elements.length - 1];
      if (
        event.shiftKey &&
        (document.activeElement === first ||
          document.activeElement === dialog.current)
      ) {
        event.preventDefault();
        last?.focus();
      } else if (
        !event.shiftKey &&
        (document.activeElement === last ||
          document.activeElement === dialog.current)
      ) {
        event.preventDefault();
        first?.focus();
      }
    };
    document.addEventListener("keydown", handle);
    return () => {
      document.removeEventListener("keydown", handle);
      // Focus returns only from the panel itself: closing it by clicking
      // elsewhere, such as a sidebar link, leaves focus there. Refocusing the
      // sidebar session that opened the panel would show its hover card.
      const active = document.activeElement;
      if (!active || active === document.body || panel?.contains(active))
        previous?.focus();
    };
  }, [visible]);

  const tmuxSession = agent
    ? sessions.data?.runs.find((run) => run.session_id === agent.sessionId)
    : current;
  const tmuxInfo =
    tmuxSession && `${tmuxSession.tmux_name}\n${tmuxSession.tmux_socket}`;
  const currentSessionKey = agent
    ? sessionKey(agent)
    : activeSession
      ? `shell:${activeSession.session_id}`
      : null;
  // The Session and Help views are paths, so Back returns to the view before.
  const linked = parseSessionPath(here.path);
  const onPath =
    linked && currentSessionKey === `${linked.kind}:${linked.sessionId}`
      ? linked
      : null;
  const view: TerminalView = onPath ? (onPath.view ?? "terminal") : localView;
  const setView = (next: TerminalView) => {
    if (!onPath) return setLocalView(next);
    if (next !== view)
      navigate(
        sessionPath({
          ...onPath,
          view: next === "terminal" ? undefined : next,
        }),
      );
  };
  // Leaving a session for another shows its terminal without a history entry.
  function showTerminal() {
    setLocalView("terminal");
    if (onPath?.view)
      navigate(sessionPath({ ...onPath, view: undefined }), { replace: true });
  }
  useEffect(() => {
    if (visible && currentSessionKey) return showingSession(currentSessionKey);
  }, [visible, currentSessionKey]);
  const settlingSessions = useRecentlyLeft(currentSessionKey);
  // The terminal box's top border takes the selected tab's color.
  const activeSessionColor = workspaceSessions.sessions.find(
    (session) => sessionKey(session) === currentSessionKey,
  )?.color;
  // With no sessions left the strip still shows +, so the panel stays open.
  const sessionTabs = (
    <SessionTabs
      checkoutId={checkout.id}
      sessions={workspaceSessions.sessions}
      selected={currentSessionKey}
      approvalSessions={approvals}
      unreadSessions={unread}
      endedSessions={endedSessions}
      settlingSessions={settlingSessions}
      onSelect={(session) => {
        readSessionItems(session);
        selectSession(sessionKey(session));
      }}
      onReselect={readSessionItems}
      disabled={busy}
      newSession={{
        types: sessionTypes({
          harnesses: harnesses.data,
          skills: skills.data,
          hasGit: checkout.hasGit,
          disabledReason: disabled
            ? "Wait for the current action to finish."
            : undefined,
        }),
        onSelect: (type) => void startSession(type),
      }}
    />
  );

  // What the session's own checkout is for. A plan moves it into its popup.
  const workspaceContext: WorkspaceContext = {
    showPath: false,
    checkout,
    checkoutLink: checkoutRowLink(
      checkout.id,
      checkout.title || checkout.path,
      checkout,
    ),
    ticket: agent ? agent.ticket || ticket : ticket,
    prUrl: checkout.prUrl || agent?.prUrl,
    afterTicket: (
      <IconButton
        id={`terminal-add-ticket-${checkout.id}`}
        icon="hero-plus"
        plain
        label={
          workItemId
            ? "Add a ticket to this checkout's work item"
            : "Reserve this checkout for a ticket"
        }
        tooltip={workItemId ? "Add another ticket" : "Reserve"}
        disabled={busy}
        onClick={() => setAddingTicket(true)}
      />
    ),
  };
  const workItemStatus = workItemId && (
    <WorkItemStatusSelect workItemId={workItemId} />
  );

  return (
    <>
      {/* A reserved checkout waits for its work item before the dialog opens. */}
      {addingTicket && (!workItemId || reservedItem) && (
        <ReserveExisting
          checkout={
            workItemId
              ? undefined
              : { ...checkout, branch: checkout.branch ?? null }
          }
          workItem={reservedItem}
          close={() => setAddingTicket(false)}
          done={() => void cache.invalidateQueries({ queryKey: ["dashboard"] })}
        />
      )}
      {launchKind && (
        <AgentDialog
          workItemId={workItemId}
          repository={repository}
          checkout={{ ...checkout, prUrl: checkout.prUrl ?? null }}
          ticket={ticket ? { ...ticket, url: ticket.url ?? null } : undefined}
          kind={launchKind}
          close={() => setLaunchKind(null)}
          onStarted={(run) => {
            setLaunchKind(null);
            setBrowsing(true);
            selectSession(`agent:${run.session_id}`);
          }}
        />
      )}
      {/* The open-session shortcut and the session browser share one row. */}
      {!initialSession && (
        <div className="checkout-session-buttons">
          {workspaceSessions.sessions.length > 0 && (
            <button
              id={`workspace-sessions-${checkout.id}`}
              className="secondary small session-count-button"
              title={`Open the last used session in the checkout ${checkout.title || checkout.path}`}
              aria-label={`Open the last used session in the checkout ${checkout.title || checkout.path}`}
              onClick={() => {
                const sessions = workspaceSessions.sessions;
                selectSession(
                  sessionKey(
                    lastVisitedSession(checkout.id, sessions) || sessions[0],
                  ),
                );
                setBrowsing(true);
              }}
            >
              <span className="session-count">
                {workspaceSessions.sessions.length}
              </span>
              Sessions
            </button>
          )}
          <CheckoutConversations
            id={checkout.id}
            path={checkout.path}
            name={
              checkout.title ||
              checkout.path.split("/").filter(Boolean).at(-1) ||
              checkout.path
            }
            branch={checkout.branch}
          />
        </div>
      )}
      {visible &&
        createPortal(
          <div
            ref={overlay}
            className={`app-shell agent-overlay ${fullScreen ? "agent-overlay-fullscreen" : "session-view"}`}
          >
            <div
              ref={dialog}
              className={`agent-dialog agent-dialog-wide ${activeSession || sessions.isSuccess ? "agent-dialog-terminal" : ""} ${fullScreen ? "agent-dialog-fullscreen" : ""}`}
              role={fullScreen ? "dialog" : "region"}
              aria-modal={fullScreen || undefined}
              aria-labelledby={`terminal-title-${checkout.id}`}
              tabIndex={-1}
            >
              <header className="agent-heading">
                <div>
                  <div className="terminal-title-line">
                    <WorkspaceContextHeader
                      leading={
                        <span className="terminal-title-icons">
                          <SessionHistoryButtons
                            id={`session-history-${checkout.id}`}
                            current={currentSessionKey}
                            onSelect={close}
                            disabled={busy}
                          />
                        </span>
                      }
                      {...workspaceContext}
                      planPicker={
                        activeSession && (
                          <SessionPlanPicker
                            sessionId={activeSession.session_id}
                            planId={planId}
                            options={headerPlan.options}
                            onChoose={headerPlan.choose}
                          />
                        )
                      }
                      plan={
                        showPlan &&
                        activeSession && (
                          <SessionPlan
                            key={`${activeSession.session_id}:${planId}`}
                            planId={planId}
                            plan={headerPlan.plan}
                            sessionId={activeSession.session_id}
                            named={headerPlan.options.length === 0}
                            onLeave={close}
                          >
                            <WorkspaceContextHeader {...workspaceContext} />
                            {workItemStatus}
                          </SessionPlan>
                        )
                      }
                      trailing={
                        tmuxInfo && (
                          <span className="terminal-title-icons">
                            <IconButton
                              id={`tmux-session-info-${checkout.id}`}
                              icon="hero-information-circle"
                              label={`tmux session ${tmuxInfo}`}
                              tooltip={tmuxInfo}
                            />
                            <CopyIconButton
                              text={tmuxInfo}
                              label="Copy tmux session and server"
                              tooltip="Copy tmux session and server"
                            />
                          </span>
                        )
                      }
                    />
                    {/* Status and comment share the first line when they fit and wrap below it otherwise. */}
                    {!showPlan && workItemStatus}
                    <TerminalComment checkoutId={checkout.id} />
                    {/* The session tab shows the name; keep it for screen readers. */}
                    <h2
                      id={`terminal-title-${checkout.id}`}
                      className="sr-only"
                    >
                      {activeSession?.name || "Terminal sessions"}
                    </h2>
                  </div>
                </div>
                <TerminalViewTabs
                  id={viewId}
                  view={view}
                  onChange={setView}
                  beforeHelp={
                    agent && <AgentRunError sessionId={agent.sessionId} />
                  }
                />
              </header>
              {sessions.isPending && <p role="status">Loading terminals…</p>}
              {sessions.isError && (
                <p role="alert">Could not load terminals.</p>
              )}
              {error && (
                <p className="agent-error" role="alert">
                  {error}
                </p>
              )}
              {(activeSession || sessions.isSuccess) && (
                <>
                  <TerminalHelp id={viewId} active={view === "help"} />
                  <div
                    className="agent-tab-panel"
                    role="tabpanel"
                    id={`${viewId}-terminal-panel`}
                    aria-labelledby={`${viewId}-terminal-tab`}
                    hidden={view !== "terminal"}
                    style={
                      {
                        "--active-session-color":
                          activeSessionColor ?? undefined,
                      } as React.CSSProperties
                    }
                  >
                    {activeSession ? (
                      <EmbeddedTerminal
                        key={activeSession.session_id}
                        sessionId={activeSession.session_id}
                        sessionTabs={sessionTabs}
                        onEnded={() =>
                          currentSessionKey && noteEnded(currentSessionKey)
                        }
                        fullScreen={fullScreen}
                        onToggleFullScreen={() =>
                          setSessionFullScreen(!fullScreen)
                        }
                        historyContext={{
                          checkoutId: checkout.id,
                          checkoutName:
                            checkout.title ||
                            checkout.path.split("/").filter(Boolean).at(-1) ||
                            checkout.path,
                          path: checkout.path,
                          name: activeSession.name,
                          ticket: agent?.ticket || ticket,
                        }}
                        shell={!agent}
                        agentName={
                          agent
                            ? harnessLabel(harnesses.data, agent.harness ?? "")
                            : undefined
                        }
                        label={
                          agent
                            ? `${harnessLabel(harnesses.data, agent.harness ?? "")} terminal`
                            : "Workspace terminal"
                        }
                        onClosed={() => {
                          const next = workspaceSessions.sessions.find(
                            (session) =>
                              session.sessionId !== activeSession.session_id,
                          );
                          if (!next) {
                            setSelectedAgent(null);
                            setSelected(null);
                            return;
                          }
                          setSelectedAgent(
                            next.kind === "agent" ? next.sessionId : null,
                          );
                          if (next.kind === "shell")
                            setSelected(next.sessionId);
                          showTerminal();
                        }}
                      />
                    ) : (
                      <>
                        {sessionTabs}
                        <section
                          className="agent-terminal-section"
                          aria-label="Workspace terminal"
                        >
                          <p className="terminal-empty-state">
                            No open sessions. Use + to start one.
                          </p>
                        </section>
                      </>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
