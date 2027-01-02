import React, { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { headers, rpc, unwrap } from "./api";
import {
  workspaceSessionsKey,
  type WorkspaceSessions,
} from "./workspace_sessions";
import {
  sessionKey,
  type WorkspaceSession,
} from "./workspace_session_switcher";
import { NewSessionMenu, type SessionType } from "./new_session_menu";
import { StopSessionDialog } from "./stop_session_dialog";
import { tabAfterClosing } from "./session_tab_close";
import { harnessLabel, useHarnesses } from "./harnesses";
import { harnessIcon } from "./harness_label";
import { HarnessIcon } from "./harness_icon";

// Matches Minions.Agents.SessionColor. Each color keeps white text readable.
export const sessionColors = [
  { value: "#0f766e", label: "Teal" },
  { value: "#7c3aed", label: "Violet" },
  { value: "#2e7d32", label: "Green" },
  { value: "#c2410c", label: "Orange" },
  { value: "#1d4ed8", label: "Blue" },
  { value: "#be185d", label: "Pink" },
  { value: "#a16207", label: "Gold" },
  { value: "#0369a1", label: "Sky" },
  { value: "#c62828", label: "Red" },
  { value: "#a21caf", label: "Magenta" },
];
const fallbackColor = "#374151";

type SessionChange = { name: string } | { color: string };
type SessionSnapshot = {
  session_id: string;
  name: string | null;
  color: string | null;
};

export function useUpdateSession() {
  const cache = useQueryClient();
  return async (session: WorkspaceSession, change: SessionChange) => {
    const updated = (await unwrap(
      rpc.agentAction({
        headers: headers(),
        input: {
          operation: "update_session",
          params: {
            session_id: session.sessionId,
            kind: session.kind,
            ...change,
          },
        },
      }),
    )) as SessionSnapshot;
    await cache.cancelQueries({ queryKey: workspaceSessionsKey });
    cache.setQueryData<WorkspaceSessions>(
      workspaceSessionsKey,
      (data) =>
        data && {
          ...data,
          runs: data.runs.map((run) =>
            run.session_id === updated.session_id
              ? { ...run, name: updated.name, color: updated.color }
              : run,
          ),
          terminals: data.terminals.map((terminal) =>
            terminal.session_id === updated.session_id
              ? {
                  ...terminal,
                  name: updated.name || terminal.name,
                  color: updated.color,
                }
              : terminal,
          ),
        },
    );
    void cache.invalidateQueries({ queryKey: workspaceSessionsKey });
  };
}

// An agent session whose harness has exited, failed or been interrupted. Closing
// it stops nothing that is running, so it needs no confirmation.
const harnessStopped = (session: WorkspaceSession) =>
  session.kind === "agent" &&
  ["exited", "failed", "interrupted"].includes(session.status);

// Stops a session; its tab disappears once the session is marked closed.
export function useCloseSession() {
  const cache = useQueryClient();
  return async (session: Pick<WorkspaceSession, "kind" | "sessionId">) => {
    await unwrap(
      rpc.agentAction({
        headers: headers(),
        input: {
          operation: session.kind === "agent" ? "stop" : "stop_terminal",
          params: { session_id: session.sessionId },
        },
      }),
    );
    await cache.cancelQueries({ queryKey: workspaceSessionsKey });
    cache.setQueryData<WorkspaceSessions>(
      workspaceSessionsKey,
      (data) =>
        data && {
          ...data,
          runs: data.runs.map((run) =>
            run.session_id === session.sessionId
              ? { ...run, closed: true }
              : run,
          ),
          terminals: data.terminals.map((terminal) =>
            terminal.session_id === session.sessionId
              ? { ...terminal, closed: true }
              : terminal,
          ),
        },
    );
    void cache.invalidateQueries({ queryKey: workspaceSessionsKey });
    void cache.invalidateQueries({ queryKey: ["dashboard"] });
  };
}

// Tab order is a per-browser preference, kept per checkout.
const orderStorageKey = (checkoutId: string) =>
  `minions.session-tab-order.${checkoutId}`;
function readOrder(checkoutId: string): string[] {
  try {
    const order: unknown = JSON.parse(
      localStorage.getItem(orderStorageKey(checkoutId)) || "[]",
    );
    return Array.isArray(order)
      ? order.filter((key): key is string => typeof key === "string")
      : [];
  } catch {
    return [];
  }
}
function writeOrder(checkoutId: string, order: string[]) {
  try {
    localStorage.setItem(orderStorageKey(checkoutId), JSON.stringify(order));
  } catch {
    // Ordering still works for this view without storage.
  }
}

function TabIcon({ name }: { name: "random" | "color" | "stop" }) {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {name === "random" && (
        <>
          <rect x="3" y="3" width="18" height="18" rx="3" />
          <path d="M8 8h.01M16 8h.01M12 12h.01M8 16h.01M16 16h.01" />
        </>
      )}
      {/* The power icon the other stop-session buttons use. */}
      {name === "stop" && <path d="M12 3v9M18.36 6.64a9 9 0 1 1-12.73 0" />}
      {name === "color" && (
        <>
          <path d="M12 3a9 9 0 0 0 0 18c1.1 0 1.8-.9 1.8-1.9 0-.5-.2-.9-.5-1.3-.3-.3-.5-.8-.5-1.3 0-1 .8-1.8 1.8-1.8H17a4 4 0 0 0 4-4c0-4.3-4-7.7-9-7.7Z" />
          <path d="M7.5 11.5h.01M10 7.5h.01M15 7.5h.01" />
        </>
      )}
    </svg>
  );
}

