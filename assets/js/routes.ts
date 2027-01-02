import { useSyncExternalStore } from "react";

// The app's address is a path; no hashes or query strings. Each page, tab and
// linked selection has a path, so links can be shared, reloads keep the page,
// and Back and Forward move between pages.

export type View =
  | "work"
  | "tickets"
  | "directories"
  | "checkouts"
  | "pullRequests"
  | "tmux"
  | "documents"
  | "plans"
  | "settings"
  | "guide";

export type TicketsTab = "tracked" | "search";
export type DirectoriesTab = "active" | "removed";
export type PlansTab = "queue" | "edit" | "cycles";

export type Route =
  | { view: "documents" }
  | { view: "plans"; tab?: PlansTab; planId?: string }
  | { view: "work"; ticket?: string; checkoutId?: string }
  | { view: "tickets"; tab: TicketsTab; ticket?: string }
  | { view: "directories"; tab: DirectoriesTab }
  | { view: "checkouts"; checkoutId?: string }
  | { view: "pullRequests"; checkoutId?: string }
  | { view: "tmux" }
  // skillId: the skill open in the Skills tab's editor.
  | { view: "settings"; tab: string; skillId?: string }
  | { view: "guide" };

const VIEW_PATHS: Record<View, string> = {
  documents: "/documents",
  plans: "/plans",
  work: "/workspace",
  tickets: "/tickets",
  directories: "/directories",
  checkouts: "/checkouts",
  pullRequests: "/pull-requests",
  tmux: "/sessions",
  settings: "/settings",
  guide: "/guide",
};

// Settings tabs whose path segment differs from their id, named after their labels.
const SETTINGS_SEGMENTS: Record<string, string> = {
  roots: "checkouts",
  session: "sign-in",
  prompt: "prompts",
};
const SETTINGS_IDS: Record<string, string> = {
  ...Object.fromEntries(
    Object.entries(SETTINGS_SEGMENTS).map(([id, segment]) => [segment, id]),
  ),
  // The General tab was once called minions; old links still open it.
  minions: "general",
};
export const DEFAULT_SETTINGS_TAB = "tickets";

const segment = (value: string) => encodeURIComponent(value);
function decodeSegment(part: string) {
  try {
    return decodeURIComponent(part);
  } catch {
    return part;
  }
}

export function routePath(route: Route): string {
  switch (route.view) {
    case "work":
      if (route.ticket) return `/workspace/tickets/${segment(route.ticket)}`;
      if (route.checkoutId)
        return `/workspace/checkouts/${segment(route.checkoutId)}`;
      return "/workspace";
    case "plans": {
      // Only a plan has tabs; without one, the path is the list of plans.
      if (!route.planId) return "/plans";
      const plan = `/plans/${segment(route.planId)}`;
      if (route.tab === "edit") return `${plan}/tickets`;
      return route.tab === "cycles" ? `${plan}/cycles` : plan;
    }
    case "tickets":
      if (route.ticket) return `/tickets/${segment(route.ticket)}`;
      return route.tab === "search" ? "/tickets/search" : "/tickets";
    case "pullRequests":
      return route.checkoutId
        ? `/pull-requests/${segment(route.checkoutId)}`
        : "/pull-requests";
    case "checkouts":
      return route.checkoutId
        ? `/checkouts/${segment(route.checkoutId)}`
        : "/checkouts";
    case "directories":
      return route.tab === "removed" ? "/directories/removed" : "/directories";
    case "settings":
      if (route.tab === "skills" && route.skillId)
        return `/settings/skills/${segment(route.skillId)}`;
      return route.tab === DEFAULT_SETTINGS_TAB
        ? "/settings"
        : `/settings/${SETTINGS_SEGMENTS[route.tab] ?? route.tab}`;
    default:
      return VIEW_PATHS[route.view];
  }
}

// A document's path: /documents/<id>, then /full for the full-page editor and
// /versions/<id> for an earlier version, e.g. /documents/<id>/full/versions/<id>.
export type DocumentLocation = {
  documentId?: string;
  full?: boolean;
  versionId?: string;
};

export function parseDocumentPath(path: string): DocumentLocation | null {
  const parts = path.split("/").filter(Boolean).map(decodeSegment);
  if (parts[0] !== "documents") return null;
  const [, documentId, ...rest] = parts;
  const full = rest[0] === "full";
  if (full) rest.shift();
  return {
    documentId,
    full,
    versionId: rest[0] === "versions" ? rest[1] : undefined,
  };
}

export function documentPath({
  documentId,
  full,
  versionId,
}: DocumentLocation) {
  if (!documentId) return "/documents";
  return [
    `/documents/${segment(documentId)}`,
    full ? "/full" : "",
    versionId ? `/versions/${segment(versionId)}` : "",
  ].join("");
}

// The files on this machine that the app can show, read-only.
export type LocalFileKind = "markdown" | "json";

