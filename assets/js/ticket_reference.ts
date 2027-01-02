// URL recognition is not a lookup or an access check. Preserve the original
// destination and do not fetch metadata just because a URL matches a provider.
export type TicketReference =
  | { provider: "linear"; workspace: string; identifier: string; label: string }
  | { provider: "jira"; site: string; identifier: string; label: string }
  | {
      provider: "github";
      repository: string;
      identifier: string;
      label: string;
    };

// Only absolute web links are valid external ticket destinations. Reject
// credentials and malformed authorities before the browser normalizes them.
export function webUrl(href: string): URL | null {
  if (
    !/^https?:\/\/[^/?#@]+(?:[/?#]|$)/i.test(href) ||
    /[\\\s\p{Cc}]/u.test(href)
  )
    return null;
  try {
    return new URL(href);
  } catch {
    return null;
  }
}

export function ticketReference(href: string): TicketReference | null {
  const url = webUrl(href);
  if (url?.protocol !== "https:" || url.port) return null;

  // URL parsing resolves dot segments, which can change the workspace or
  // repository. Check for them before matching the normalized pathname.
  const path = href.slice(url.origin.length).split(/[?#]/, 1)[0];
  if (
    href.slice(0, url.origin.length).toLowerCase() !== url.origin ||
    !path.startsWith("/") ||
    /\/(?:\.|%2e){1,2}(?:\/|$)/i.test(path) ||
    /%(?![\da-f]{2})/i.test(href)
  )
    return null;

  if (url.hostname === "linear.app") {
    const match = url.pathname.match(
      /^\/([a-z0-9_-]+)\/issue\/([a-z][a-z0-9]*-\d+)(?:\/[^/]+)?\/?$/i,
    );
    if (!match) return null;
    const [, workspace, identifier] = match;
    return { provider: "linear", workspace, identifier, label: identifier };
  }

  if (/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.atlassian\.net$/.test(url.hostname)) {
    const match = url.pathname.match(/^\/browse\/([A-Z][A-Z0-9_]*-\d+)\/?$/);
    if (!match) return null;
    const [, identifier] = match;
    return {
      provider: "jira",
      site: url.hostname,
      identifier,
      label: identifier,
    };
  }

  if (url.hostname === "github.com") {
    const match = url.pathname.match(
      /^\/([\w-]+)\/([\w.-]+)\/issues\/([1-9]\d*)\/?$/,
    );
    if (!match) return null;
    const [, owner, repo, identifier] = match;
    const repository = `${owner}/${repo}`;
    return {
      provider: "github",
      repository,
      identifier,
      label: `${repository}#${identifier}`,
    };
  }

  return null;
}

export function ticketJumpLabel(href: string): string {
  switch (ticketReference(href)?.provider) {
    case "linear":
      return "Open in Linear";
    case "jira":
      return "Open in Jira";
    case "github":
      return "Open GitHub issue";
    default:
      return "Open ticket link";
  }
}

// The legacy title lookup accepts unscoped identifiers. Only use it for URLs
// matching the configured Linear workspace, never for Jira or another workspace.
export function legacyLinearTicketIdentifier(
  href: string,
  prefix: string | null,
): string | null {
  if (!prefix || !href.startsWith(prefix)) return null;
  const reference = ticketReference(href);
  return reference?.provider === "linear" ? reference.identifier : null;
}

export type TicketSystem = {
  id: string;
  provider: string;
  scope?: string | null;
};

export function providerName(provider: string) {
  switch (provider) {
    case "jira":
      return "Jira Cloud";
    case "github":
      return "GitHub Issues";
    case "linear":
      return "Linear";
    default:
      return "Tickets";
  }
}

export function ticketSystemLabel(system: TicketSystem) {
  return [providerName(system.provider), system.scope]
    .filter(Boolean)
    .join(" · ");
}

// A tracked ticket's system owns its destination. Only the legacy Linear
// workspace uses unqualified IDs and optional title slugs.
export function systemTicketUrl(
  system: TicketSystem,
  identifier: string,
  saved?: string | null,
) {
  const { provider, scope } = system;
  if (provider === "linear") {
    if (saved) {
      const reference = ticketReference(saved);
      if (
        reference?.provider === "linear" &&
        reference.identifier === identifier
      )
        return saved;
    }
    if (!/^[A-Z][A-Z0-9]*-\d+$/i.test(identifier)) return null;
    return scope
      ? `https://linear.app/${encodeURIComponent(scope)}/issue/${encodeURIComponent(identifier)}`
      : null;
  }
  if (!scope) return null;
  const expectedPrefix =
    provider === "github"
      ? scope + "#"
      : scope.replace(/\.atlassian\.net$/, "") + "/";
  if (
    /[\/#]/.test(identifier) &&
    !identifier.toLowerCase().startsWith(expectedPrefix.toLowerCase())
  )
    return null;
  const key = /[\/#]/.test(identifier)
    ? identifier.slice(expectedPrefix.length)
    : identifier;
  const href =
    provider === "github"
      ? `https://github.com/${scope}/issues/${key}`
      : `https://${scope}/browse/${key}`;
  const ref = ticketReference(href);
  return ref?.provider === provider && ref.identifier === key ? href : null;
}

export function scopedTicketUrl(systems: TicketSystem[], identifier: string) {
  const [scope, key] = identifier.includes("#")
    ? identifier.split("#")
    : identifier.split("/");
  if (!scope || !key) return null;
  const system = identifier.includes("#")
    ? systems.find(
        (s) => s.provider === "github" && s.scope === scope.toLowerCase(),
      )
    : systems.find(
        (s) =>
          s.provider === "jira" &&
          s.scope === scope.toLowerCase() + ".atlassian.net",
      );
  return system ? systemTicketUrl(system, identifier) : null;
}

export type SearchSystem = TicketSystem & { enabled: boolean };
export type TicketSession = {
  linear?: { status?: string };
  jira_accounts?: Record<string, string>;
};

export function searchSystemSelection(
  systems: SearchSystem[],
  session: TicketSession | undefined,
  selection: string[] | null,
) {
  const available = systems.filter((system) => {
    if (!system.enabled) return false;
    switch (system.provider) {
      case "linear":
        return session?.linear?.status === "connected";
      case "jira":
        return !!session?.jira_accounts?.[system.id];
      case "github":
        return true;
      default:
        return false;
    }
  });
  const selected = available.filter(
    (s) => !selection || selection.includes(s.id),
  );
  return { available, selected };
}
