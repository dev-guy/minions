import React from "react";
import { ExternalLink } from "./external_link";
import { LinkIcon } from "./link_icons";
import { cycleLabel, useCycleUrl } from "./plan_cycles";
import { webUrl } from "./ticket_reference";

// A Linear cycle or Jira sprint, led by the cycle glyph. Its name and ↗ both
// open it in its ticket system; it is plain text when its page isn't known.
// GitHub Issues has no cycles.
export function CycleLink({
  cycle,
  team,
  url,
}: {
  // The cycle's name, or "TEAM · name" as plans store it.
  cycle: string;
  team?: string | null;
  // The page saved with a ticket; looked up by name when missing.
  url?: string | null;
}) {
  const found = useCycleUrl(cycleLabel(team, cycle), !url);
  const href = url || found;
  const content = (
    <>
      <LinkIcon kind="cycle" />
      <span className="external-link-label">{cycle}</span>
    </>
  );
  const host = href ? webUrl(href)?.hostname : undefined;
  if (!href || !host) return <span className="icon-labeled">{content}</span>;
  return (
    <ExternalLink
      href={href}
      tooltip={`Open in ${host === "linear.app" ? "Linear" : "Jira"}`}
      copyLabel={`Copy ${cycle} link`}
      copyTooltip="Copy cycle link"
    >
      {content}
    </ExternalLink>
  );
}