function localFileKind(file: string): LocalFileKind | null {
  if (/\.md$/i.test(file)) return "markdown";
  return /\.json$/i.test(file) ? "json" : null;
}

// A file's viewer: /documents/markdown/ or /documents/json/ followed by its
// absolute path, encoded as one segment, with full/ before it for full page.
export function localFilePath(file: string, { full = false } = {}) {
  return `/documents/${localFileKind(file) ?? "markdown"}/${full ? "full/" : ""}${segment(file)}`;
}

export function parseLocalFilePath(
  path: string,
): { kind: LocalFileKind; file: string; full: boolean } | null {
  // An unencoded path, from a hand-typed address, keeps its slashes. Files'
  // paths are absolute, so full/ is only a prefix with a slash after it.
  const match =
    /^\/documents\/(markdown|json)\/(full\/(?=\/|%2[Ff]))?(.+)$/.exec(path);
  const file = match && decodeSegment(match[3]!);
  return file
    ? { kind: match[1] as LocalFileKind, file, full: !!match[2] }
    : null;
}

// The absolute path a file:/// URL names, when the app can show that file.
export function localFileFromUrl(href: string): string | null {
  try {
    const url = new URL(href);
    if (url.protocol !== "file:" || url.host) return null;
    const file = decodeURIComponent(url.pathname);
    return localFileKind(file) ? file : null;
  } catch {
    return null;
  }
}

// An open session's path: /sessions/harness/<id> or /sessions/shell/<id>,
// then /help for the session's Help view.
// /sessions/agent/<id> is the harness path's earlier name.
export type SessionView = "help";
export type SessionLocation = {
  kind: "agent" | "shell";
  sessionId: string;
  view?: SessionView;
};

export function parseSessionPath(path: string): SessionLocation | null {
  const [first, kind, id, view] = path
    .split("/")
    .filter(Boolean)
    .map(decodeSegment);
  if (first !== "sessions" || !id) return null;
  const location: SessionLocation | null =
    kind === "harness" || kind === "agent"
      ? { kind: "agent" as const, sessionId: id }
      : kind === "shell"
        ? { kind: "shell", sessionId: id }
        : null;
  return location && view === "help" ? { ...location, view } : location;
}

export const sessionPath = ({ kind, sessionId, view }: SessionLocation) =>
  `/sessions/${kind === "agent" ? "harness" : kind}/${segment(sessionId)}${view ? `/${view}` : ""}`;

// Asks the page to show a short notice, e.g. that a linked session has ended.
export const SHOW_NOTICE = "minions:show-notice";
export const showNotice = (message: string) =>
  window.dispatchEvent(
    new CustomEvent<string>(SHOW_NOTICE, { detail: message }),
  );

// A tracked ticket's row in the Tickets table.
export const ticketRowPath = (identifier: string) =>
  routePath({ view: "tickets", tab: "tracked", ticket: identifier });

// A checkout's row in the Pull Requests table.
export const pullRequestRowPath = (checkoutId: string) =>
  routePath({ view: "pullRequests", checkoutId });

export const checkoutRowPath = (checkoutId: string) =>
  routePath({ view: "checkouts", checkoutId });

// Reads a path; unknown paths open Documents.
export function parseRoute(
  path: string,
  settingsTabs: readonly string[],
): Route {
  const parts = path.split("/").filter(Boolean).map(decodeSegment);
  const [first, second, third] = parts;
  switch (first) {
    case "plans": {
      // /plans/tickets once edited the first plan; it's now the list.
      if (!second || second === "tickets") return { view: "plans" };
      const tab =
        third === "tickets" ? "edit" : third === "cycles" ? "cycles" : null;
      return { view: "plans", planId: second, ...(tab ? { tab } : {}) };
    }
    case "workspace":
      if (second === "tickets" && third) return { view: "work", ticket: third };
      if (second === "checkouts" && third)
        return { view: "work", checkoutId: third };
      return { view: "work" };
    case "tickets":
      if (second === "search") return { view: "tickets", tab: "search" };
      if (second) return { view: "tickets", tab: "tracked", ticket: second };
      return { view: "tickets", tab: "tracked" };
    case "directories":
      return {
        view: "directories",
        tab: second === "removed" ? "removed" : "active",
      };
    case "checkouts":
      return second
        ? { view: "checkouts", checkoutId: second }
        : { view: "checkouts" };
    case "pull-requests":
      return second
        ? { view: "pullRequests", checkoutId: second }
        : { view: "pullRequests" };
    case "sessions":
      return { view: "tmux" };
    case "settings": {
      const tab = second ? (SETTINGS_IDS[second] ?? second) : undefined;
      return {
        view: "settings",
        tab: tab && settingsTabs.includes(tab) ? tab : DEFAULT_SETTINGS_TAB,
        ...(tab === "skills" && third ? { skillId: third } : {}),
      };
    }
    case "guide":
      return { view: "guide" };
    default:
      return { view: "documents" };
  }
}