export function SessionTabs({
  checkoutId,
  sessions,
  selected,
  approvalSessions,
  unreadSessions,
  endedSessions,
  settlingSessions,
  onSelect,
  onReselect,
  newSession,
  disabled = false,
}: {
  checkoutId: string;
  sessions: WorkspaceSession[];
  selected: string | null;
  approvalSessions?: ReadonlySet<string>;
  // Sessions with an unread inbox item of any kind.
  unreadSessions?: ReadonlySet<string>;
  endedSessions?: ReadonlySet<string>;
  // Tabs just left, whose output flag still counts their own redraw.
  settlingSessions?: ReadonlySet<string>;
  onSelect: (session: WorkspaceSession) => void;
  // The tab already selected was clicked, which also starts a rename.
  onReselect?: (session: WorkspaceSession) => void;
  newSession?: {
    types: SessionType[];
    onSelect: (type: SessionType["id"]) => void;
  };
  disabled?: boolean;
}) {
  const update = useUpdateSession();
  const closeSession = useCloseSession();
  const harnesses = useHarnesses().data;
  const [order, setOrder] = useState(() => readOrder(checkoutId));
  const [dragging, setDragging] = useState<string | null>(null);
  const position = (session: WorkspaceSession) => {
    const index = order.indexOf(sessionKey(session));
    return index < 0 ? Number.MAX_SAFE_INTEGER : index;
  };
  // New sessions have no saved position, so they keep arriving at the end.
  const tabs = [...sessions].sort((a, b) => position(a) - position(b));
  function move(key: string, to: number) {
    const keys = tabs.map(sessionKey).filter((tab) => tab !== key);
    keys.splice(Math.max(0, Math.min(to, keys.length)), 0, key);
    setOrder(keys);
    writeOrder(checkoutId, keys);
  }
  const strip = useRef<HTMLDivElement>(null);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  // A new name shows on its tab while it saves.
  const [saving, setSaving] = useState<{ key: string; name: string } | null>(
    null,
  );
  const [menu, setMenu] = useState<"closed" | "colors">("closed");
  // The strip scrolls, so the color chooser sits outside it, aligned to the tab.
  const [menuLeft, setMenuLeft] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const active = sessions.find((session) => sessionKey(session) === selected);
  const activeKey = active && sessionKey(active);

  useEffect(() => {
    setEditing(false);
    setMenu("closed");
    setError("");
    strip.current
      ?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')
      ?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [activeKey]);

  useEffect(() => {
    if (menu === "closed") return;
    const close = (event: MouseEvent) => {
      if (
        !(event.target as Element).closest(
          ".session-tab-popover, .session-tab-color-button",
        )
      )
        setMenu("closed");
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [menu]);

  async function change(change: SessionChange) {
    if (!active || busy) return;
    setBusy(true);
    setError("");
    try {
      await update(active, change);
      return true;
    } catch (error) {
      setError((error as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  }
  async function suggestName() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const { name } = (await unwrap(
        rpc.agentAction({
          headers: headers(),
          input: {
            operation: "random_session_name",
            params: { current: draft.trim() || active?.name },
          },
        }),
      )) as { name: string };
      setDraft(name);
      requestAnimationFrame(() =>
        document
          .getElementById(`session-tab-name-${active?.sessionId}`)
          ?.focus(),
      );
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const [stopping, setStopping] = useState<{
    session: WorkspaceSession;
    tab: HTMLElement | null;
  } | null>(null);
  async function close(session: WorkspaceSession) {
    if (busy) return;
    const next = tabAfterClosing(tabs, sessionKey(session), sessionKey);
    setBusy(true);
    setError("");
    try {
      await closeSession(session);
      if (sessionKey(session) === activeKey) {
        if (next) onSelect(next);
      }
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const focusActiveTab = () =>
    requestAnimationFrame(() =>
      document.getElementById(`session-tab-${active?.sessionId}`)?.focus(),
    );
  // An empty name keeps the old one. This leaves `busy` alone, which would
  // disable the button whose click ended the edit.
  async function saveName() {
    const name = draft.trim();
    setEditing(false);
    if (!active || !name || name === active.name) return;
    const pending = { key: sessionKey(active), name };
    setSaving(pending);
    setError("");
    try {
      await update(active, { name });
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setSaving((current) => (current === pending ? null : current));
    }
  }

  if (sessions.length === 0 && !newSession) return null;
  return (
    <div className="session-tabs">
      <div className="session-tab-row">
        {newSession && (
          <NewSessionMenu
            id={checkoutId}
            variant="tab"
            types={newSession.types}
            onSelect={newSession.onSelect}
          />
        )}
        <div
          ref={strip}
          className="session-tab-strip"
          role="tablist"
          aria-label="Sessions"
        >
          {tabs.map((session, index) => {
            const key = sessionKey(session);
            const current = key === activeKey;
            const name = saving?.key === key ? saving.name : session.name;
            const approval =
              session.kind === "agent" &&
              session.status === "running" &&
              !endedSessions?.has(key) &&
              approvalSessions?.has(session.sessionId);
            const unread =
              session.kind === "agent" &&
              unreadSessions?.has(session.sessionId);
            // The selected tab's output is already on screen.
            const activity =
              !current &&
              session.outputActive &&
              !endedSessions?.has(key) &&
              !settlingSessions?.has(key);
            const tabDescription = approval
              ? "Tool approval needed"
              : unread
                ? "Unread inbox item"
                : activity
                  ? "Recent output"
                  : undefined;
            return (
              <div
                key={key}
                className="session-tab"
                data-selected={current}
                data-dragging={dragging === key || undefined}
                draggable={!(current && editing) && !disabled}
                onDragStart={(event) => {
                  event.dataTransfer.effectAllowed = "move";
                  event.dataTransfer.setData("text/plain", session.name);
                  setDragging(key);
                }}
                onDragEnd={() => setDragging(null)}
                onDragOver={(event) => {
                  if (!dragging) return;
                  event.preventDefault();
                  if (dragging !== key) move(dragging, index);
                }}
                onDrop={(event) => {
                  event.preventDefault();
                  setDragging(null);
                }}
                style={
                  {
                    "--session-color": session.color || fallbackColor,
                  } as React.CSSProperties
                }
              >
                {current && editing ? (
                  <form
                    className="session-tab-rename"
                    onSubmit={(event) => {
                      event.preventDefault();
                      if (busy) return;
                      void saveName();
                      focusActiveTab();
                    }}
                    onBlur={(event) => {
                      if (
                        !busy &&
                        !event.currentTarget.contains(event.relatedTarget)
                      )
                        void saveName();
                    }}
                  >
                    {session.harness && (
                      <HarnessIcon
                        name={harnessIcon(harnesses, session.harness)}
                      />
                    )}
                    <input
                      id={`session-tab-name-${session.sessionId}`}
                      aria-label="Session name"
                      value={draft}
                      maxLength={80}
                      autoFocus
                      autoComplete="off"
                      readOnly={busy}
                      onFocus={(event) => event.target.select()}
                      onChange={(event) => setDraft(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key !== "Escape") return;
                        event.preventDefault();
                        event.stopPropagation();
                        setEditing(false);
                        setError("");
                        focusActiveTab();
                      }}
                    />
                    <span className="session-tab-actions">
                      <button
                        id={`random-session-name-${session.sessionId}`}
                        type="button"
                        aria-label="Random session name"
                        title="Choose a random name for this tab"
                        aria-busy={busy}
                        disabled={disabled || busy}
                        // Safari doesn't focus clicked buttons; keep focus in the input.
                        onMouseDown={(event) => event.preventDefault()}
                        onClick={() => void suggestName()}
                      >
                        <TabIcon name="random" />
                      </button>
                    </span>
                  </form>
                ) : (
                  <button
                    id={`session-tab-${session.sessionId}`}
                    type="button"
                    role="tab"
                    className="session-tab-label"
                    aria-selected={current}
                    tabIndex={current ? 0 : -1}
                    title={[
                      name,
                      session.harness &&
                        harnessLabel(harnesses, session.harness),
                      session.status,
                      tabDescription,
                      current && "Click to rename",
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                    aria-label={
                      tabDescription ? `${name}, ${tabDescription}` : undefined
                    }
                    disabled={disabled}
                    onClick={() => {
                      if (!current) return onSelect(session);
                      onReselect?.(session);
                      if (busy) return;
                      setDraft(name);
                      setMenu("closed");
                      setEditing(true);
                    }}
                    aria-keyshortcuts="Alt+ArrowLeft Alt+ArrowRight"
                    onKeyDown={(event) => {
                      if (
                        !["ArrowLeft", "ArrowRight", "Home", "End"].includes(
                          event.key,
                        )
                      )
                        return;
                      event.preventDefault();
                      if (event.altKey) {
                        // Alt+Arrow moves the tab itself.
                        if (event.key === "Home" || event.key === "End") return;
                        move(
                          key,
                          index + (event.key === "ArrowRight" ? 1 : -1),
                        );
                        requestAnimationFrame(() =>
                          document
                            .getElementById(`session-tab-${session.sessionId}`)
                            ?.focus(),
                        );
                        return;
                      }
                      const next =
                        event.key === "Home"
                          ? 0
                          : event.key === "End"
                            ? tabs.length - 1
                            : (index +
                                (event.key === "ArrowRight" ? 1 : -1) +
                                tabs.length) %
                              tabs.length;
                      onSelect(tabs[next]);
                      requestAnimationFrame(() =>
                        document
                          .getElementById(`session-tab-${tabs[next].sessionId}`)
                          ?.focus(),
                      );
                    }}
                  >
                    {session.harness && (
                      <HarnessIcon
                        name={harnessIcon(harnesses, session.harness)}
                      />
                    )}
                    <span className="session-tab-name">{name}</span>
                    {/* Takes room only while there is a signal, so the tab grows and shrinks. */}
                    {(approval || unread || activity) && (
                      <span
                        className="session-tab-signal"
                        aria-hidden="true"
                        title={
                          approval
                            ? "Waiting for you to approve a tool"
                            : unread
                              ? "Unread inbox item"
                              : undefined
                        }
                      >
                        {approval || unread ? (
                          <span className="session-tab-attention" />
                        ) : (
                          <svg
                            className="session-tab-activity"
                            viewBox="0 0 16 12"
                            aria-hidden="true"
                            focusable="false"
                            fill="none"
                          >
                            <polyline
                              points="1,6 4,6 5.5,4 7,7 9,1 11,11 12.5,6 15,6"
                              stroke="currentColor"
                              strokeWidth="1.25"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            />
                          </svg>
                        )}
                      </span>
                    )}
                  </button>
                )}
                {current && !editing && (
                  <span className="session-tab-actions">
                    <button
                      id={`change-tab-color-${session.sessionId}`}
                      type="button"
                      className="session-tab-color-button"
                      aria-label="Change tab color"
                      title="Change tab color"
                      aria-haspopup="dialog"
                      aria-expanded={menu !== "closed"}
                      disabled={disabled || busy}
                      onClick={(event) => {
                        const tab =
                          event.currentTarget.closest<HTMLElement>(
                            ".session-tab",
                          );
                        setMenuLeft(
                          (tab?.offsetLeft ?? 0) -
                            (strip.current?.scrollLeft ?? 0),
                        );
                        setMenu(menu === "closed" ? "colors" : "closed");
                      }}
                    >
                      <TabIcon name="color" />
                    </button>
                  </span>
                )}
                <button
                  id={`close-session-${session.sessionId}`}
                  type="button"
                  className="session-tab-close"
                  aria-label={`Close ${name}`}
                  title="Close tab and stop this session"
                  tabIndex={current ? 0 : -1}
                  disabled={disabled || busy}
                  onClick={(event) =>
                    harnessStopped(session)
                      ? void close(session)
                      : setStopping({
                          session,
                          tab: event.currentTarget.closest<HTMLElement>(
                            ".session-tab",
                          ),
                        })
                  }
                >
                  <TabIcon name="stop" />
                </button>
              </div>
            );
          })}
        </div>
      </div>
      {active && menu !== "closed" && (
        <div
          className="session-tab-popover"
          role="dialog"
          aria-label="Change tab color"
          style={{ left: menuLeft + (strip.current?.offsetLeft ?? 0) }}
          onKeyDown={(event) => {
            if (event.key !== "Escape") return;
            event.preventDefault();
            event.stopPropagation();
            setMenu("closed");
            document
              .getElementById(`change-tab-color-${active.sessionId}`)
              ?.focus();
          }}
        >
          <fieldset className="session-color-picker">
            <legend>Tab color</legend>
            <div className="session-color-swatches">
              {sessionColors.map((color, index) => (
                <button
                  key={color.value}
                  id={`tab-color-${color.value.slice(1)}`}
                  type="button"
                  aria-label={color.label}
                  title={color.label}
                  aria-pressed={active.color === color.value}
                  autoFocus={
                    active.color ? active.color === color.value : index === 0
                  }
                  disabled={busy}
                  style={{ background: color.value }}
                  onClick={async () => {
                    if (
                      color.value === active.color ||
                      (await change({ color: color.value }))
                    ) {
                      setMenu("closed");
                      focusActiveTab();
                    }
                  }}
                />
              ))}
            </div>
          </fieldset>
        </div>
      )}
      {stopping && (
        <StopSessionDialog
          id="stop-session-tab-dialog"
          title="Stop this session?"
          description={`“${stopping.session.name}” and its running processes will be stopped.`}
          onConfirm={() => close(stopping.session)}
          tab={stopping.tab}
          onClose={() => setStopping(null)}
        />
      )}
      {error && (
        <p className="session-tabs-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
