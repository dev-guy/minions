// A tab keeps the CSRF token from its page load. When the session is replaced in
// another tab (signing out and back in, an idle sign-out), every request from this tab
// fails with 403. On such a 403, fetch the session's current token, store it in the
// meta tag that every caller reads, and retry the request once.
export const DASHBOARD_ACTOR_CHANGED = "minions:dashboard-actor-changed";
const header = "X-CSRF-Token";
const originalFetch = window.fetch.bind(window);
let pending: Promise<string | null> | null = null;

function refreshToken() {
  pending ??= originalFetch("/session/csrf", { credentials: "same-origin" })
    .then(async (response) => {
      if (!response.ok || response.redirected) return null;
      const { token, actor_id: actor } = (await response.json()) as {
        token?: string;
        actor_id?: string;
      };
      const current = document.getElementById("app")?.dataset.actorId;
      if (current && actor && current !== actor) {
        window.dispatchEvent(new Event(DASHBOARD_ACTOR_CHANGED));
        window.location.reload();
        return null;
      }
      if (!token) return null;
      document
        .querySelector('meta[name="csrf-token"]')
        ?.setAttribute("content", token);
      return token;
    })
    .catch(() => null)
    .finally(() => {
      pending = null;
    });
  return pending;
}

function withToken(init: RequestInit, token: string): RequestInit | null {
  const headers = new Headers(init.headers);
  if (!headers.has(header)) return null;
  headers.set(header, token);
  return { ...init, headers };
}

// Imported first by index.tsx so it wraps fetch before any other module runs.
window.fetch = async (input, init) => {
  const response = await originalFetch(input, init);
  // A Request's body is spent after the first send; only plain URLs retry.
  if (response.status !== 403 || input instanceof Request || !init)
    return response;
  if (!new Headers(init.headers).has(header)) return response;
  const url = new URL(String(input), window.location.href);
  if (url.origin !== window.location.origin) return response;
  const token = await refreshToken();
  const retry = token && withToken(init, token);
  return retry ? originalFetch(input, retry) : response;
};