// Links from before paths: #workspace, #workspace?ticket=X,
// #workspace-directory-<id> and #directories-directory-<id>.
export function legacyHashPath(hash: string): string | null {
  if (!hash.startsWith("#")) return null;
  const checkout = hash.match(/^#(workspace|directories)-directory-(.+)$/);
  if (checkout)
    return checkout[1] === "workspace"
      ? `/workspace/checkouts/${segment(checkout[2])}`
      : `/checkouts/${segment(checkout[2])}`;
  if (hash.startsWith("#workspace")) {
    const ticket = hash.match(/[?&]ticket=([^&]+)/)?.[1];
    return ticket
      ? `/workspace/tickets/${segment(decodeURIComponent(ticket))}`
      : "/workspace";
  }
  return null;
}

// Paths from before Directories were renamed Checkouts, and from when root
// directories were a Settings tab, as their current paths; null when current.
// /directories and /directories/removed are now pages of their own.
export function legacyPath(path: string): string | null {
  const parts = path.split("/").filter(Boolean);
  const [first, second, ...rest] = parts;
  // Removed checkouts were a Checkouts tab.
  if (first === "checkouts" && second === "removed")
    return "/directories/removed";
  if (first === "directories" && second && second !== "removed")
    return second === "roots"
      ? "/directories"
      : ["/checkouts", ...parts.slice(1)].join("/");
  if (first === "workspace" && second === "directories")
    return ["/workspace/checkouts", ...rest].join("/");
  if (
    first === "settings" &&
    (second === "root-directories" || second === "directories")
  )
    return "/directories";
  // Linear became Tickets, and Refresh's intervals moved to the tabs they belong to.
  if (first === "settings" && (second === "linear" || second === "refresh"))
    return "/settings";
  // The Git tab was named GitHub.
  if (first === "settings" && second === "github") return "/settings/git";
  // A session's Settings view was a copy of the Terminal tab.
  if (first === "sessions" && rest[1] === "settings")
    return "/settings/terminal";
  // The guide was also a Settings tab.
  if (first === "settings" && second === "guide") return "/guide";
  return null;
}

// On load, rewrites a #… link from before paths, and "/", to its path.
export function redirectLegacyLocation() {
  const legacy =
    legacyHashPath(window.location.hash) ??
    legacyPath(window.location.pathname);
  const path =
    legacy ?? (window.location.pathname === "/" ? "/documents" : null);
  if (path || window.location.hash || window.location.search)
    window.history.replaceState(null, "", path ?? window.location.pathname);
  snapshot = { path: window.location.pathname, visit };
}

// The current path, shared by every component and updated on Back and Forward.
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());
// Counts navigations, so following a link to the page already shown still
// re-applies it (scrolls to the row again, re-filters).
let visit = 0;
// Outside a browser, as in unit tests, the path starts at "/".
let snapshot = {
  path: typeof window === "undefined" ? "/" : window.location.pathname,
  visit,
};

function subscribe(listener: () => void) {
  if (listeners.size === 0) window.addEventListener("popstate", onPopState);
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0)
      window.removeEventListener("popstate", onPopState);
  };
}

// Asked before leaving for a path; true keeps the page where it is.
type NavigationGuard = (path: string) => boolean;
let guard: NavigationGuard | null = null;

// For a page with unsaved edits. Returns a function that removes the guard.
export function guardNavigation(next: NavigationGuard) {
  guard = next;
  return () => {
    if (guard === next) guard = null;
  };
}

function onPopState() {
  if (guard?.(window.location.pathname)) {
    // Back or Forward has already changed the address, so put it back.
    window.history.pushState(null, "", snapshot.path);
    return;
  }
  snapshot = { path: window.location.pathname, visit: ++visit };
  notify();
}

export function useLocationPath() {
  return useSyncExternalStore(subscribe, () => snapshot);
}

// `force` leaves without asking the guard.
export function navigate(
  path: string,
  { replace = false, force = false } = {},
) {
  if (!force && guard?.(path)) return;
  if (
    path !== window.location.pathname ||
    window.location.search ||
    window.location.hash
  )
    window.history[replace ? "replaceState" : "pushState"](null, "", path);
  snapshot = { path, visit: ++visit };
  notify();
}

// A click the browser should handle itself, such as opening a new tab.
export const modifiedClick = (event: React.MouseEvent) =>
  event.button !== 0 ||
  event.metaKey ||
  event.ctrlKey ||
  event.shiftKey ||
  event.altKey;

// Follows an in-app link without reloading; modified clicks keep the
// browser's default, such as opening a new tab.
export function followLink(
  event: React.MouseEvent<HTMLAnchorElement>,
  path = event.currentTarget.pathname,
) {
  if (modifiedClick(event)) return;
  event.preventDefault();
  navigate(path);
}
