import { useSyncExternalStore } from "react";
import { navigate, parseSessionPath, sessionPath } from "./routes";

// Open session panels fill the content area, so the sidebar shows them as the
// "Session" view and other sections close them.
const panels = new Map<symbol, () => void>();
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());

export function registerSessionPanel(close: () => void) {
  const id = Symbol("session-panel");
  panels.set(id, close);
  notify();
  return () => {
    panels.delete(id);
    notify();
    // With the last panel closed, the path returns to the page beneath it. A
    // panel that remounts at once, as StrictMode does, keeps the path.
    queueMicrotask(() => {
      if (panels.size === 0 && parseSessionPath(window.location.pathname))
        navigate(returnPath ?? "/sessions", { replace: true });
    });
  };
}

export function closeSessionPanels() {
  Array.from(panels.values()).forEach((close) => close());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useSessionPanelOpen() {
  return useSyncExternalStore(subscribe, () => panels.size > 0);
}

// The session an open panel is showing, as "kind:sessionId", so opening that
// session again can leave the panel alone instead of redrawing it.
let shown: string | null = null;
// The page the first open session was shown over, where closing returns.
let returnPath: string | null = null;

export function showingSession(key: string | null) {
  shown = key;
  notify();
  // The path names the session shown. Opening one over a page adds a history
  // entry; switching between sessions replaces it.
  const [kind, sessionId] = key?.split(/:(.*)/) ?? [];
  if ((kind === "agent" || kind === "shell") && sessionId) {
    const linked = parseSessionPath(window.location.pathname);
    if (!linked) returnPath = window.location.pathname;
    // A path already naming this session keeps its Help view.
    if (linked?.sessionId !== sessionId)
      navigate(sessionPath({ sessionId }), { replace: !!linked });
  }
  return () => {
    if (shown !== key) return;
    shown = null;
    notify();
  };
}

export const shownSession = () => shown;
export const shownSessionId = () => shown?.split(/:(.*)/)[1] ?? null;

export function useShownSession() {
  return useSyncExternalStore(subscribe, shownSession);
}

// The page beneath an open session, which the app keeps showing while the
// path names the session.
export const sessionReturnPath = () => returnPath;
