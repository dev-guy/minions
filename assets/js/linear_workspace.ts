import type { TicketSystem } from "./ticket_reference";

let systems: TicketSystem[] = [];
export function setTicketSystems(value: TicketSystem[]) {
  systems = value;
  setLinearWorkspace(systems.find((s) => s.provider === "linear")?.scope);
}

export function ticketSystems() {
  return systems;
}

// The Linear workspace slug from Settings → Tickets. The page's meta tag gives the
// value at load; the ticket systems list keeps it current after a change.
let linearWorkspace: string | undefined;

export function setLinearWorkspace(workspace: string | null | undefined) {
  linearWorkspace = workspace ?? "";
}

function workspace() {
  linearWorkspace ??=
    typeof document === "undefined"
      ? ""
      : (document.querySelector<HTMLMetaElement>(
          'meta[name="linear-workspace"]',
        )?.content ?? "");
  return linearWorkspace;
}

// Where a ticket ID links when Linear didn't supply a URL; null without a workspace.
export function ticketUrlPrefix() {
  const slug = workspace();
  return slug ? `https://linear.app/${encodeURIComponent(slug)}/issue/` : null;
}
